"""The training set, invented in code. Patchling rewrites this file for each direction."""
import math

import torch

TITLE = "Campfire flicker"
SUMMARY = "A looping top-down light pool that pulses and leans like a campfire at night."

# (channels, height, width) of one sample.
SHAPE = (8, 32, 32)

# "frames": channels are consecutive moments of one clip.
# "rgb": three color channels. Or a list naming each channel, such as ["height", "foam"].
AXIS = "frames"

# Does the sample continue seamlessly from the last (channel, row, column) to the first?
WRAP = (True, False, False)


def sample(n, generator, device):
    """Return n fresh samples as float32 in [-1, 1], shaped (n, *SHAPE)."""
    frames, height, width = SHAPE

    def rand(*shape):
        return torch.rand(*shape, generator=generator, device=device)

    # Time in [0, 1), spatial coordinates centered at (0, 0) in [-0.5, 0.5).
    t = torch.arange(frames, device=device).view(1, -1, 1, 1) / frames
    y = (torch.arange(height, device=device) + 0.5).view(1, 1, -1, 1) / height - 0.5
    x = (torch.arange(width, device=device) + 0.5).view(1, 1, 1, -1) / width - 0.5
    angle = 2 * math.pi * t

    # Shared causes: fire size, wind direction, and how gusty the flicker is.
    size = 0.11 + 0.19 * rand(n, 1, 1, 1)
    wind_angle = 2 * math.pi * rand(n, 1, 1, 1)
    gust = 0.25 + 0.75 * rand(n, 1, 1, 1)
    lean = 0.02 + 0.20 * rand(n, 1, 1, 1)

    wx = torch.cos(wind_angle)
    wy = torch.sin(wind_angle)

    # Fixed starting phase so the network does not blur shifted copies together.
    # Use smooth 1 and 2 whole cycles per clip so the loop wraps without a jump.
    pulse1 = torch.cos(angle)
    pulse2 = torch.cos(2 * angle)
    pulse3 = torch.sin(2 * angle)
    sway = 0.06 * gust * (pulse1 + 0.55 * pulse2)

    # Steady central ember glow.
    r2_ember = x ** 2 + y ** 2
    ember = torch.exp(-r2_ember / (2 * (size * 0.55) ** 2))

    # Primary flame pool: stretches and leans slightly along the wind direction.
    dx1 = x - (lean * 0.5 + sway) * wx + 0.04 * gust * pulse2 * wy
    dy1 = y - (lean * 0.5 + sway) * wy - 0.04 * gust * pulse2 * wx
    radius1 = size * (1.0 + 0.35 * gust * pulse1 + 0.20 * gust * pulse2)
    # Slight elongation along the wind axis.
    along1 = dx1 * wx + dy1 * wy
    across1 = -dx1 * wy + dy1 * wx
    r2_flame = (along1 / 1.25) ** 2 + across1 ** 2
    flame = torch.exp(-r2_flame / (2 * radius1 ** 2))

    # Secondary smaller tongue pushed further downwind, flickering faster.
    dx2 = x - (lean + 0.07 * gust * pulse3) * wx - 0.05 * gust * pulse1 * wy
    dy2 = y - (lean + 0.07 * gust * pulse3) * wy + 0.05 * gust * pulse1 * wx
    radius2 = size * 0.58 * (0.85 + 0.42 * gust * pulse3)
    tongue = torch.exp(-(dx2 ** 2 + dy2 ** 2) / (2 * radius2 ** 2))

    # Combine layers with a warm light falloff; keep values cleanly in [-1, 1].
    flame_glow = 0.64 * flame * (0.78 + 0.22 * gust * pulse1)
    light = 0.28 * ember + flame_glow + 0.42 * tongue * (0.55 + 0.45 * pulse2)
    light = light / (0.82 + 0.38 * light)
    return (2.0 * light - 1.0).clamp(-1.0, 1.0)


def measure(x):
    """Name what varies between samples. Returns {name: tensor of shape (n,)}."""
    lit = (x + 1) / 2
    _, _, height, width = x.shape
    mass = lit.sum((1, 2, 3)).clamp(min=1e-6)
    y = (torch.arange(height, device=x.device) + 0.5).view(1, 1, -1, 1) / height - 0.5
    xc = (torch.arange(width, device=x.device) + 0.5).view(1, 1, 1, -1) / width - 0.5
    cy = (lit * y).sum((1, 2, 3)) / mass
    cx = (lit * xc).sum((1, 2, 3)) / mass
    return {
        "glow": lit.mean((1, 2, 3)),
        "flicker": (x.roll(-1, 1) - x).abs().mean((1, 2, 3)),
        "lean": torch.sqrt(cx ** 2 + cy ** 2),
    }
