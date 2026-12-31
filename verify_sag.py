# -*- coding: utf-8 -*-
"""Independent verifier of the BikeLab SAG Calculator 2.0.0.

Written from the rules described in README.md, not from the JavaScript, and using
the standard library only. It reads the manufacturer tables from sag-data.js and must
give the same results as golden_vectors.json.

Run:  python verify_sag.py
"""
import json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
half_up = lambda x: math.floor(x + 0.5)
G = json.load(open(os.path.join(HERE, "golden_vectors.json"), encoding="utf-8"))
raw = open(os.path.join(HERE, "sag-data.js"), encoding="utf-8").read()
raw = raw[raw.index("window.SAG_DATA=") + 16:].strip().rstrip(";")
TABLES = {t["id"]: t for t in json.loads(raw)["tablas"]}


def starting_pressure(table_id, kg, ebike):
    """Manufacturer table, linear between its points and flat at both ends. None: no number is given."""
    if not table_id:                                   # shocks without a table: psi = pounds
        psi = half_up(kg * 2.2046226)
        return psi if 40 <= psi <= 275 else None
    t = TABLES[table_id]
    if kg < t["filas"][0][0] or kg > t["filas"][-1][1]:
        return None
    pts = t["anclas"]
    if kg <= pts[0][0]:
        psi = pts[0][1]
    elif kg >= pts[-1][0]:
        psi = pts[-1][1]
    else:
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if x0 <= kg <= x1:
                psi = y0 + (y1 - y0) * (kg - x0) / (x1 - x0)
                break
    if ebike and t.get("ebike"):
        psi += t["ebike"]
    psi = half_up(psi)
    return min(psi, t["limite"]) if t.get("limite") else psi


KIND = [dict(k=0.60, top=120, low=20, most=300, target=(15, 20)),    # fork
        dict(k=0.50, top=275, low=40, most=350, target=(25, 30))]    # rear shock


def correct(kind, travel, history):
    """(ok, done, repeat, psi) after the last measurement. history: [(psi, sag %), ...], oldest first."""
    c = KIND[kind]; h = history[-4:]; (p, s) = h[-1]
    lo, hi = c["target"]; mid = math.sqrt(lo * hi); tol = max(1.5, 100 / travel)
    lo, hi = min(lo, mid - tol), max(hi, mid + tol)
    if p > c["most"] or p < c["low"] / 2:
        return 0, 0, 0, 0                              # outside what exists: wrong unit or typing error
    if lo <= s <= hi:
        return 1, 1, 0, p
    k = c["k"]
    if len(h) > 1:
        q, z = h[-2]
        signs = [math.copysign(1, b[0] - a[0]) for a, b in zip(h, h[1:]) if b[0] != a[0]]
        turns = sum(a != b for a, b in zip(signs, signs[1:]))
        near = lambda x: lo - 3 < x < hi + 3
        if turns >= 2 and near(s) and near(z) and (s - mid) * (z - mid) < 0 and (p - q) * (s - z) < 0:
            m = half_up(math.sqrt(p * q))              # up and down around the target: ruler error, keep the middle
            if c["low"] <= m <= c["top"] and abs(m - p) <= 0.2 * p and (m - p) * (q - p) >= 0:
                return 1, 1, 0, m
        if abs(p - q) >= 1:
            if (p - q) * (s - z) >= 0:
                return 0, 0, 1, 0                      # more air and not less sag: measure again
            seen = min(3.0, max(0.25, -math.log(p / q) / math.log(s / z)))
            w = (s - z) ** 2 / ((s - z) ** 2 + 16)     # weight of what was learned, noise of 4 points
            k = math.exp(w * math.log(seen) + (1 - w) * math.log(k))
    new = half_up(p * min(1.2, max(0.8, (s / mid) ** k)))
    if s > mid and new <= p:
        new = math.floor(p) + 1
    elif s < mid and new >= p:
        new = math.ceil(p) - 1
    if new > p and new > c["top"]:
        if p >= c["top"]:
            return 0, 0, 0, 0
        new = c["top"]
    if new < p and new < c["low"]:
        if p <= c["low"]:
            return 0, 0, 0, 0
        new = c["low"]
    return 1, 0, 0, new


checks = []
bad = [v for v in G["initial"] if (starting_pressure(v[0], v[1], v[2]) if v[3] else starting_pressure(v[0], v[1], v[2]) or 0) != v[4]]
checks.append((not bad, "starting pressure: %d of %d vectors" % (len(G["initial"]) - len(bad), len(G["initial"]))))
bad = [v for v in G["correct"] if correct(v[0], v[1], v[2]) != tuple(v[3:7])]
checks.append((not bad, "correction: %d of %d vectors" % (len(G["correct"]) - len(bad), len(G["correct"]))))
forks = sum(t["tipo"] == "horquilla" for t in TABLES.values())
checks.append(((forks, len(TABLES)) == (286, 315), "%d tables: %d forks, %d rear shocks" % (len(TABLES), forks, len(TABLES) - forks)))
checks.append((all(t["fuente"].startswith("http") for t in TABLES.values()), "every table links to its source"))
checks.append((all(a[0] < b[0] for t in TABLES.values() for a, b in zip(t["anclas"], t["anclas"][1:])), "weights increase inside every table"))
checks.append((half_up(180 * math.sqrt(35 / 30)) == 194, "worked example: 180 psi, 35 % measured, 30 % target = 194 psi"))
for good, text in checks:
    print(("OK   " if good else "FAIL ") + text)
print("%d/%d checks passed" % (sum(c[0] for c in checks), len(checks)))
sys.exit(0 if all(c[0] for c in checks) else 1)
