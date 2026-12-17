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
| `data/site.json` | The GitHub repository that score changes are saved to |
| `data/abbreviations.json` | Short team codes shown over the score boxes (add new teams here) |
| `tools/add_team.py` | Turns a CSV schedule into a team file and adds it to the picker |
| `templates/team-template.csv` | A blank-ish schedule to copy |

All records, points, streaks and monthly tables are calculated in the browser from the games list, so updating a result is just changing `result`, `teamScore` and `oppScore` in that team's JSON file — or use edit mode below.

## Enter or change scores on the site

1. Open a team and click a score in any game's line (empty boxes for games not played yet). Type the number; Enter jumps to the next box. Hockey games also have a small box after the score for OT or SO.
2. The win or loss comes from the score, and the record, points and chart update straight away. Changed games are tagged *Unsaved* and kept in that browser, and a bar appears at the bottom of the page. Deleting both numbers clears a game's score.
3. Click **Save to GitHub** in that bar to make the changes public. The first time, paste a GitHub fine-grained token (the dialog explains how to make one: pick only this repository, with *Contents: Read and write*). The site writes the scores into the team's file in the repository, and GitHub Pages shows them to everyone about a minute later.

**Download file** gives you the updated team file instead, if you'd rather upload it to GitHub yourself. **Discard** throws away changes you haven't saved. Visitors can't change the public site: without the token their changes stay in their own browser.

Which repository the site saves to is set in `data/site.json`.

## Add a team (any sport)

1. Copy `templates/team-template.csv` and fill in one row per game. Leave `result` and the scores blank for games not played yet. Use `TBD` for unknown dates.
2. Run from this folder:

```
python3 tools/add_team.py my-team.csv --name "Nashville Predators" --short NSH \
  --sport Hockey --league NHL --season 2026-27 \
  --dark "#041E42" --accent "#FFB81C" --score-label Goals --draws no
```

For NHL-style W-L-OTL records add `--hockey` and put `OT` or `SO` in the `decision` column for games that went past regulation.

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
  "decision": null,               // hockey: "OT" or "SO" when the game went past regulation
  "stage": "Regular season",      // or "Postseason" (kept out of the season record)
  "venue": null, "note": null,
  "logo": "logos/mls-logos/new-england-revolution-2022-pres.webp"
}
```

Score boxes show each team's code (from `data/abbreviations.json`) with an **H** on the home team. The home team's box is on the right, except in soccer, where it's on the left.

## Standings (optional)

A team file can carry a `standings` block, which replaces "About this season". The team's own row is calculated from its games; the other rows are as of `asOf`, plus any later games against this team:

```jsonc
"standings": { "title": "Pacific Division", "asOf": "2026-12-16",
  "rows": [ { "team": "Edmonton Oilers", "logo": "logos/...", "gp": 36, "w": 24, "l": 8, "otl": 4, "gf": 130, "ga": 100 } ] }
```

Logos are trademarks of their respective clubs and schools.
