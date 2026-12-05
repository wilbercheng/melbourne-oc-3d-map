#!/usr/bin/env python3
"""Resolve each suburb to a centre point and write buildings.json.

Looks up OpenStreetMap Nominatim once per distinct suburb, caches the
centres, then places each building at that point with a small
deterministic offset so two sites in the same suburb do not overlap.

Usage:
  python3 tools/geocode.py input.csv data/buildings.json

Input CSV columns: name, suburb, type, storeys
  type     townhouse or apartment
  storeys  positive integer

Each output record also has a unique id, plus lat and lng.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

NOMINATIM = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "Melbourne-OC-Map/1.0 (wilber.cheng@me.com)"
REQUEST_GAP_SEC = 1.1
OFFSET_METRES = 110
CACHE_NAME = "suburb-centroids.json"
VALID_TYPES = {"townhouse", "apartment"}


def load_cache(path: Path) -> dict:
    if not path.is_file():
        return {}
    with path.open(encoding="utf-8") as handle:
        data = json.load(handle)
    return data if isinstance(data, dict) else {}


def save_cache(path: Path, cache: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        json.dump(cache, handle, indent=2, sort_keys=True)
        handle.write("\n")


def lookup_suburb(suburb: str) -> tuple[float, float]:
    query = f"{suburb}, Victoria, Australia"
    params = urllib.parse.urlencode(
        {
            "q": query,
            "format": "json",
            "limit": "1",
            "addressdetails": "0",
        }
    )
    request = urllib.request.Request(
        f"{NOMINATIM}?{params}",
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = json.loads(response.read().decode("utf-8"))
    if not payload:
        raise RuntimeError(f"No Nominatim result for {suburb!r}")
    return float(payload[0]["lat"]), float(payload[0]["lon"])


def slug(name: str, suburb: str) -> str:
    text = re.sub(r"[^a-z0-9]+", "-", f"{name}-{suburb}".lower()).strip("-")
    return text or "building"


def assign_ids(rows: list[dict]) -> None:
    seen: dict[str, int] = {}
    for row in rows:
        base = slug(row["name"], row["suburb"])
        count = seen.get(base, 0) + 1
        seen[base] = count
        row["id"] = base if count == 1 else f"{base}-{count}"


def metres_to_delta(lat: float, east: float, north: float) -> tuple[float, float]:
    d_lat = north / 111_320
    cos_lat = math.cos(math.radians(lat))
    d_lng = east / (111_320 * max(0.3, abs(cos_lat)))
    return d_lat, d_lng


def hash_angle(key: str) -> float:
    digest = hashlib.sha256(key.encode("utf-8")).digest()
    return (int.from_bytes(digest[:2], "big") / 65535.0) * 2 * math.pi


def place_group(items: list[dict], lat: float) -> None:
    start = hash_angle(items[0]["suburb"].casefold())
    count = len(items)
    radius = OFFSET_METRES if count > 1 else OFFSET_METRES * 0.7
    for index, row in enumerate(items):
        if count == 1:
            angle = start
        else:
            angle = start + (2 * math.pi * index / count)
        east = math.cos(angle) * radius
        north = math.sin(angle) * radius
        # Tiny extra offset from the id so two identical names still differ.
        jitter = hash_angle(row["id"]) 
        east += math.cos(jitter) * 8
        north += math.sin(jitter) * 8
        d_lat, d_lng = metres_to_delta(lat, east, north)
        row["d_lat"] = d_lat
        row["d_lng"] = d_lng


def read_rows(csv_path: Path) -> list[dict]:
    with csv_path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise RuntimeError("CSV has no header row")
        fields = {name.strip() for name in reader.fieldnames}
        if not {"name", "suburb"}.issubset(fields):
            raise RuntimeError("CSV must have columns: name, suburb")
        has_type = "type" in fields and "storeys" in fields
        rows = []
        for index, raw in enumerate(reader, start=2):
            name = (raw.get("name") or "").strip()
            suburb = (raw.get("suburb") or "").strip()
            if not name or not suburb:
                raise RuntimeError(f"Row {index}: name and suburb are required")
            record = {"name": name, "suburb": suburb}
            if has_type:
                kind = (raw.get("type") or "").strip().lower()
                storeys_text = (raw.get("storeys") or "").strip()
                if kind not in VALID_TYPES:
                    raise RuntimeError(
                        f"Row {index}: type must be townhouse or apartment"
                    )
                try:
                    storeys = int(storeys_text)
                except ValueError as exc:
                    raise RuntimeError(
                        f"Row {index}: storeys must be an integer"
                    ) from exc
                if storeys < 1:
                    raise RuntimeError(f"Row {index}: storeys must be at least 1")
                record["type"] = kind
                record["storeys"] = storeys
            rows.append(record)
    if not rows:
        raise RuntimeError("CSV has no building rows")
    return rows


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Write buildings.json from a building CSV."
    )
    parser.add_argument("csv_path", type=Path)
    parser.add_argument("json_path", type=Path)
    parser.add_argument(
        "--cache",
        type=Path,
        default=None,
        help="Suburb-centre cache (default: alongside the output file)",
    )
    args = parser.parse_args()

    rows = read_rows(args.csv_path)
    assign_ids(rows)
    cache_path = args.cache or (args.json_path.parent / CACHE_NAME)
    cache = load_cache(cache_path)

    suburbs = []
    seen = set()
    for row in rows:
        key = row["suburb"].casefold()
        if key not in seen:
            suburbs.append(row["suburb"])
            seen.add(key)

    for suburb in suburbs:
        key = suburb.casefold()
        if key in cache and "lat" in cache[key] and "lng" in cache[key]:
            continue
        lat, lng = lookup_suburb(suburb)
        cache[key] = {"suburb": suburb, "lat": lat, "lng": lng}
        time.sleep(REQUEST_GAP_SEC)

    groups = defaultdict(list)
    for row in rows:
        groups[row["suburb"].casefold()].append(row)
    for key, items in groups.items():
        place_group(items, cache[key]["lat"])

    buildings = []
    for row in rows:
        centre = cache[row["suburb"].casefold()]
        record = {
            "id": row["id"],
            "name": row["name"],
            "suburb": row["suburb"],
            "lat": round(centre["lat"] + row["d_lat"], 6),
            "lng": round(centre["lng"] + row["d_lng"], 6),
        }
        if "type" in row:
            record["type"] = row["type"]
            record["storeys"] = row["storeys"]
        buildings.append(record)

    used_cache = {
        row["suburb"].casefold(): {
            "suburb": cache[row["suburb"].casefold()]["suburb"],
            "lat": cache[row["suburb"].casefold()]["lat"],
            "lng": cache[row["suburb"].casefold()]["lng"],
        }
        for row in rows
    }
    save_cache(cache_path, used_cache)

    args.json_path.parent.mkdir(parents=True, exist_ok=True)
    with args.json_path.open("w", encoding="utf-8") as handle:
        json.dump(buildings, handle, indent=2)
        handle.write("\n")

    print(
        f"Wrote {len(buildings)} buildings to {args.json_path} "
        f"({len(suburbs)} suburbs, cache {cache_path})",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
