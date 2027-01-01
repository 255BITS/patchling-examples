"""The training set, invented in code. Patchling rewrites this file for each direction."""
import math

import torch

TITLE = "Mossy stone floors"
SUMMARY = "Seamless dungeon stone floor tiles with dark mortar seams and creeping moss."

# (channels, height, width) of one sample.
SHAPE = (3, 32, 32)

# "frames": channels are consecutive moments of one clip.
# "rgb": three color channels. Or a list naming each channel, such as ["height", "foam"].
AXIS = "rgb"

# Does the sample continue seamlessly from the last (channel, row, column) to the first?
WRAP = (False, True, True)


def _periodic_noise(n, height, width, generator, device):
    """Smooth, seamlessly wrapping 2D field in [-1, 1] from a few low harmonics."""
    y = torch.arange(height, device=device, dtype=torch.float32).view(1, height, 1) / height
    x = torch.arange(width, device=device, dtype=torch.float32).view(1, 1, width) / width
    field = torch.zeros(n, height, width, device=device)
    freqs = ((1, 0), (0, 1), (1, 1), (1, -1), (2, 1), (1, -2), (2, -1), (2, 2))
    for ky, kx in freqs:
        phase = 2 * math.pi * torch.rand(n, 1, 1, generator=generator, device=device)
        amp = (torch.rand(n, 1, 1, generator=generator, device=device) * 2 - 1) / math.hypot(ky, kx)
        field = field + amp * torch.cos(2 * math.pi * (ky * y + kx * x) + phase)
    peak = field.abs().amax((1, 2), keepdim=True).clamp(min=1e-4)
    return field / peak


def sample(n, generator, device):
    """Return n fresh samples as float32 in [-1, 1], shaped (n, *SHAPE)."""
    _, height, width = SHAPE

    def rand(*shape):
        return torch.rand(*shape, generator=generator, device=device)

    def randint(low, high, shape):
        return torch.randint(low, high, shape, generator=generator, device=device)

    y = torch.arange(height, device=device, dtype=torch.float32).view(1, height, 1) / height
    x = torch.arange(width, device=device, dtype=torch.float32).view(1, 1, width) / width

    # Whole numbers of rows and columns per tile keep the stone grid seamless.
    rows = randint(2, 5, (n, 1, 1)).float()
    cols = randint(2, 5, (n, 1, 1)).float()
    stagger = 0.5 * randint(0, 2, (n, 1, 1)).float()

    # Slight periodic wobble makes the cut stone edges feel weathered.
    wobble_y = _periodic_noise(n, height, width, generator, device)
    wobble_x = _periodic_noise(n, height, width, generator, device)
    wy = (y + 0.015 * wobble_y) * rows
    wx = (x + 0.015 * wobble_x) * cols + torch.floor(wy) * stagger

    fy = wy - torch.floor(wy)
    fx = wx - torch.floor(wx)

    # Distance to the nearest mortar seam in each stone, in [0, 0.5].
    dy = torch.minimum(fy, 1.0 - fy)
    dx = torch.minimum(fx, 1.0 - fx)
    edge = torch.minimum(dy, dx)

    # Mortar is dark and roughly 2 pixels wide.
    seam_width = 0.06 + 0.06 * rand(n, 1, 1)
    stone_mask = torch.sigmoid((edge - seam_width) / 0.022)

    # Per-stone shade variation (hashed from the wrapped stone cell index).
    cell_y = torch.floor(wy) % rows
    cell_x = torch.floor(wx) % cols
    seed = rand(n, 1, 1) * 100.0
    stone_tone = 0.5 + 0.5 * torch.sin(cell_y * 12.9898 + cell_x * 78.233 + seed)
    bevel = ((edge - seam_width) / 0.16).clamp(0.0, 1.0).pow(0.6)
    tex = _periodic_noise(n, height, width, generator, device)
    grain = rand(n, height, width) * 2.0 - 1.0

    # Shared palette cause: cool slate stone to warm damp sandstone.
    warmth = rand(n, 1, 1)
    base_lum = 0.26 + 0.28 * stone_tone + 0.14 * bevel + 0.06 * tex + 0.04 * grain
    stone_r = base_lum * (0.86 + 0.26 * warmth)
    stone_g = base_lum * (0.94 + 0.06 * warmth)
    stone_b = base_lum * (1.06 - 0.26 * warmth)

    mortar = 0.07 + 0.05 * (0.5 + 0.5 * tex) + 0.02 * grain
    r = mortar + stone_mask * (stone_r - mortar)
    g = mortar + stone_mask * (stone_g - mortar)
    b = mortar + stone_mask * (stone_b - mortar)

    # Moss grows out from the mortar seams driven by one shared wetness/moss amount.
    moss_amount = rand(n, 1, 1)
    moss_field = _periodic_noise(n, height, width, generator, device)
    moss_reach = 0.03 + 0.26 * moss_amount
    moss_patch = moss_reach - edge + 0.13 * moss_field + 0.03 * grain
    moss_mask = torch.sigmoid(moss_patch / 0.025) * moss_amount.pow(0.8).clamp(0.0, 1.0)
    moss_mask = (moss_mask * (1.15 - 0.35 * stone_mask)).clamp(0.0, 1.0)

    moss_r = 0.12 + 0.10 * (0.5 + 0.5 * moss_field) + 0.03 * grain
    moss_g = 0.36 + 0.24 * (0.5 + 0.5 * moss_field) + 0.05 * grain
    moss_b = 0.09 + 0.07 * (0.5 + 0.5 * moss_field) + 0.02 * grain

    r = r + moss_mask * (moss_r - r)
    g = g + moss_mask * (moss_g - g)
    b = b + moss_mask * (moss_b - b)

    rgb = torch.stack((r, g, b), dim=1)
    return (rgb * 2.0 - 1.0).clamp(-1.0, 1.0)


def measure(x):
    """Name what varies between samples. Returns {name: tensor of shape (n,)}."""
    rgb = (x + 1.0) / 2.0
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    dy = (lum.roll(-1, 1) - lum).abs().mean((1, 2))
    dx = (lum.roll(-1, 2) - lum).abs().mean((1, 2))
    return {
        "moss": (g - 0.5 * (r + b)).clamp(min=0.0).mean((1, 2)),
        "brightness": lum.mean((1, 2)),
        "seams": 0.5 * (dx + dy),
    }
