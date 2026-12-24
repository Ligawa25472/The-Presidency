#!/usr/bin/env python3
"""Build prototype county data for The Presidency (local only, no push).

Sources (local roster CSVs in ~/workspace/political-game/):
  governors.csv, senators.csv (Elected only), woman-reps.csv,
  mps.csv (elected constituency MPs; 12 nominated MPs have no county),
  mcas.csv (elected) + mcas-nominated.csv
Centroids/region/weight/issues below are approximate, hand-entered game data.
`weight` is a population-ish 1-10 game weight, NOT a voter count.
GeoJSON: geoBoundaries gbOpen KEN ADM1 simplified, Public Domain,
  original source RCMRD GeoPortal / Africa GeoPortal (see metadata output).
  Further simplified here (Douglas-Peucker + 4dp rounding) for the web build.
"""
import csv, json, math, pathlib, urllib.request
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parents[2]          # political-game/
OUT = ROOT / "the-presidency" / "src" / "data"
GEO_URL = ("https://www.geoboundaries.org/data/snapshots/"
           "1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc"
           "/gbOpen/KEN/ADM1/geoBoundaries-KEN-ADM1_simplified.geojson")

ALIAS = {"Taita Taveta": "Taita-Taveta", "Taita/Taveta": "Taita-Taveta",
         "Nairobi City": "Nairobi", "Elgeyo Marakwet": "Elgeyo-Marakwet",
         "Tharaka Nithi": "Tharaka-Nithi", "Tharaka": "Tharaka-Nithi"}
norm = lambda n: ALIAS.get((n or "").strip(), (n or "").strip())

# code: (lon, lat, region, weight, issues)  -- centroid approximate
META = {
1:(39.67,-4.04,"Coast",7,["jobs","water","cost of living"]),
2:(39.45,-4.17,"Coast",5,["water","jobs","health"]),
3:(39.85,-3.51,"Coast",7,["water","jobs","education"]),
4:(40.06,-1.98,"Coast",3,["water","roads","health"]),
5:(40.90,-2.27,"Coast",2,["jobs","water","security"]),
6:(38.36,-3.40,"Coast",4,["water","agriculture","roads"]),
7:(40.65,-0.45,"North Eastern",6,["water","security","health"]),
8:(40.06,1.75,"North Eastern",5,["water","security","education"]),
9:(41.87,3.94,"North Eastern",6,["water","security","roads"]),
10:(37.99,2.33,"Eastern",4,["water","security","roads"]),
11:(37.58,0.35,"Eastern",3,["water","security","jobs"]),
12:(37.65,0.05,"Eastern",8,["agriculture","roads","jobs"]),
13:(37.87,-0.30,"Eastern",4,["agriculture","water","health"]),
14:(37.45,-0.54,"Eastern",5,["agriculture","jobs","education"]),
15:(38.01,-1.37,"Eastern",7,["water","agriculture","roads"]),
16:(37.27,-1.52,"Eastern",8,["jobs","water","cost of living"]),
17:(37.62,-1.80,"Eastern",7,["water","agriculture","health"]),
18:(36.52,-0.18,"Central",6,["agriculture","roads","education"]),
19:(36.95,-0.42,"Central",7,["jobs","agriculture","health"]),
20:(37.28,-0.66,"Central",6,["agriculture","water","jobs"]),
21:(37.15,-0.72,"Central",8,["jobs","agriculture","cost of living"]),
22:(36.83,-1.17,"Central",10,["jobs","cost of living","roads"]),
23:(35.58,3.12,"Rift Valley",6,["water","security","health"]),
24:(35.12,1.62,"Rift Valley",5,["water","roads","education"]),
25:(36.95,1.32,"Rift Valley",3,["water","security","health"]),
26:(34.99,1.02,"Rift Valley",7,["agriculture","jobs","roads"]),
27:(35.27,0.51,"Rift Valley",8,["jobs","agriculture","cost of living"]),
28:(35.51,0.80,"Rift Valley",5,["roads","agriculture","education"]),
29:(35.11,0.18,"Rift Valley",7,["agriculture","jobs","health"]),
30:(35.98,0.67,"Rift Valley",6,["water","roads","security"]),
31:(36.78,0.36,"Rift Valley",5,["water","security","jobs"]),
32:(36.07,-0.30,"Rift Valley",10,["jobs","cost of living","water"]),
33:(35.87,-1.08,"Rift Valley",7,["water","roads","education"]),
34:(36.78,-1.85,"Rift Valley",8,["water","jobs","roads"]),
35:(35.29,-0.37,"Rift Valley",7,["agriculture","jobs","education"]),
36:(35.34,-0.78,"Rift Valley",7,["agriculture","roads","health"]),
37:(34.75,0.28,"Western",10,["jobs","education","health"]),
38:(34.72,0.08,"Western",6,["jobs","water","education"]),
39:(34.56,0.57,"Western",9,["agriculture","jobs","roads"]),
40:(34.11,0.43,"Western",7,["jobs","health","water"]),
41:(34.29,0.06,"Nyanza",7,["jobs","health","education"]),
42:(34.77,-0.09,"Nyanza",8,["jobs","water","cost of living"]),
43:(34.46,-0.53,"Nyanza",8,["health","jobs","water"]),
44:(34.47,-1.06,"Nyanza",8,["agriculture","jobs","security"]),
45:(34.77,-0.68,"Nyanza",9,["jobs","education","cost of living"]),
46:(34.93,-0.56,"Nyanza",6,["agriculture","education","roads"]),
47:(36.82,-1.29,"Nairobi",10,["jobs","cost of living","health"]),
}

