"""The training set, made by a simulation. Patchling rewrites this file for each direction."""
import math

import torch

TITLE = "Ripples in a tray"
SUMMARY = "Two drips beat into shallow water, in a clip that repeats in time and space."

# (channels, height, width) of one sample.
SHAPE = (8, 32, 32)

# "frames": channels are consecutive moments of one clip.
# "rgb": three color channels. Or a list naming each channel, such as ["height", "foam"].
AXIS = "frames"

# Does the sample continue seamlessly from the last (channel, row, column) to the first?
WRAP = (True, True, True)

# Real data to start from, such as {"Kauai": ("terrain", 22.05, -159.53, 60)}. This one needs none.
RECORDS = {}

# The drips beat once per PERIOD. Friction makes the water forget how it started, so after a few
# periods it repeats too, and the last period is a perfect loop.
PERIOD = 64
STEPS = 7 * PERIOD


def start(n, records, generator, device):
    """The state of n independent runs: tensors whose first dimension is n."""
    frames, height, width = SHAPE

    def rand(low, high):
        return low + (high - low) * torch.rand(n, 1, 1, generator=generator, device=device)

    y = torch.arange(height, device=device).view(1, -1, 1)
    x = torch.arange(width, device=device).view(1, 1, -1)

    def drip(row, column):
        down = (y - row + height / 2) % height - height / 2
        across = (x - column + width / 2) % width - width / 2
        return torch.exp(-(down ** 2 + across ** 2) / 5)

    angle, far = rand(0, 2 * math.pi), rand(6, 14)
    second = drip(height / 2 + far * angle.sin(), width / 2 + far * angle.cos())
    drips = drip(height / 2, width / 2) + rand(0, 1) * second
    return {
        "level": torch.zeros(n, height, width, device=device),
        "speed": torch.zeros(n, height, width, device=device),
        "drips": drips - drips.mean((1, 2), keepdim=True),  # Pushing water down somewhere lifts it elsewhere.
        "depth": rand(0.02, 0.12),  # Waves travel faster in deeper water, so they are longer.
        "friction": rand(0.02, 0.05),
        "clip": torch.zeros(n, *SHAPE, device=device),
    }


def step(state, i, generator):
    """One moment later. Every cell is pulled toward its four neighbors."""
    level, speed = state["level"], state["speed"]
    pull = level.roll(1, 1) + level.roll(-1, 1) + level.roll(1, 2) + level.roll(-1, 2) - 4 * level
    push = 0.05 * math.cos(2 * math.pi * i / PERIOD) * state["drips"]
    speed = (speed + state["depth"] * pull + push) * (1 - state["friction"])
    state["level"], state["speed"] = level + speed, speed
    moment = i - (STEPS - PERIOD)
    if moment >= 0 and moment % (PERIOD // SHAPE[0]) == 0:
        state["clip"][:, moment * SHAPE[0] // PERIOD] = state["level"]
    return state


def finish(state):
    """Turn the final state into float32 samples within [-1, 1], shaped (n, *SHAPE)."""
    return torch.tanh(2 * state["clip"])


def measure(x):
    """Name what varies between samples. Returns {name: tensor of shape (n,)}."""
    height = x.std((1, 2, 3))
    slope = (x.roll(-1, 2) - x).square().mean((1, 2, 3)).sqrt()
    return {"height": height, "spacing": height / slope.clamp_min(1e-4)}
