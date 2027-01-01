"""A week of sign-ins at an invented company, with an intruder. Written by hand: train it with --data."""
import torch

TITLE = "A week of sign-ins"
SUMMARY = "Rows are 32 accounts, columns are 56 blocks of three hours from Monday. Everyone in it is simulated."
SHAPE = (4, 32, 56)
AXIS = ["sign-ins", "failures", "new machines", "intruder"]
WRAP = (False, False, False)
RECORDS = {}

# One step is half an hour. Rows 0 to 19 are office staff, 20 to 25 work nights, 26 to 31 are services.
STEPS = 7 * 48
PEOPLE = 32


def start(n, records, generator, device):
    def rand(*shape):
        return torch.rand(n, *shape, generator=generator, device=device)

    row = torch.arange(PEOPLE, device=device).view(1, -1)
    night, service = ((row >= 20) & (row < 26)).expand(n, -1), (row >= 26).expand(n, -1)
    begins = 7.0 + 3.0 * rand(PEOPLE).sort(1).values  # Early risers first, so that rows read as a slope.
    begins = torch.where(night, 20.0 + 2.0 * rand(PEOPLE), begins)
    busy = 0.3 + 0.7 * rand(1)
    own = torch.eye(PEOPLE, device=device, dtype=torch.bool).expand(n, -1, -1)
    first = (rand(PEOPLE) + 9.0 * service).argmin(1, keepdim=True)
    return {
        "begins": begins, "length": 7.0 + 3.0 * rand(PEOPLE), "busy": busy, "service": service,
        "away": rand(PEOPLE, 7) < 0.06 + 0.2 * rand(1, 1) ** 3,  # Sick days and holidays.
        "weekend": rand(PEOPLE) < 0.4 * rand(1) ** 2,
        "outage": torch.stack([rand() * 2 * STEPS, 2 + 10 * rand()], 1),  # Half of the weeks have none.
        # What people and the intruder change.
        "left": own.clone(),         # left[a, m]: account a has left its password on machine m.
        "visited": own.clone(),      # visited[a, m]: account a has used machine m before.
        "misses": torch.zeros(n, PEOPLE, device=device),
        "waiting": torch.zeros(n, PEOPLE, device=device),  # How long an account has been locked.
        "locked": torch.zeros(n, PEOPLE, device=device, dtype=torch.bool),
        "stolen": torch.zeros(n, PEOPLE, device=device, dtype=torch.bool),
        "suspicion": torch.zeros(n, 1, device=device),
        "first": first, "arrives": rand(1) * 1.2 * STEPS,  # Some weeks are clean.
        "stealth": rand(1),          # 0 grabs everything at once, 1 acts like the owner of the account.
        "week": torch.zeros(n, *SHAPE, device=device),
    }


def step(state, i, generator):
    n, device = len(state["misses"]), state["misses"].device
    runs = torch.arange(n, device=device).view(-1, 1)
    who = torch.arange(PEOPLE, device=device).view(1, -1)

    def chance(p):
        return torch.rand(n, PEOPLE, generator=generator, device=device) < p

    day, hour = i // 48, i % 48 / 2
    since = (hour - state["begins"]) % 24
    at_work = (since < state["length"]) & ~state["away"][:, :, day] & (state["weekend"] | (day < 5))
    at_work = torch.where(state["service"], torch.ones_like(at_work), at_work)
    begin, lasts = state["outage"][:, :1], state["outage"][:, 1:]
    down = (i >= begin) & (i < begin + lasts)
    # People sign in, mistype and try again, so an outage turns into a rush. Services run like clocks.
    eager = state["busy"] * (0.25 + 0.5 * (since < 1)) * (1 + state["misses"])
    tries = chance(torch.where(state["service"], torch.full_like(since, 0.9 if i % 4 == 0 else 0.0), eager)) & at_work
    # Most sign-ins are at the account's own machine. Helping a colleague leaves a password there.
    helping = chance(0.06) & ~state["service"]
    machine = torch.where(helping, torch.randint(PEOPLE, (n, PEOPLE), generator=generator, device=device), who)
    rush = tries.float().mean(1, keepdim=True)  # A crowded server drops sign-ins, which brings more retries.
    fails = tries & (down | state["locked"] | (chance(0.05 + 0.8 * (rush - 0.4).clamp_min(0)) & ~state["service"]))
    works = tries & ~fails

    # The intruder takes one account, looks for passwords left on the machines it can reach, and moves on.
    arrived = i >= state["arrives"]
    landing = arrived & (state["arrives"] > i - 1)
    stolen = state["stolen"] | (landing & (who == state["first"]))
    careful = state["stealth"]
    hours = torch.where(at_work, torch.ones_like(since), 1 - careful)  # A careful intruder keeps the owner's hours.
    moves = stolen & ~state["locked"] & chance((0.06 + 0.5 * (1 - careful) ** 2) * hours)
    target = torch.randint(PEOPLE, (n, PEOPLE), generator=generator, device=device)
    found = (state["left"].gather(2, target[:, None].expand(-1, PEOPLE, -1)) & moves[:, None]).any(2) & chance(0.3)
    sprayed = arrived & stolen.any(1, keepdim=True) & chance(0.35 * (1 - careful) ** 3)  # Guesses at other accounts.

    new = (works & ~state["visited"][runs, who, machine]).float() + (moves & ~state["visited"][runs, who, target]).float()
    for place, used in ((machine, works), (target, moves)):
        state["visited"][runs, who, place] |= used
    state["left"][runs, who, machine] |= works
    # Too many misses lock an account. The help desk opens the one that has waited longest.
    misses = (state["misses"] + fails + sprayed) * torch.where(works, 0.2, 0.97)
    locked = state["locked"] | (misses > 4)
    waiting = (state["waiting"] + 1) * locked
    opened = locked & (waiting == waiting.amax(1, keepdim=True)) & chance(0.6 if 8 <= hour < 18 else 0.05)
    # Misses and new machines raise suspicion. Past a limit, security resets the stolen accounts.
    odd = (fails | sprayed).float() * ~down + 2 * new + 4 * new * ~at_work
    suspicion = state["suspicion"] * 0.98 + 0.03 * odd.sum(1, keepdim=True)
    reset = suspicion > 5
    state.update(misses=torch.where(opened, torch.zeros_like(misses), misses), locked=locked & ~opened,
                 waiting=waiting * ~opened,
                 stolen=(stolen | found) & ~reset, suspicion=torch.where(reset, torch.zeros_like(suspicion), suspicion))
    block = i // 6
    for layer, events in enumerate((works.float() + moves, fails.float() + sprayed, new, moves.float() + sprayed)):
        state["week"][:, layer, :, block] += events
    return state


def finish(state):
    full = torch.tensor([3.0, 2.0, 1.5, 2.0], device=state["week"].device).view(1, -1, 1, 1)
    return 1.9 * torch.tanh(state["week"] / full) - 0.95


def measure(x):
    lit = (x + 0.95).clamp_min(0)
    signs, failures, new, intruder = lit.unbind(1)
    seen = (failures + new) * (intruder > 0.2)
    return {
        "busyness": signs.mean((1, 2)),
        "failures": failures.mean((1, 2)),
        "intruder": intruder.mean((1, 2)),
        "traces": seen.sum((1, 2)) / (1 + intruder.sum((1, 2))),  # How much an attack shows in the other layers.
    }