def rows(name):
    with open(ROOT / name, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))

def build_counties():
    gov = {int(r["county_code"]): r for r in rows("governors.csv")}
    sen = {int(r["county_code_or_status"]): r for r in rows("senators.csv")
           if r["type"].strip().lower() == "elected"}
    wr  = {int(r["county_code"]): r for r in rows("woman-reps.csv")}
    mp  = Counter(norm(r["county"]) for r in rows("mps.csv")
                  if r["seat_type"].strip().lower() == "elected")
    mca_e = Counter(norm(r["county"]) for r in rows("mcas.csv"))
    mca_n = Counter(norm(r["county"]) for r in rows("mcas-nominated.csv"))
    out = []
    for code in range(1, 48):
        g, s, w = gov[code], sen[code], wr[code]
        name = norm(g["county"]); lon, lat, region, weight, issues = META[code]
        assert norm(s["county_or_category"]) == name, (code, s)
        assert norm(w["county"]) == name, (code, w)
        out.append({
            "code": code, "name": name, "region": region,
            "centroid": {"lon": lon, "lat": lat, "approximate": True},
            "weight": weight, "weightNote": "population-ish game weight 1-10, not registered voters",
            "issues": issues,
            "governor": {"name": g["governor"], "party": g["party"],
                         "deputy": g["deputy_governor"]},
            "senator": {"name": s["senator"], "party": s["party"]},
            "womanRep": {"name": w["woman_representative"], "party": w["party"]},
            "mpCount": mp[name],
            "mcaCount": {"elected": mca_e[name], "nominated": mca_n[name],
                         "total": mca_e[name] + mca_n[name]},
        })
    assert len(out) == 47
    assert all(c["governor"]["name"] and c["senator"]["name"]
               and c["womanRep"]["name"] for c in out)
    return out

# --- GeoJSON simplification (Douglas-Peucker, tolerance in degrees) ---
def _dist(p, a, b):
    if a == b: return math.hypot(p[0]-a[0], p[1]-a[1])
    t = max(0, min(1, ((p[0]-a[0])*(b[0]-a[0]) + (p[1]-a[1])*(b[1]-a[1]))
                   / ((b[0]-a[0])**2 + (b[1]-a[1])**2)))
    return math.hypot(p[0]-(a[0]+t*(b[0]-a[0])), p[1]-(a[1]+t*(b[1]-a[1])))

