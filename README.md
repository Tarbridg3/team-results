# Team Results Tracker

A static website that shows each team's season: record, points (for sports with draws), home/away splits, streaks, a game-by-game chart, monthly records and the full schedule with logos. It has no build step and no server code, so it runs on GitHub Pages as is.

## Put it on GitHub Pages

1. Create a new repository on GitHub (for example `team-results`).
2. Upload everything in this folder to the root of the repository (`index.html` must be at the top level).
3. In the repository go to **Settings → Pages**, set **Source** to *Deploy from a branch*, pick `main` and `/ (root)`, and save.
4. After a minute the site is live at `https://<your-username>.github.io/team-results/`.

Each team has its own link: `…/team-results/#nashville-sc-2026`.

> Opening `index.html` by double-clicking it won't load the data (browsers block that). To preview locally, run `python3 -m http.server` in this folder and open http://localhost:8000.

## What's in here

| Path | What it is |
|---|---|
| `index.html`, `assets/` | The page, its styles and its script |
| `data/teams.json` | The list of teams shown in the team picker |
| `data/teams/<id>.json` | One file per team-season: details, colors, notes and every game |
| `logos/` | Logos from the Tarbridg3/Logos repo (MLS, USL, MLB, NFL, NHL, Premier League) plus the college logos that were in the workbook |
| `tools/add_team.py` | Turns a CSV schedule into a team file and adds it to the picker |
| `templates/team-template.csv` | A blank-ish schedule to copy |

All records, points, streaks and monthly tables are calculated in the browser from the games list, so updating a result is just changing `result`, `teamScore` and `oppScore` in that team's JSON file.

## Add a team (any sport)

1. Copy `templates/team-template.csv` and fill in one row per game. Leave `result` and the scores blank for games not played yet. Use `TBD` for unknown dates.
2. Run from this folder:

```
python3 tools/add_team.py my-team.csv --name "Nashville Predators" --short NSH \
  --sport Hockey --league NHL --season 2026-27 \
  --dark "#041E42" --accent "#FFB81C" --score-label Goals --draws no
```

The script finds logos in `logos/` by team name; anything it can't match shows the team's initials. Use `--draws yes` for sports with draws (adds the 3-point/1-point table).

3. Commit the new and changed files; GitHub Pages updates automatically.

## Game fields

```jsonc
{
  "game": 1,
  "date": "2026-02-21",          // or null with "dateLabel": "TBD"
  "site": "Home",                 // Home, Away, Neutral or TBD
  "opponent": "New England Revolution",
  "result": "W",                  // W, L, D or null if not played
  "teamScore": 4, "oppScore": 1,
  "stage": "Regular season",      // or "Postseason" (kept out of the season record)
  "venue": null, "note": null,
  "logo": "logos/mls-logos/new-england-revolution-2022-pres.webp"
}
```

Logos are trademarks of their respective clubs and schools.
