"""Small, attributed North American subset of the published JRC workbook."""

import json
from hashlib import sha256

from cache import download
from observations import RESULTS, save
from openpyxl import load_workbook

URL = (
    "https://publications.jrc.ec.europa.eu/repository/bitstream/JRC105688/"
    "copy_of_global_flood_depth-damage_functions__30102017.xlsx"
)
BOOK = "flood-damage.xlsx"
SHA256 = "5b944b59167e6cf5215885cccd99fae762c40a2e6c9f8d5b5d2afdad2cf5ddad"


def extract_damage():
    path = download(BOOK, URL)
    source = json.loads(path.with_suffix(".xlsx.source.json").read_bytes())
    if sha256(path.read_bytes()).hexdigest() != SHA256 or source["sha256"] != SHA256:
        raise ValueError(
            "Changed JRC database. Review curve regions, exposure unit and licence."
        )
    book = load_workbook(path, data_only=True, read_only=True)
    try:
        rows = list(book["Damage functions"].values)
        assert str(rows[2][3]).lower() == "north america"
        result = {"source": source, "unit": "EUR 2010 per m2 of footprint", "uses": {}}
        for first, kind in [(4, "Residential"), (13, "Commercial")]:
            assert kind in rows[first - 1][0]
            curve = rows[first - 1 : first + 8]
            depth = [r[1] for r in curve]
            fractions = [r[3] for r in curve]
            assert depth == [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6]
            assert (
                fractions == sorted(fractions)
                and fractions[0] >= 0
                and fractions[-1] == 1
            )
            sheet = book["MaxDamage-" + kind]
            (us,) = [
                (i, r) for i, r in enumerate(sheet.values, 1) if r[0] == "United States"
            ]
            i, row = us
            assert abs(row[1] + row[2] - row[3]) < 1e-6
            result["depthM"] = depth
            result["uses"][kind.lower()] = {
                "fractions": fractions,
                "structure": row[1],
                "contents": row[2],
                "maximum": row[3],
                "cells": f"Damage functions!D{first}:D{first + 8}, {sheet.title}!B{i}:D{i}",
            }
        save(RESULTS / "damage.json", result)
    finally:
        book.close()


if __name__ == "__main__":
    extract_damage()
