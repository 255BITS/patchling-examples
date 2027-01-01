"""Real islands, with simulated rain and forest. Written by hand: train it with --data."""
import math

import torch
import torch.nn.functional as F

TITLE = "Islands that agree"
SUMMARY = "The height, rivers and forest of one island, as three layers of the same place."
SHAPE = (3, 32, 32)
AXIS = ["height", "rivers", "forest"]
WRAP = (False, False, False)

# Real places: latitude, longitude and the side of a square in km.
RECORDS = {
    "Kauai": ("terrain", 22.05, -159.53, 62), "Niihau": ("terrain", 21.9, -160.15, 36),
    "Oahu": ("terrain", 21.47, -158, 82), "Lanai": ("terrain", 20.83, -156.93, 32),
    "Maui": ("terrain", 20.8, -156.33, 84), "Hawaii": ("terrain", 19.6, -155.5, 165),
    "Kahoolawe": ("terrain", 20.55, -156.61, 22), "Corsica": ("terrain", 42.15, 9.1, 200),
    "Sardinia": ("terrain", 40.05, 9.05, 290), "Sicily": ("terrain", 37.5, 14.1, 320),
    "Elba": ("terrain", 42.78, 10.27, 34), "Malta": ("terrain", 35.92, 14.38, 48),
    "Ischia": ("terrain", 40.73, 13.9, 14), "Pantelleria": ("terrain", 36.79, 11.99, 18),
    "Crete": ("terrain", 35.2, 24.9, 275), "Rhodes": ("terrain", 36.2, 27.95, 88),
    "Paros": ("terrain", 37.07, 25.19, 28), "Santorini": ("terrain", 36.4, 25.43, 24),
    "Andros": ("terrain", 37.84, 24.86, 44), "Ikaria": ("terrain", 37.6, 26.17, 48),
    "Samos": ("terrain", 37.74, 26.82, 52), "Lemnos": ("terrain", 39.9, 25.23, 42),
    "Thasos": ("terrain", 40.69, 24.66, 34), "Skyros": ("terrain", 38.87, 24.55, 40),
    "Kefalonia": ("terrain", 38.25, 20.57, 54), "Zakynthos": ("terrain", 37.79, 20.78, 42),
    "Kythira": ("terrain", 36.24, 22.98, 36), "Cyprus": ("terrain", 35.05, 33.2, 235),
    "Mallorca": ("terrain", 39.62, 2.98, 108), "Menorca": ("terrain", 39.97, 4.08, 56),
    "Ibiza": ("terrain", 38.98, 1.42, 50), "Tenerife": ("terrain", 28.28, -16.58, 90),
    "Gran Canaria": ("terrain", 27.96, -15.6, 60), "La Palma": ("terrain", 28.68, -17.86, 50),
    "La Gomera": ("terrain", 28.12, -17.24, 30), "El Hierro": ("terrain", 27.74, -18.03, 32),
    "Fuerteventura": ("terrain", 28.4, -14.05, 110), "Lanzarote": ("terrain", 29.05, -13.65, 66),
    "Madeira": ("terrain", 32.75, -17, 62), "Porto Santo": ("terrain", 33.07, -16.34, 18),
    "Sao Miguel": ("terrain", 37.8, -25.5, 72), "Terceira": ("terrain", 38.72, -27.22, 36),
    "Faial": ("terrain", 38.58, -28.7, 28), "Flores Azores": ("terrain", 39.45, -31.2, 24),
    "Santa Maria": ("terrain", 36.97, -25.1, 22), "Sao Nicolau": ("terrain", 16.6, -24.25, 52),
    "Santiago": ("terrain", 15.08, -23.63, 62), "Fogo": ("terrain", 14.93, -24.38, 34),
    "Boa Vista": ("terrain", 16.1, -22.82, 40), "Sal": ("terrain", 16.73, -22.93, 36),
    "Maio": ("terrain", 15.2, -23.15, 30), "Brava": ("terrain", 14.85, -24.7, 14),
    "Iceland": ("terrain", 64.9, -18.6, 560), "Isle of Man": ("terrain", 54.23, -4.55, 58),
    "Gotland": ("terrain", 57.5, 18.55, 130), "Bornholm": ("terrain", 55.13, 14.92, 46),
    "Streymoy": ("terrain", 62.1, -7, 90), "Rum": ("terrain", 57, -6.34, 18),
    "Jamaica": ("terrain", 18.12, -77.3, 240), "Puerto Rico": ("terrain", 18.22, -66.43, 185),
    "Hispaniola": ("terrain", 18.9, -71, 680), "Guadeloupe": ("terrain", 16.2, -61.5, 76),
    "Dominica": ("terrain", 15.43, -61.35, 50), "Martinique": ("terrain", 14.65, -61, 70),
    "Saint Lucia": ("terrain", 13.9, -60.97, 46), "Saint Vincent": ("terrain", 13.25, -61.19, 32),
    "Grenada": ("terrain", 12.12, -61.68, 36), "Barbados": ("terrain", 13.18, -59.55, 36),
    "Trinidad": ("terrain", 10.45, -61.27, 110), "Tobago": ("terrain", 11.25, -60.68, 46),
    "Saint Kitts": ("terrain", 17.33, -62.75, 36), "Nevis": ("terrain", 17.15, -62.58, 15),
    "Montserrat": ("terrain", 16.74, -62.19, 20), "Antigua": ("terrain", 17.08, -61.8, 28),
    "Curacao": ("terrain", 12.18, -68.97, 64), "Aruba": ("terrain", 12.51, -69.97, 34),
    "Bonaire": ("terrain", 12.2, -68.27, 42), "Saint Croix": ("terrain", 17.74, -64.75, 44),
    "Margarita": ("terrain", 11, -64, 74), "Reunion": ("terrain", -21.13, 55.53, 76),
    "Mauritius": ("terrain", -20.28, 57.57, 68), "Rodrigues": ("terrain", -19.72, 63.43, 22),
    "Grande Comore": ("terrain", -11.65, 43.33, 70), "Anjouan": ("terrain", -12.22, 44.43, 44),
    "Moheli": ("terrain", -12.34, 43.73, 34), "Mayotte": ("terrain", -12.83, 45.15, 46),
    "Mahe": ("terrain", -4.68, 55.47, 32), "Pemba": ("terrain", -5.2, 39.78, 76),
    "Socotra": ("terrain", 12.5, 53.9, 140), "Bioko": ("terrain", 3.5, 8.7, 82),
    "Principe": ("terrain", 1.61, 7.4, 22), "Sao Tome": ("terrain", 0.23, 6.6, 54),
    "Saint Helena": ("terrain", -15.96, -5.7, 20), "Ascension": ("terrain", -7.95, -14.36, 16),
    "Tristan da Cunha": ("terrain", -37.11, -12.28, 15), "Gough": ("terrain", -40.32, -9.94, 16),
    "Sri Lanka": ("terrain", 7.85, 80.75, 450), "Tioman": ("terrain", 2.8, 104.17, 24),
    "Hainan": ("terrain", 19.2, 109.75, 310), "Jeju": ("terrain", 33.38, 126.55, 80),
    "Ulleungdo": ("terrain", 37.5, 130.87, 14), "Tsushima": ("terrain", 34.4, 129.33, 90),
    "Yakushima": ("terrain", 30.35, 130.53, 34), "Tanegashima": ("terrain", 30.58, 130.98, 66),
    "Amami": ("terrain", 28.3, 129.4, 70), "Okinawa": ("terrain", 26.5, 127.95, 115),
    "Sado": ("terrain", 38.05, 138.4, 72), "Rishiri": ("terrain", 45.18, 141.24, 24),
    "Iki": ("terrain", 33.79, 129.72, 20), "Oki Dogo": ("terrain", 36.25, 133.28, 24),
    "Hokkaido": ("terrain", 43.3, 142.9, 520), "Paramushir": ("terrain", 50.35, 155.75, 110),
    "Bali": ("terrain", -8.4, 115.15, 150), "Sumbawa": ("terrain", -8.65, 117.95, 280),
    "Buru": ("terrain", -3.4, 126.65, 150), "Nias": ("terrain", 1.1, 97.55, 140),
    "Siberut": ("terrain", -1.4, 98.9, 120), "Camiguin": ("terrain", 9.17, 124.72, 24),
    "Marinduque": ("terrain", 13.4, 121.97, 48), "Catanduanes": ("terrain", 13.8, 124.25, 72),
    "Siquijor": ("terrain", 9.2, 123.57, 32), "Luzon": ("terrain", 16.2, 121.3, 720),
    "Halmahera": ("terrain", 0.8, 127.9, 360), "New Britain": ("terrain", -5.7, 150.6, 480),
    "Bougainville": ("terrain", -6.2, 155.2, 210), "Manus": ("terrain", -2.1, 146.95, 105),
    "Guadalcanal": ("terrain", -9.6, 160.1, 165), "Santa Isabel": ("terrain", -8, 159.1, 230),
    "Makira": ("terrain", -10.6, 161.85, 145), "New Caledonia": ("terrain", -21.3, 165.5, 420),
    "Efate": ("terrain", -17.68, 168.38, 52), "Tanna": ("terrain", -19.5, 169.35, 44),
    "Erromango": ("terrain", -18.82, 169.1, 60), "Espiritu Santo": ("terrain", -15.35, 166.85, 130),
    "Kadavu": ("terrain", -19.03, 178.2, 64), "Savaii": ("terrain", -13.62, -172.45, 84),
    "Upolu": ("terrain", -13.92, -171.73, 80), "Tahiti": ("terrain", -17.67, -149.4, 66),
    "Moorea": ("terrain", -17.53, -149.83, 20), "Raiatea": ("terrain", -16.83, -151.44, 28),
    "Nuku Hiva": ("terrain", -8.87, -140.13, 34), "Rapa Nui": ("terrain", -27.12, -109.36, 28),
    "Pohnpei": ("terrain", 6.88, 158.23, 30), "Kosrae": ("terrain", 5.31, 162.98, 20),
    "Guam": ("terrain", 13.45, 144.78, 56), "Saipan": ("terrain", 15.19, 145.75, 26),
    "Babeldaob": ("terrain", 7.5, 134.57, 48), "Tasmania": ("terrain", -42.1, 146.6, 370),
    "King Island": ("terrain", -39.88, 143.98, 74), "Flinders Island": ("terrain", -40, 148.1, 72),
    "Lord Howe": ("terrain", -31.55, 159.08, 13), "Norfolk": ("terrain", -29.04, 167.95, 12),
    "North Island": ("terrain", -38.8, 175.9, 840), "South Island": ("terrain", -43.9, 170.6, 860),
    "Stewart Island": ("terrain", -46.98, 167.85, 82), "Great Barrier": ("terrain", -36.2, 175.42, 48),
    "Chatham": ("terrain", -43.95, -176.5, 62), "Auckland Island": ("terrain", -50.7, 166.1, 54),
    "Campbell Island": ("terrain", -52.54, 169.15, 20), "Macquarie": ("terrain", -54.62, 158.86, 38),
    "Santa Cruz": ("terrain", 34.02, -119.75, 44), "Santa Catalina": ("terrain", 33.38, -118.42, 36),
    "Santa Rosa": ("terrain", 33.97, -120.1, 30), "San Clemente": ("terrain", 32.9, -118.5, 38),
    "Guadalupe": ("terrain", 29.05, -118.28, 42), "Cedros": ("terrain", 28.2, -115.22, 42),
    "Socorro": ("terrain", 18.78, -110.97, 20), "Santiago Galapagos": ("terrain", -0.25, -90.72, 42),
    "Santa Cruz Galapagos": ("terrain", -0.63, -90.35, 46), "San Cristobal": ("terrain", -0.85, -89.45, 56),
    "Floreana": ("terrain", -1.3, -90.44, 22), "Robinson Crusoe": ("terrain", -33.64, -78.85, 22),
    "Alexander Selkirk": ("terrain", -33.76, -80.78, 15), "Cocos": ("terrain", 5.53, -87.06, 11),
    "Coiba": ("terrain", 7.48, -81.78, 52), "Unalaska": ("terrain", 53.6, -166.8, 130),
    "Atka": ("terrain", 52.15, -174.5, 115), "Attu": ("terrain", 52.9, 172.9, 72),
    "Saint Lawrence": ("terrain", 63.4, -170.3, 165), "Jan Mayen": ("terrain", 71, -8.4, 60),
    "Bear Island": ("terrain", 74.45, 19, 26), "South Georgia": ("terrain", -54.4, -36.8, 180),
    "Kerguelen": ("terrain", -49.35, 69.5, 150), "Heard": ("terrain", -53.1, 73.5, 46),
    "Marion": ("terrain", -46.9, 37.74, 26), "Bouvet": ("terrain", -54.42, 3.36, 12),
    "Staten Island": ("terrain", -54.8, -64.3, 78),
}

