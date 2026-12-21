#!/usr/bin/env python3
"""Replace a team's standings table with fresh numbers, keeping logos, zones and notes.

Usage (from the site's top folder):
    python3 tools/set_standings.py <team-id> --as-of YYYY-MM-DD --rows rows.csv [--source "..."] [--footnote "..."]

rows.csv has a header row and one line per team, in any order:
    team,gp,w,d,l,otl,gf,ga,adj,pts
- d is for soccer draws and NFL ties (a column named t also works), otl for hockey (overtime/shootout losses); leave the other blank or 0.
- adj is a points deduction or bonus (e.g. -4); blank means 0.
- pts is optional; if given, it is checked against the record (3W+D or 2W+OTL, plus adj).
Team names must match the names already in the table (see the team's JSON file).

Safety checks, any of which stops the update with nothing written:
- every team in the current table must appear exactly once, and no others;
- the numbers must add up (W+D+L+OTL = GP, and pts if given);
- the site's own team row must match the site's results for games up to --as-of.
  If it doesn't, a result is missing or wrong in the team's games list: fix that first.
"""
import argparse, csv, json, sys

def as_int(v):
    v = (v or "").strip()
    return int(v) if v else 0

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("team_id"); ap.add_argument("--as-of", required=True); ap.add_argument("--rows", required=True)
    ap.add_argument("--source"); ap.add_argument("--footnote")
    a = ap.parse_args()
    path = f"data/teams/{a.team_id}.json"
    doc = json.load(open(path, encoding="utf-8"))
    st = doc.get("standings")
    if not st: sys.exit(f"{path} has no standings block")
    hockey = doc.get("recordFormat") == "W-L-OTL"
    nfl = doc.get("recordFormat") == "W-L-T"     # ties go in the d column (a "t" column also works)
    old = {r["team"]: r for r in st["rows"]}

    new, errors = [], []
    for row in csv.DictReader(open(a.rows, encoding="utf-8-sig")):
        row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        name = row.get("team", "")
        if name not in old: errors.append(f"unknown team {name!r} (names must match the current table)"); continue
        r = dict(team=name, logo=old[name].get("logo"), gp=as_int(row.get("gp")), w=as_int(row.get("w")), l=as_int(row.get("l")),
                 gf=as_int(row.get("gf")), ga=as_int(row.get("ga")))
        if hockey: r["otl"] = as_int(row.get("otl"))
        else: r["d"] = as_int(row.get("d") or row.get("t"))
        if as_int(row.get("adj")): r["adj"] = as_int(row.get("adj"))
        if r["w"] + r.get("d", 0) + r["l"] + r.get("otl", 0) != r["gp"]:
            errors.append(f"{name}: W+D+L+OTL doesn't equal GP")
        pts = (2 * r["w"] + r.get("otl", 0) if hockey else 3 * r["w"] + r.get("d", 0)) + r.get("adj", 0)
        if row.get("pts") and not nfl and as_int(row.get("pts")) != pts:
            errors.append(f"{name}: points {row['pts']} don't match the record ({pts}); check for a deduction (adj)")
        new.append(r)
    names = [r["team"] for r in new]
    for n in old:
        if names.count(n) != 1: errors.append(f"{n!r} appears {names.count(n)} times (should be once)")

    # the site's own row must agree with its games
    me = next((r for r in new if r["team"] == doc["name"]), None)
    if me:
        games = [g for g in doc["games"] if g.get("result") in ("W", "L", "D") and g.get("stage") != "Postseason"
                 and g.get("date") and g["date"] <= a.as_of]
        mine = dict(gp=len(games), w=sum(g["result"] == "W" for g in games),
                    gf=sum(g.get("teamScore") or 0 for g in games), ga=sum(g.get("oppScore") or 0 for g in games))
        if hockey:
            mine["otl"] = sum(g["result"] == "L" and bool(g.get("decision")) for g in games)
            mine["l"] = sum(g["result"] == "L" and not g.get("decision") for g in games)
        else:
            mine["d"] = sum(g["result"] == "D" for g in games); mine["l"] = sum(g["result"] == "L" for g in games)
        diff = {k: (me[k], v) for k, v in mine.items() if me.get(k) != v}
        if diff:
            errors.append(f"{doc['name']} row doesn't match the site's results up to {a.as_of} "
                          f"(table vs site: {diff}). Add or fix the missing result(s) in the games list first.")
    if errors:
        print("Not updated:"); [print(" -", e) for e in errors]; sys.exit(1)

    st["rows"] = new; st["asOf"] = a.as_of
    if a.source: st["source"] = a.source
    if a.footnote is not None: st["footnote"] = a.footnote or None
    json.dump(doc, open(path, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"Updated {doc['standings'].get('title', 'standings')} for {doc['name']} as of {a.as_of} ({len(new)} teams).")

if __name__ == "__main__":
    main()
