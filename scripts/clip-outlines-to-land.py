"""Keeps every map outline on land: clips the sourcing-region outlines and the wholesale place outlines to a land mask.

    python scripts/clip-outlines-to-land.py            # rewrites public/region-boundaries/*.geojson and places/*.geojson, updates data/places.json bboxes
    python scripts/clip-outlines-to-land.py --dry-run  # only reports how much sea each outline had

Why: OpenStreetMap province/prefecture/country outlines include territorial waters (Kyoto Prefecture reached out over the Sea of Japan),
so they were drawn over the ocean. The land mask is the union of Japan's prefecture polygons (dataofjapan/land, follows the coast closely)
and Natural Earth country polygons (datasets/geo-countries), both already used by build-regions.py. The mask is widened by ~300 m so the
coarser country coastline never bites into real shoreline. Needs: pip install shapely. Mask files are read from C:/temp/bnd (or downloaded
by build-regions.py into %TEMP%/matchadb-region-src).
"""
import glob, json, os, sys
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from shapely.strtree import STRtree
from shapely.validation import make_valid

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DRY = "--dry-run" in sys.argv
TOL = 0.003  # degrees, about 300 m


def find(name):
    for d in ("C:/temp/bnd", os.path.join(os.environ.get("TEMP", ""), "matchadb-region-src")):
        p = os.path.join(d, name)
        if os.path.exists(p):
            return p
    raise SystemExit(f"{name} not found: run scripts/build-regions.py boundaries once to download it")


def load_mask():
    polys = []
    for name in ("countries.geojson", "japan.geojson"):
        for f in json.load(open(find(name), encoding="utf-8"))["features"]:
            g = make_valid(shape(f["geometry"]))
            polys.extend(getattr(g, "geoms", [g]))
    return STRtree(polys), polys


def round_c(c, n=5):
    return [round(c[0], n), round(c[1], n)] if isinstance(c[0], (int, float)) else [round_c(x, n) for x in c]


def clip(g, tree, polys):
    near = [polys[i] for i in tree.query(g)]
    if not near:
        return g
    land = unary_union([p.buffer(TOL) for p in near])
    out = make_valid(g).intersection(land)
    return out if not out.is_empty else g


def polys_only(g):
    if g.geom_type in ("Polygon", "MultiPolygon"):
        return g
    parts = [x for x in getattr(g, "geoms", []) if x.geom_type in ("Polygon", "MultiPolygon")]
    return unary_union(parts) if parts else g


def main():
    tree, polys = load_mask()
    files = sorted(glob.glob(os.path.join(ROOT, "public", "region-boundaries", "*.geojson")) + glob.glob(os.path.join(ROOT, "public", "region-boundaries", "places", "*.geojson")))
    bbox = {}
    for p in files:
        d = json.load(open(p, encoding="utf-8"))
        feats = d["features"] if d.get("type") == "FeatureCollection" else [d]
        total_before = total_after = 0
        for f in feats:
            g = make_valid(shape(f["geometry"]))
            c = polys_only(clip(g, tree, polys))
            total_before += g.area
            total_after += c.area
            if not DRY:
                m = mapping(c)
                f["geometry"] = {"type": m["type"], "coordinates": round_c(m["coordinates"])}
                bbox[os.path.basename(p)[:-8]] = [round(v, 4) for v in c.bounds]
        share = 1 - total_after / total_before if total_before else 0
        if share > 0.002:
            print(f"{os.path.relpath(p, ROOT)}: {share * 100:.1f}% was sea")
        if not DRY:
            json.dump(d, open(p, "w", encoding="utf-8"), separators=(",", ":"))
    if not DRY:
        pp = os.path.join(ROOT, "data", "places.json")
        places = json.load(open(pp, encoding="utf-8"))
        for k, v in places.items():
            if k in bbox:
                v["bbox"] = bbox[k]
        json.dump(places, open(pp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("done" if not DRY else "dry run, nothing written")


if __name__ == "__main__":
    main()
