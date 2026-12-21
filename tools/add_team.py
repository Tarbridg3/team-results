#!/usr/bin/env python3
"""Add (or update) a team on the site from a simple CSV schedule.

Usage (run from the site's top folder):
    python3 tools/add_team.py templates/team-template.csv \
        --name "Nashville Predators" --short NSH --sport Hockey --league NHL \
        --season 2026-27 --dark "#041E42" --accent "#FFB81C" \
        --logo "logos/nhl-logos/nashville-predators.webp" --score-label Goals --draws no

CSV columns (header row required; only date, site and opponent are needed for an
unplayed game):
    game, date (YYYY-MM-DD or TBD), site (Home/Away/Neutral), opponent,
    result (W/L/D or blank), team_score, opp_score, decision (OT or SO, optional),
    stage (blank = Regular season, or Postseason), venue, note, logo

If the logo column is blank the script looks in logos/ for a file whose name
matches the opponent (e.g. "Dallas Stars" -> logos/nhl-logos/dallas-stars-....webp).
"""
import argparse, csv, json, os, re, sys

def slug(s): return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")

def find_logo(name, root="logos"):
    if not name or name.upper() == "TBD": return None
    want = slug(name)
    best = None
    for folder, _, files in os.walk(root):
        for f in files:
            base = slug(os.path.splitext(f)[0])
            base = re.sub(r"-\d{4}(-(pres|present|\d{4}))?(-\d)?$", "", base)   # strip year suffixes
            if base == want: return os.path.join(folder, f).replace(os.sep, "/")
            if want.startswith(base) or base.startswith(want):
                best = best or os.path.join(folder, f).replace(os.sep, "/")
    return best

def num(v):
    v = (v or "").strip()
    try: return int(v) if re.fullmatch(r"-?\d+", v) else float(v) if v else None
    except ValueError: return None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--name", required=True); ap.add_argument("--short", default="")
    ap.add_argument("--sport", required=True); ap.add_argument("--league", default="")
    ap.add_argument("--season", required=True)
    ap.add_argument("--dark", default="#1F2937"); ap.add_argument("--accent", default="#F59E0B")
    ap.add_argument("--logo", default=None)
    ap.add_argument("--score-label", default="Points", help="Goals, Runs, Points ...")
    ap.add_argument("--draws", default="no", help="yes if the sport has draws/ties (adds 3/1 points)")
    ap.add_argument("--nfl", action="store_true", help="NFL-style W-L-T record: ties allowed, count as half a win, no points")
    ap.add_argument("--hockey", action="store_true", help="NHL-style W-L-OTL record: 2 pts per win, 1 per overtime/shootout loss")
    ap.add_argument("--note", action="append", default=[], help="a line for 'About this season' (repeatable)")
    a = ap.parse_args()
    draws = a.draws.lower().startswith("y") or a.nfl

    games = []
    with open(a.csv, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
            if not row.get("opponent") and not row.get("date"): continue
            date = row.get("date", "")
            iso = date if re.fullmatch(r"\d{4}-\d{2}-\d{2}", date) else None
            res = row.get("result", "").upper()[:1] or None
            games.append(dict(
                game=num(row.get("game")) if num(row.get("game")) is not None else (row.get("game") or None),
                date=iso, dateLabel=None if iso else (date or "TBD"),
                site=row.get("site") or None, opponent=row.get("opponent") or "TBD",
                result=res if res in ("W", "L", "D") else None,
                teamScore=num(row.get("team_score")), oppScore=num(row.get("opp_score")),
                stage=row.get("stage") or "Regular season",
                decision=(row.get("decision") or "").upper() or None,
                venue=row.get("venue") or None, note=row.get("note") or None,
                logo=row.get("logo") or find_logo(row.get("opponent"))))
    dated = sorted([g for g in games if g["date"]], key=lambda g: g["date"])
    games = dated + [g for g in games if not g["date"]]

    tid = slug(f"{a.name}-{a.season}")
    doc = dict(id=tid, name=a.name, shortName=a.short, sport=a.sport, league=a.league, season=a.season,
               allowDraws=draws, pointsForWin=3 if (draws and not a.nfl) else (2 if a.hockey else None),
               pointsForDraw=1 if (draws and not a.nfl) else None,
               recordFormat="W-L-T" if a.nfl else "W-L-OTL" if a.hockey else ("W-D-L" if draws else "W-L"),
               pointsForOTL=1 if a.hockey else None,
               scoreLabel=a.score_label, colors=dict(dark=a.dark, accent=a.accent),
               logo=a.logo or find_logo(a.name), notes=a.note, games=games)
    os.makedirs("data/teams", exist_ok=True)
    with open(f"data/teams/{tid}.json", "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=1, ensure_ascii=False)

    idx_path = "data/teams.json"
    idx = json.load(open(idx_path, encoding="utf-8")) if os.path.exists(idx_path) else {"teams": []}
    idx["teams"] = [t for t in idx["teams"] if t["id"] != tid] + [dict(
        id=tid, file=f"data/teams/{tid}.json", name=a.name, season=a.season, sport=a.sport, league=a.league)]
    with open(idx_path, "w", encoding="utf-8") as f:
        json.dump(idx, f, indent=1, ensure_ascii=False)

    missing = sorted({g["opponent"] for g in games if not g["logo"] and g["opponent"] != "TBD"})
    print(f"Wrote data/teams/{tid}.json ({len(games)} games).")
    if missing: print("No logo found for:", ", ".join(missing), "- they will show initials.")

if __name__ == "__main__":
    sys.exit(main())
