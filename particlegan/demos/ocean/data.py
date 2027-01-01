"""The training set, invented in code. Patchling rewrites this file for each direction."""
import math

import torch

TITLE = "Ocean wave tiles"
SUMMARY = "Seamless looping height maps of ocean waves driven by wind direction and chop."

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

    def randint(low, high, shape):
        return torch.randint(low, high, shape, generator=generator, device=device)

    t = torch.arange(frames, device=device).view(1, -1, 1, 1) / frames
    y = torch.arange(height, device=device).view(1, 1, -1, 1) / height
    x = torch.arange(width, device=device).view(1, 1, 1, -1) / width

    # Shared wind direction from 8 compass headings using integer base vectors so tiles wrap cleanly.
    headings = torch.tensor(
        [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]],
        dtype=torch.float32,
        device=device,
    )
    idx = randint(0, 8, (n,))
    dx = headings[idx, 0].view(n, 1, 1, 1)
    dy = headings[idx, 1].view(n, 1, 1, 1)

    # Scale (1 = long swell, 2 = tighter waves) and sea-state choppiness.
    scale = randint(1, 3, (n, 1, 1, 1)).float()
    chop = rand(n, 1, 1, 1)
    cross = 0.10 + 0.35 * rand(n, 1, 1, 1)

    tau = 2 * math.pi
    # Fixed starting phases keep shifted copies from blurring together during training.
    p1 = tau * (scale * (dx * x + dy * y) - t)
    # Cross-swell roughly perpendicular to the wind direction.
    p2 = tau * (scale * (-dy * x + dx * y) - t) + 1.1
    # Shorter wind-driven chop kept at 1 cycle per clip so consecutive frames stay smooth.
    p3 = tau * (2 * scale * (dx * x + dy * y) - t) + 0.5

    # Sharpen crests and broaden troughs for a trochoidal ocean profile.
    swell = torch.sin(p1) - 0.25 * chop * torch.cos(2 * p1)
    cross_wave = cross * torch.sin(p2)
    ripple = (0.15 + 0.35 * chop) * torch.sin(p3)

    height_map = swell + cross_wave + ripple
    # Scale into [-1, 1] with a target std around 0.4-0.5 and minimal clipping.
    amp = 0.42 + 0.25 * chop
    return torch.clamp(height_map * amp, -1.0, 1.0)


def measure(x):
    """Name what varies between samples. Returns {name: tensor of shape (n,)}."""
    std = x.std((1, 2, 3))
    grad_y = (x.roll(-1, 2) - x).abs().mean((1, 2, 3))
    grad_x = (x.roll(-1, 3) - x).abs().mean((1, 2, 3))
    return {
        "roughness": std,
        "tightness": (grad_y + grad_x) / (std + 1e-6),
        "tilt": (grad_y - grad_x) / (grad_y + grad_x + 1e-6),
    }