def _dp(pts, tol):
    if len(pts) <= 2: return pts
    i = max(range(1, len(pts)-1), key=lambda i: _dist(pts[i], pts[0], pts[-1]))
    if _dist(pts[i], pts[0], pts[-1]) <= tol: return [pts[0], pts[-1]]
    return _dp(pts[:i+1], tol)[:-1] + _dp(pts[i:], tol)

def _ring(ring, tol=0.004):
    pts = [(round(x, 4), round(y, 4)) for x, y in ring]
    pts = [p for i, p in enumerate(pts) if i == 0 or p != pts[i-1]]
    if len(pts) > 4:
        keep = _dp(pts[:-1] if pts[0] == pts[-1] else pts, tol)
        pts = keep + [keep[0]]
    return [list(p) for p in pts] if len(pts) >= 4 else [list(p) for p in pts]

def build_geojson(counties):
    req = urllib.request.Request(GEO_URL, headers={"User-Agent": "ThePresidency-prototype/0.1"})
    with urllib.request.urlopen(req, timeout=60) as r:
        src = json.load(r)
    by_name = {c["name"].lower(): c for c in counties}
    feats, unmatched = [], []
    for f in src["features"]:
        raw = (f["properties"].get("shapeName") or "").strip()
        c = by_name.get(norm(raw).lower())
        if not c:
            unmatched.append(raw); continue
        geom = f["geometry"]
        if geom["type"] == "Polygon":
            coords = [_ring(r) for r in geom["coordinates"]]
        elif geom["type"] == "MultiPolygon":
            coords = [[_ring(r) for r in poly] for poly in geom["coordinates"]
                      if len(_ring(poly[0])) >= 4]
        else:
            continue
        feats.append({"type": "Feature",
                      "properties": {"code": c["code"], "name": c["name"],
                                     "region": c["region"]},
                      "geometry": {"type": geom["type"], "coordinates": coords}})
    feats.sort(key=lambda f: f["properties"]["code"])
    return {"type": "FeatureCollection",
            "metadata": {"source": "geoBoundaries gbOpen KEN ADM1 (simplified), "
                                   "original source RCMRD GeoPortal, Africa GeoPortal",
                         "licence": "Public Domain",
                         "sourceUrl": GEO_URL,
                         "attribution": "RCMRD via geoBoundaries, public domain",
                         "note": "Further simplified (Douglas-Peucker 0.004deg, 4dp) "
                                 "for prototype web use; not for surveying."},
            "features": feats}, unmatched

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    counties = build_counties()
    (OUT / "counties.json").write_text(json.dumps(
        {"metadata": {"count": 47,
                      "centroids": "approximate, hand-entered",
                      "weight": "population-ish game weight 1-10, not registered voters",
                      "mpCount": "elected constituency MPs only (290 total; 12 nominated MPs have no county)",
                      "sources": ["governors.csv", "senators.csv (elected only)",
                                  "woman-reps.csv", "mps.csv", "mcas.csv",
                                  "mcas-nominated.csv"]},
         "counties": counties}, indent=2, ensure_ascii=False) + "\n")
    geo, unmatched = build_geojson(counties)
    (OUT / "kenya-counties.geojson").write_text(
        json.dumps(geo, separators=(",", ":")) + "\n")
    print(f"counties={len(counties)} mpTotal={sum(c['mpCount'] for c in counties)} "
          f"mcaElected={sum(c['mcaCount']['elected'] for c in counties)} "
          f"mcaNominated={sum(c['mcaCount']['nominated'] for c in counties)} "
          f"mcaTotal={sum(c['mcaCount']['total'] for c in counties)}")
    print(f"geoFeatures={len(geo['features'])} unmatched={unmatched}")
    for p in ("counties.json", "kenya-counties.geojson"):
        print(p, (OUT / p).stat().st_size, "bytes")
