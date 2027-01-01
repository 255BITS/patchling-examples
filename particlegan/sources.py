"""Real records for data.py. This is the only part of the example that downloads data.

data.py never touches the network. It lists what it wants in RECORDS, as plain values:

    RECORDS = {"Kauai": ("terrain", 22.05, -159.53, 60)}

The list is read without running data.py. Each entry names a source below and gives it numbers,
so a file written by a model cannot choose an address. Downloads are kept in .cache.
"""
import ast
from concurrent.futures import ThreadPoolExecutor
import io
import json
import math
import os
from pathlib import Path
import urllib.error
import urllib.request

import numpy as np
from PIL import Image

CACHE = Path(__file__).resolve().parent / ".cache"
MAX_RECORDS = 400
GRID = 128

TERRAIN = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png"
# Each tile names the surveys it was built from. These are the credits they ask for.
# https://github.com/tilezen/joerd/blob/master/docs/attribution.md
TERRAIN_CREDITS = {
    "srtm": "SRTM courtesy of the U.S. Geological Survey (public domain)",
    "gmted": "GMTED2010 courtesy of the U.S. Geological Survey (public domain)",
    "ned": "3DEP courtesy of the U.S. Geological Survey (public domain)",
    "etopo1": "ETOPO1, U.S. National Oceanic and Atmospheric Administration (public domain)",
    "eudem": "EU-DEM, produced using Copernicus data and information funded by the European Union",
    "nrcan": "Contains information licensed under the Open Government Licence - Canada",
    "mx_lidar": "INEGI, Continental relief, 2016",
    "pgdc": "ArcticDEM, created from DigitalGlobe, Inc., imagery and funded under National Science Foundation "
            "awards 1043681, 1559691 and 1542736",
}
OTHER_CREDIT = "Some tiles need another credit: see github.com/tilezen/joerd/blob/master/docs/attribution.md"