FILL, RAIN = 120, 260  # Steps to fill hollows that would trap rivers, then steps of rain and growth.
STEPS = FILL + RAIN
SIZE = 64  # finish() averages it down to SHAPE.
AROUND = [(0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)]


def around(field):
    """The eight neighbors of every cell, stacked. Beyond the border lies deep sea."""
    wide = F.pad(field, (1, 1, 1, 1), value=0.0)
    return torch.stack([wide[:, 1 + a:1 + a + SIZE, 1 + b:1 + b + SIZE] for a, b in AROUND], 1)


def start(n, records, generator, device):
    def rand(low, high):
        return low + (high - low) * torch.rand(n, 1, 1, generator=generator, device=device)

    places = torch.stack(list(records.values()))
    height = places[torch.randint(len(places), (n,), generator=generator, device=device)]
    # Turn, mirror and resize each island, so that one real place serves many samples.
    angle, zoom = rand(0, 2 * math.pi)[:, 0], rand(0.75, 1.15)[:, 0]
    mirror = torch.where(rand(0, 1)[:, 0] < 0.5, -1.0, 1.0)
    turn = torch.stack([torch.cat([angle.cos() * mirror, -angle.sin(), 0 * angle], 1),
                        torch.cat([angle.sin() * mirror, angle.cos(), 0 * angle], 1)], 1) * zoom[:, :, None]
    grid = F.affine_grid(turn, (n, 1, SIZE, SIZE), align_corners=False)
    height = F.grid_sample(height[:, None].clamp_min(-50) + 50, grid, align_corners=False)[:, 0] - 50
    land = height > 1
    peak = height.amax((1, 2), keepdim=True).clamp_min(50)
    wind = rand(0, 2 * math.pi)
    slope_y, slope_x = (height.roll(-1, 1) - height.roll(1, 1)) / peak, (height.roll(-1, 2) - height.roll(1, 2)) / peak
    windward = slope_x * wind.cos() + slope_y * wind.sin()  # Air that climbs a slope drops its rain there.
    wet = rand(0.3, 1.0)
    return {
        "height": torch.where(land, height, torch.zeros_like(height)), "peak": peak, "land": land,
        "ground": torch.where(land, peak * 2, torch.zeros_like(height)),  # Sinks until water can leave everywhere.
        "rain": land * wet * (1 + 6 * windward).clamp(0.15, 3),
        "water": torch.zeros_like(height),
        "trees": land * (torch.rand(height.shape, generator=generator, device=device) < 0.01).float(),
        "treeline": rand(0.35, 1.0) * peak, "wet": wet,
    }


