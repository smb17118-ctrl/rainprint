"""Read an explicit public field allowlist. Raw sources stay out of the build."""

import json

from cache import socrata
from domain import to_ll
from observations import RESULTS


def city(bounds):
    w, s, e, n = bounds
    corners = [to_ll(a, b) for a in [w - 120, e + 120] for b in [s - 120, n + 120]]
    left, bottom = (round(min(a), 6) for a in zip(*corners))
    right, top = (round(max(a), 6) for a in zip(*corners))
    box = f"within_box(the_geom,{top},{left},{bottom},{right})"
    overlap = f"intersects(the_geom, 'POLYGON (({left} {bottom}, {right} {bottom}, {right} {top}, {left} {top}, {left} {bottom}))')"
    lots = f"latitude BETWEEN {bottom} AND {top} AND longitude BETWEEN {left} AND {right}"
    spec = {
        "buildings": (
            "5zhs-2jue",
            "the_geom,bin,base_bbl,mappluto_bbl,height_roof,ground_elevation,feature_code,objectid",
            box,
            "objectid",
        ),
        "lots": (
            "64uk-42ks",
            "bbl,block,bldgclass,landuse,unitsres,numfloors,bsmtcode,bldgarea,lotarea,latitude,longitude,yearbuilt",
            lots,
            "bbl",
        ),
        "inlets": ("2w2g-fk3i", "the_geom,unitid", box, "unitid"),
        "gi": (
            "df32-vzax",
            "the_geom,asset_id,gi_id,status,asset_type,asset_area,constructed_date",
            box,
            "asset_id",
        ),
        "regulated": (
            "fm4z-qud6",
            "the_geom,asset_id,gi_id,status,asset_type,asset_area,constructe",
            box,
            "asset_id",
        ),
        "medians": (
            "drep-uzs7",
            "the_geom,asset_id,gi_id,status,asset_type,asset_area,constructe",
            box,
            "asset_id",
        ),
        "streets": (
            "inkn-q76z",
            "the_geom,physicalid,status,rw_type,full_street_name,streetwidth,from_level_code,to_level_code,segment_type",
            overlap,
            "physicalid",
        ),
        "pavement": ("i36f-5ih7", "the_geom,source_id,sub_code,status", overlap, "source_id"),
        "parks": ("ghu2-eden", "the_geom,gispropnum,retired", overlap, "gispropnum"),
        "rail": ("anc7-97cy", "the_geom,source_id,sub_code,status", overlap, "source_id"),
        "railbed": ("dwer-xbgx", "the_geom,source_id,sub_code,status", overlap, "source_id"),
    }
    data = {}
    for name, args in spec.items():
        data[name] = socrata(name, *args)
        print(name, len(data[name]), flush=True)
    return data


if __name__ == "__main__":
    city(json.loads((RESULTS / "domain.json").read_bytes())["bounds"])