class Unavailable(Exception):
    """A record that cannot be loaded. The message goes back to the model."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def terrain_tile(z, x, y):
    """One 256x256 tile of heights in meters, and the surveys behind it."""
    path = CACHE / "terrain" / str(z) / str(x) / f"{y}.png"
    notes = path.with_suffix(".json")
    if not (path.exists() and notes.exists()):
        address = TERRAIN.format(z=z, x=x, y=y)
        opener = urllib.request.build_opener(NoRedirect)
        for attempt in range(3):
            try:
                with opener.open(address, timeout=30) as reply:
                    content = reply.read(2_000_000)
                    surveys = reply.headers.get("x-amz-meta-x-imagery-sources", "")
                break
            except (urllib.error.URLError, TimeoutError) as error:
                if attempt == 2:
                    raise Unavailable(f"could not download {address}: {error}") from None
        path.parent.mkdir(parents=True, exist_ok=True)
        # Two runs may share the cache, so each file appears complete or not at all.
        for target, data in ((path, content), (notes, json.dumps(surveys).encode())):
            part = target.with_name(f"{target.name}.{os.getpid()}.{os.urandom(4).hex()}")
            part.write_bytes(data)
            part.replace(target)
    red, green, blue = np.moveaxis(np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert("RGB"), np.float32), 2, 0)
    return red * 256 + green + blue / 256 - 32768, json.loads(notes.read_text())


def terrain(latitude, longitude, size_km):
    """A square of GRID x GRID heights in meters above the sea, north at the top, centered on a place."""
    if not (-80 <= latitude <= 80 and -180 <= longitude <= 180 and 2 <= size_km <= 1500):
        raise Unavailable("terrain needs latitude -80 to 80, longitude -180 to 180 and a side of 2 to 1500 km")
    circle = 40_075_017 * math.cos(math.radians(latitude))  # Meters around the world at this latitude.
    fine = size_km * 1000 / (2 * GRID)
    z = min(14, max(0, math.ceil(math.log2(circle / 256 / fine))))
    world = 256 * 2 ** z
    column = (longitude + 180) / 360 * world
    row = (1 - math.asinh(math.tan(math.radians(latitude))) / math.pi) / 2 * world
    side = size_km * 1000 / (circle / world)  # In tile pixels: one to two per point of the fine grid.
    offsets = ((np.arange(2 * GRID) + 0.5) / (2 * GRID) - 0.5) * side - 0.5
    rows, columns = np.clip(row + offsets, 0, world - 1.001), column + offsets
    y0, x0 = np.floor(rows).astype(int), np.floor(columns).astype(int)
    tiles, surveys = {}, set()
    for y in range(y0.min() // 256, (y0.max() + 1) // 256 + 1):
        for x in range(x0.min() // 256, (x0.max() + 1) // 256 + 1):
            tiles[y, x], names = terrain_tile(z, x % 2 ** z, y)
            surveys |= {name.strip().split("/")[0] for name in names.split(",") if name.strip()}
    top, left = min(y for y, _ in tiles), min(x for _, x in tiles)
    sheet = np.block([[tiles[y, x] for x in sorted({x for _, x in tiles})] for y in sorted({y for y, _ in tiles})])
    y0, x0, fy, fx = y0 - top * 256, x0 - left * 256, (rows % 1)[:, None], (columns % 1)[None]
    fine = ((sheet[np.ix_(y0, x0)] * (1 - fx) + sheet[np.ix_(y0, x0 + 1)] * fx) * (1 - fy)
            + (sheet[np.ix_(y0 + 1, x0)] * (1 - fx) + sheet[np.ix_(y0 + 1, x0 + 1)] * fx) * fy)
    credits = {next((text for start, text in TERRAIN_CREDITS.items() if name.startswith(start)), OTHER_CREDIT)
               for name in surveys}
    return fine.reshape(GRID, 2, GRID, 2).mean((1, 3)).astype(np.float32), credits


SOURCES = {"terrain": (terrain, 3, "Terrain Tiles by Mapzen, hosted by AWS Open Data")}


def read_records(source):
    """RECORDS from the text of data.py, which must spell it out. Nothing runs."""
    for node in ast.parse(source).body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "RECORDS" for t in node.targets):
            try:
                records = ast.literal_eval(node.value)
            except ValueError:
                raise Unavailable("RECORDS must be written out as plain values, with no calls or variables") from None
            break
    else:
        return {}
    if not isinstance(records, dict) or len(records) > MAX_RECORDS:
        raise Unavailable(f"RECORDS must be a dictionary with at most {MAX_RECORDS} entries")
    for name, entry in records.items():
        if not (isinstance(name, str) and isinstance(entry, tuple) and entry and entry[0] in SOURCES
                and len(entry) == 1 + SOURCES[entry[0]][1]
                and all(type(value) in (int, float) and math.isfinite(value) for value in entry[1:])):
            raise Unavailable(f'RECORDS entry {name!r} must look like ("terrain", latitude, longitude, side in km)')
    return records


def split(records):
    """Names to train on, and every fifth one to score with. Overlapping places stay on the same side."""
    def overlap(a, b):
        (_, lat1, lon1, size1), (_, lat2, lon2, size2) = a, b
        reach = (size1 + size2) / 2 / 111.2
        east = abs((lon1 - lon2 + 180) % 360 - 180) * math.cos(math.radians((lat1 + lat2) / 2))
        return abs(lat1 - lat2) < reach and east < reach

    groups = []
    for name, entry in records.items():
        joined = [group for group in groups if any(overlap(entry, records[other]) for other in group)]
        groups = [group for group in groups if group not in joined] + [[name, *sum(joined, [])]]
    groups.sort(key=len)  # Small groups first, so that one region cannot fill the score.
    held, wanted = [], len(records) // 5
    for group in [group for first in (4, 0, 1, 2, 3) for group in groups[first::5]]:
        if len(held) + len(group) <= wanted:
            held += group
    return [name for name in records if name not in held], held


def load(records):
    """Returns {name: array} in the order of RECORDS, and a line of credits."""
    def fetch(item):
        name, (source, *numbers) = item
        try:
            return SOURCES[source][0](*numbers)
        except Unavailable as error:
            raise Unavailable(f"RECORDS entry {name!r}: {error}") from None

    with ThreadPoolExecutor(8) as pool:
        loaded = list(pool.map(fetch, records.items()))
    credits = sorted(set().union(*(credit for _, credit in loaded))) if loaded else []
    makers = sorted({SOURCES[source][2] for source, *_ in records.values()})
    return dict(zip(records, (array for array, _ in loaded))), "; ".join(makers + credits)
