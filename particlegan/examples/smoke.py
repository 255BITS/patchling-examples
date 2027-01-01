"""Looping smoke from a small fluid simulation. Written by hand: train it with --data."""
import math

import torch

TITLE = "Smoke in the wind"
SUMMARY = "A puffing plume bends in gusts, in a clip that loops."
SHAPE = (8, 32, 32)
AXIS = "frames"
WRAP = (True, False, False)
RECORDS = {}

# The heat puffs and the wind gusts once per PERIOD. Cooling and friction make the air forget how it
# started, so the last period repeats and the clip loops.
PERIOD = 64
STEPS = 7 * PERIOD
SIZE = 64  # Twice the output. finish() averages it down.


def start(n, records, generator, device):
    def rand(low, high):
        return low + (high - low) * torch.rand(n, 1, 1, generator=generator, device=device)

    y = torch.arange(SIZE, device=device).view(1, -1, 1)
    x = torch.arange(SIZE, device=device).view(1, 1, -1)
    width = rand(3.0, 9.0)
    edge = torch.minimum(torch.minimum(x, SIZE - 1 - x), y).float()  # Smoke leaves at the top and the sides.
    empty = torch.zeros(n, SIZE, SIZE, device=device)
    return {
        "smoke": empty.clone(), "heat": empty.clone(), "up": empty.clone(), "across": empty.clone(),
        "clip": torch.zeros(n, SHAPE[0], SIZE, SIZE, device=device),
        "source": torch.exp(-((x - SIZE / 2 + 0.5) ** 2 / width ** 2 + (y - SIZE + 6) ** 2 / 6) ),
        "power": rand(0.6, 1.8), "puff": rand(0.1, 1.0), "wind": rand(-0.4, 0.4), "gust": rand(0.0, 0.4),
        "cooling": rand(0.97, 0.99), "leave": (edge / 6).clamp(0, 1).expand(n, -1, -1) * 0.3 + 0.7,
    }


def carry(field, up, across):
    """Each cell takes the value the air brings to it from upstream."""
    n = len(field)
    row = torch.arange(SIZE, device=field.device).view(1, -1, 1) + up
    column = torch.arange(SIZE, device=field.device).view(1, 1, -1) - across
    y, x = row.floor(), column.floor()
    fy, fx = row - y, column - x
    y, x = y.long(), x.long()

    def at(a, b):
        return field.reshape(n, -1).gather(1, (a % SIZE * SIZE + b % SIZE).reshape(n, -1)).reshape(field.shape)

    return ((at(y, x) * (1 - fx) + at(y, x + 1) * fx) * (1 - fy)
            + (at(y + 1, x) * (1 - fx) + at(y + 1, x + 1) * fx) * fy)


def squeeze(up, across):
    """Air does not pile up: remove the part of the flow that would compress it."""
    fy = torch.fft.fftfreq(SIZE, device=up.device).view(1, -1, 1)
    fx = torch.fft.rfftfreq(SIZE, device=up.device).view(1, 1, -1)
    a, b = torch.fft.rfft2(up), torch.fft.rfft2(across)
    total = fy ** 2 + fx ** 2
    push = (fx * b - fy * a) / total.clamp_min(1e-9)
    return torch.fft.irfft2(a + fy * push, s=(SIZE, SIZE)), torch.fft.irfft2(b - fx * push, s=(SIZE, SIZE))


def step(state, i, generator):
    turn = 2 * math.pi * i / PERIOD
    up, across = state["up"], state["across"]
    feed = state["source"] * (1 + state["puff"] * math.sin(turn)) * state["power"]
    wind = state["wind"] + state["gust"] * math.sin(turn + 1)
    smoke = (carry(state["smoke"], up, across) + 0.10 * feed) * state["leave"] * 0.992
    heat = (carry(state["heat"], up, across) + 0.10 * feed) * state["cooling"] * state["leave"]
    lift = carry(up, up, across) * 0.96 + 0.11 * heat
    drift = carry(across, up, across)
    drift = drift + 0.03 * (wind - drift)
    up, across = squeeze(lift, drift)
    state.update(smoke=smoke, heat=heat, up=up.clamp(-3, 3), across=across.clamp(-3, 3))
    moment = i - (STEPS - PERIOD)
    if moment >= 0 and moment % (PERIOD // SHAPE[0]) == 0:
        state["clip"][:, moment * SHAPE[0] // PERIOD] = smoke
    return state


def finish(state):
    n = len(state["clip"])
    small = state["clip"].reshape(n, SHAPE[0], SHAPE[1], 2, SHAPE[2], 2).mean((3, 5))
    return 1.9 * (1 - torch.exp(-1.6 * small)) - 0.95


def measure(x):
    smoke = (x + 0.95).clamp_min(0)
    mass = smoke.sum((1, 2, 3)).clamp_min(1e-3)
    column = torch.arange(SHAPE[2], device=x.device) - (SHAPE[2] - 1) / 2
    return {
        "thickness": smoke.mean((1, 2, 3)),
        "lean": (smoke.sum((1, 2)) * column).sum(1) / mass,
        "churn": (x.roll(-1, 1) - x).abs().sum((1, 2, 3)) / mass,
    }