def step(state, i, generator):
    land, ground, water = state["land"], state["ground"], state["water"]
    if i < FILL:
        lowest = around(ground).amin(1) + 1e-3 * state["peak"]
        state["ground"] = torch.where(land, torch.maximum(state["height"], torch.minimum(ground, lowest)), ground)
        return state
    # Water moves one cell per step, mostly down the steepest way.
    drop = (ground[:, None] - around(ground)).clamp_min(0) ** 2
    share = drop / drop.sum(1, keepdim=True).clamp_min(1e-9)
    sent = water[:, None] * share
    arriving = sum(around(sent[:, k])[:, k ^ 1 if k < 4 else 11 - k] for k in range(8))
    state["water"] = (arriving + state["rain"]) * land
    # Trees seed their neighbors. They like damp, low ground near water, and die where it is dry or high.
    trees = state["trees"]
    damp = (0.6 * state["rain"] + 0.25 * torch.log1p(water)).clamp(0, 1.5)
    high = state["height"] / state["treeline"]
    suits = (damp - 0.45).clamp(-0.5, 1) * (1.3 - high).clamp(0, 1) - 0.3 * (high > 1)
    seeds = 0.5 * trees + 0.5 * around(trees).mean(1)
    state["trees"] = ((trees + 0.35 * suits * seeds * (1.05 - trees)).clamp(0, 1)) * land
    return state


