"""Prefer original 3DEP lidar tiles over resampled image-service output."""

import json

from cache import download


def tiles():
    catalog = download(
        "3dep.json",
        "https://tnmaccess.nationalmap.gov/api/v1/products",
        {"datasets": "Digital Elevation Model (DEM) 1 meter", "bbox": "-73.8,40.69,-73.74,40.74"},
    )
    items = json.loads(catalog.read_bytes())["items"]
    tiles = []
    for campaign, key in [
        (c, k) for c in ("NY CMPG 2013", "NY_LongIsland_A24") for k in ("x60y451", "x60y452")
    ]:
        tile = next(i for i in items if key in i["title"] and campaign in i["title"])
        path = download(("cmpg-" if "CMPG" in campaign else "") + key + ".tif", tile["downloadURL"])
        if path.stat().st_size < 0.99 * tile["sizeInBytes"]:
            raise RuntimeError(f"Incomplete DEM: {key}")
        tiles.append(path)
    return tiles


if __name__ == "__main__":
    import rasterio

    for tile in tiles():
        with rasterio.open(tile) as src:
            print(tile.name, src.crs, src.bounds, src.res)
