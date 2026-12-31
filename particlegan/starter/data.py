"""The training set, invented in code. Patchling rewrites this file for each direction."""
import math

import torch

TITLE = "Swaying spots"
SUMMARY = "One soft spot sways across a tile that repeats in time and space."

# (channels, height, width) of one sample.
SHAPE = (8, 32, 32)

# "frames": channels are consecutive moments of one clip.
# "rgb": three color channels. Or a list naming each channel, such as ["height", "foam"].
AXIS = "frames"

# Does the sample continue seamlessly from the last (channel, row, column) to the first?
WRAP = (True, True, True)


def sample(n, generator, device):
    """Return n fresh samples as float32 in [-1, 1], shaped (n, *SHAPE)."""
    frames, height, width = SHAPE

    def rand(*shape):
        return torch.rand(*shape, generator=generator, device=device)

    t = torch.arange(frames, device=device).view(1, -1, 1, 1) / frames
    y = torch.arange(height, device=device).view(1, 1, -1, 1) / height
    x = torch.arange(width, device=device).view(1, 1, 1, -1) / width
    row, column = rand(n, 1, 1, 1), rand(n, 1, 1, 1)
    size = 0.08 + 0.14 * rand(n, 1, 1, 1)
    sway = 0.3 * rand(n, 1, 1, 1)
    # Cosine distance wraps at the edges, and one whole sway per clip makes it loop.
    column = column + sway * torch.sin(2 * math.pi * t)
    distance = 2 - torch.cos(2 * math.pi * (y - row)) - torch.cos(2 * math.pi * (x - column))
    return 2 * torch.exp(-distance / (4 * math.pi ** 2 * size ** 2 / 2)) - 1


def measure(x):
    """Name what varies between samples. Returns {name: tensor of shape (n,)}."""
    lit = (x + 1) / 2
    return {
        "size": lit.mean((1, 2, 3)),
        "motion": (x.roll(-1, 1) - x).abs().mean((1, 2, 3)) / lit.mean((1, 2, 3)),
    }