def finish(state):
    n = len(state["land"])
    land = state["land"].float()
    rise = (state["height"] / state["peak"]) ** 0.7 * (state["peak"] / 2500).clamp(0.35, 1) ** 0.5
    height = torch.where(state["land"], 0.15 + 0.85 * rise, torch.zeros_like(rise))
    large = land.sum((1, 2), keepdim=True).clamp_min(1)
    river = (torch.log(state["water"].clamp_min(1e-3) / (0.005 * large)) / 2.2).clamp(0, 1)
    river = torch.maximum(river, 0.7 * around(river).amax(1)) * land  # Two cells wide, so that it survives averaging.
    layers = torch.stack([height, river, state["trees"]], 1)
    return 1.9 * layers.reshape(n, 3, SHAPE[1], SIZE // SHAPE[1], SHAPE[2], SIZE // SHAPE[2]).mean((3, 5)) - 0.95


def measure(x):
    lit = ((x + 0.95) / 1.9).clamp(0, 1)
    height, river, trees = lit.unbind(1)
    land = (height > 0.1).float()
    area = land.sum((1, 2)).clamp_min(1)
    return {
        "size": land.mean((1, 2)),
        "relief": (height * land).sum((1, 2)) / area,
        "rivers": (river * land).sum((1, 2)) / area,
        "forest": (trees * land).sum((1, 2)) / area,
    }
