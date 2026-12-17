/* Team Results Tracker — reads data/teams.json and data/teams/<id>.json.
   All records, streaks and monthly splits are calculated here from the games list,
   so adding or updating a team only means editing JSON. */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app"), select = $("#teamSelect"), tip = $("#tip");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const parseDate = s => { if (!s) return null; const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const fmtDate = (s, opts = { weekday: "short", month: "short", day: "numeric" }) => { const d = parseDate(s); return d ? d.toLocaleDateString("en-US", opts) : null; };
  const isPlayed = g => ["W", "L", "D"].includes(g.result);
  const hasScore = g => typeof g.teamScore === "number" && typeof g.oppScore === "number";
  const pct = (w, n) => n ? (w / n).toFixed(3).replace(/^0/, "") : "—";
  const initials = s => String(s || "?").replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 3).map(w => w[0]).join("").toUpperCase() || "?";

  let index = [], team = null, filter = "all";

  /* ---------- stats ---------- */
  function record(games, draws) {
    const r = { W: 0, D: 0, L: 0 };
    games.forEach(g => { if (isPlayed(g)) r[g.result]++; });
    r.GP = r.W + r.D + r.L;
    r.text = draws ? `${r.W}-${r.D}-${r.L}` : `${r.W}-${r.L}`;
    return r;
  }
  function computeStats(t) {
    const reg = t.games.filter(g => g.stage !== "Postseason");
    const post = t.games.filter(g => g.stage === "Postseason");
    const d = t.allowDraws;
    const s = { overall: record(reg, d), post: record(post, d) };
    ["Home", "Away", "Neutral"].forEach(k => s[k] = record(reg.filter(g => g.site === k), d));
    if (d) s.points = s.overall.W * (t.pointsForWin ?? 3) + s.overall.D * (t.pointsForDraw ?? 1);
    const scored = reg.filter(g => isPlayed(g) && hasScore(g));
    s.pf = scored.reduce((a, g) => a + g.teamScore, 0);
    s.pa = scored.reduce((a, g) => a + g.oppScore, 0);
    s.scoredGames = scored.length;
    // streaks (a game with no result breaks the streak, like the workbook)
    let w = 0, l = 0, u = 0; s.maxW = s.maxL = s.maxU = 0;
    reg.forEach(g => {
      w = g.result === "W" ? w + 1 : 0; l = g.result === "L" ? l + 1 : 0;
      u = (g.result === "W" || g.result === "D") ? u + 1 : 0;
      s.maxW = Math.max(s.maxW, w); s.maxL = Math.max(s.maxL, l); s.maxU = Math.max(s.maxU, u);
    });
    const played = t.games.filter(isPlayed);
    if (played.length) {
      const last = played[played.length - 1].result; let n = 0;
      for (let i = played.length - 1; i >= 0 && played[i].result === last; i--) n++;
      s.current = last + n;
    }
    s.best = scored.filter(g => g.result === "W").sort((a, b) => (b.teamScore - b.oppScore) - (a.teamScore - a.oppScore))[0];
    s.most = scored.slice().sort((a, b) => b.teamScore - a.teamScore)[0];
    // months
    const months = new Map();
    reg.filter(g => isPlayed(g) && g.date).forEach(g => {
      const key = g.date.slice(0, 7);
      if (!months.has(key)) months.set(key, []);
      months.get(key).push(g);
    });
    s.months = [...months.entries()].sort().map(([k, gs]) => {
      const r = record(gs, d); const sc = gs.filter(hasScore);
      return { label: `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`, r,
        pts: d ? r.W * (t.pointsForWin ?? 3) + r.D * (t.pointsForDraw ?? 1) : null,
        pf: sc.reduce((a, g) => a + g.teamScore, 0), pa: sc.reduce((a, g) => a + g.oppScore, 0) };
    });
    s.remaining = reg.filter(g => !isPlayed(g)).length;
    return s;
  }

  /* ---------- pieces ---------- */
  const crest = t => t.logo
    ? `<img src="${esc(t.logo)}" alt="${esc(t.name)} logo">`
    : `<span style="font:800 30px var(--display);color:var(--dark)">${esc(t.shortName || initials(t.name))}</span>`;
  const oppLogo = g => g.logo
    ? `<img class="logo" src="${esc(g.logo)}" alt="">`
    : `<span class="badge" aria-hidden="true">${g.opponent && g.opponent !== "TBD" ? esc(initials(g.opponent)) : "?"}</span>`;
  const scoreText = g => hasScore(g) ? `${g.teamScore}–${g.oppScore}` : "";
  const oppName = g => g.opponent || (g.seriesGame ? `Series game ${g.seriesGame}` : "Opponent TBD");
  const dateText = g => g.date ? fmtDate(g.date) : (g.dateLabel || "TBD");
  const stat = (k, v, d = "") => `<div class="card stat"><div class="k">${k}</div><div class="v">${v}</div>${d ? `<div class="d">${d}</div>` : ""}</div>`;
  const gameLine = g => g ? `${scoreText(g)} ${g.opponent ? (g.site === "Away" ? "@ " : "vs. ") + esc(g.opponent) : ""} · ${esc(dateText(g))}` : "—";

  function chartSVG(t) {
    const games = t.games.filter(g => isPlayed(g) && hasScore(g));
    if (!games.length) return "";
    const W = 1000, H = 220, padL = 34, padR = 8, padT = 12, padB = 26;
    const max = Math.max(1, ...games.map(g => Math.abs(g.teamScore - g.oppScore)));
    const step = (W - padL - padR) / games.length, bw = Math.max(3, Math.min(26, step - 4));
    const mid = padT + (H - padT - padB) / 2, scale = (H - padT - padB) / 2 / max;
    const tickStep = max <= 5 ? 1 : max <= 12 ? 3 : max <= 30 ? 10 : 20;
    let grid = "";
    for (let v = -Math.floor(max / tickStep) * tickStep; v <= max; v += tickStep) {
      const y = mid - v * scale;
      grid += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-width="${v === 0 ? 1.5 : 1}"/>`
        + `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--ink2)">${v > 0 ? "+" + v : v}</text>`;
    }
    const color = { W: "var(--win)", L: "var(--loss)", D: "var(--draw)" };
    const bars = games.map((g, i) => {
      const m = g.teamScore - g.oppScore, x = padL + i * step + (step - bw) / 2;
      const h = Math.max(3, Math.abs(m) * scale), y = m >= 0 ? mid - h : mid;
      const r = Math.min(4, bw / 2);
      // rounded data-end, square at the baseline
      const path = m >= 0
        ? `M${x},${mid}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${mid}Z`
        : `M${x},${mid}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + bw - r}Q${x + bw},${y + h} ${x + bw},${y + h - r}V${mid}Z`;
      const label = `${g.result} ${scoreText(g)} ${oppName(g)} — ${dateText(g)}`;
      return `<g class="bar" tabindex="0" data-i="${i}" aria-label="${esc(label)}">
        <rect x="${padL + i * step}" y="${padT}" width="${step}" height="${H - padT - padB}" fill="transparent"/>
        <path d="${path}" fill="${color[g.result]}"/></g>`;
    }).join("");
    const every = Math.ceil(games.length / 12);
    const xl = games.map((g, i) => (i % every === 0) ? `<text x="${padL + i * step + step / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--ink2)">${i + 1}</text>` : "").join("");
    return { svg: `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Scoring margin for each game">${grid}${bars}${xl}</svg>`, games };
  }

  function gameRow(g, runRec) {
    const res = isPlayed(g) ? g.result : "U";
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const past = g.date && parseDate(g.date) < today;
    const right = isPlayed(g)
      ? `<span class="rec">${runRec ? esc(runRec) : ""}</span><span class="sc">${scoreText(g) || "—"}</span><span class="chip ${res}">${res}</span>`
      : `<span class="sc">${past ? "No result" : "Upcoming"}</span><span class="chip U">–</span>`;
    const site = g.site ? `<span class="ha">${g.site === "Home" ? "Home" : g.site === "Away" ? "Away" : esc(g.site)}</span>` : "";
    const meta = [g.note, g.venue, g.stage === "Postseason" && !g.note ? "Postseason" : null].filter(Boolean).map(esc).join(" · ");
    const pre = g.opponent ? (g.site === "Away" ? "@ " : g.site === "Home" ? "vs. " : "") : "";
    return `<div class="card game ${res}${isPlayed(g) ? "" : " upcoming"}">
      <div class="no">${g.game != null ? (typeof g.game === "number" ? "GM " + g.game : esc(g.game)) : ""}</div>
      <div class="dt"><b>${esc(dateText(g))}</b>${g.date ? parseDate(g.date).getFullYear() : ""}</div>
      <div class="lg">${oppLogo(g)}</div>
      <div class="opp"><div class="nm">${esc(pre + oppName(g))}</div><div class="meta">${site}${meta}</div></div>
      <div class="res">${right}</div></div>`;
  }

  function scheduleHTML(t) {
    const d = t.allowDraws; let r = { W: 0, D: 0, L: 0 };
    const rows = t.games.map(g => {
      let rec = "";
      if (g.stage !== "Postseason" && isPlayed(g)) { r[g.result]++; rec = d ? `${r.W}-${r.D}-${r.L}` : `${r.W}-${r.L}`; }
      return { g, rec };
    }).filter(({ g }) => filter === "all" ? true
      : filter === "results" ? isPlayed(g)
      : filter === "upcoming" ? !isPlayed(g)
      : g.site === filter);
    if (!rows.length) return `<p class="notes card">No games match this filter.</p>`;
    let html = "", lastSeries = null, lastStage = null;
    rows.forEach(({ g, rec }) => {
      if (g.series && g.series !== lastSeries) { html += `<div class="series-h">Series starting ${esc(fmtDate(g.series, { weekday: "short", month: "short", day: "numeric", year: "numeric" }))}</div>`; lastSeries = g.series; }
      if (g.stage === "Postseason" && lastStage !== "Postseason") html += `<div class="series-h">Postseason</div>`;
      lastStage = g.stage;
      html += gameRow(g, rec);
    });
    return html;
  }

  /* ---------- render ---------- */
  function render() {
    const t = team, s = computeStats(t), d = t.allowDraws;
    document.documentElement.style.setProperty("--dark", t.colors?.dark || "#1F2937");
    document.documentElement.style.setProperty("--accent", t.colors?.accent || "#F59E0B");
    document.title = `${t.name} ${t.season} — Results`;
    const form = t.games.filter(isPlayed).slice(-5);
    const label = t.scoreLabel || "Points";
    const chart = chartSVG(t);
    const splits = ["Home", "Away", "Neutral"].filter(k => s[k].GP || t.games.some(g => g.site === k));

    app.innerHTML = `
    <div class="hero"><div class="hero-in">
      <div class="crest">${crest(t)}</div>
      <div>
        <div class="kicker">${esc(t.league)} · ${esc(t.sport)} · ${esc(t.season)} season</div>
        <h1>${esc(t.name)}</h1>
        <div class="sub">${s.overall.GP} of ${s.overall.GP + s.remaining} regular-season games played${s.post.GP ? ` · Postseason ${s.post.text}` : ""}</div>
        ${form.length ? `<div class="form"><span class="lbl">Last ${form.length}</span>${form.map(g => `<span class="chip ${g.result}" title="${esc(scoreText(g) + " " + oppName(g))}">${g.result}</span>`).join("")}</div>` : ""}
      </div>
      <div class="big-record"><div class="lbl">Record${d ? " (W-D-L)" : ""}</div><div class="num">${s.overall.text}</div>
        ${d ? `<span class="pts">${s.points} pts</span>` : `<span class="pts">${pct(s.overall.W, s.overall.GP)} win %</span>`}</div>
    </div></div>

    <div class="stats">
      ${splits.map(k => stat(`${k} record`, s[k].text, `${s[k].GP} played`)).join("")}
      ${s.scoredGames ? stat(`${label} for / against`, `${s.pf} / ${s.pa}`, `Differential ${s.pf - s.pa > 0 ? "+" : ""}${s.pf - s.pa}`) : ""}
      ${stat("Current streak", s.current || "—", "Includes postseason")}
      ${stat("Longest win streak", s.maxW)}
      ${stat("Longest losing streak", s.maxL)}
      ${d ? stat("Longest unbeaten run", s.maxU, "Wins or draws") : ""}
      ${s.best ? stat("Biggest win", `+${s.best.teamScore - s.best.oppScore}`, gameLine(s.best)) : ""}
      ${s.most ? stat(`Most ${label.toLowerCase()} in a game`, s.most.teamScore, gameLine(s.most)) : ""}
      ${d ? stat("Points per game", s.overall.GP ? (s.points / s.overall.GP).toFixed(2) : "—") : ""}
    </div>

    ${chart ? `<section><h2>Game by game</h2><div class="card chart"><div class="chartscroll">
      <div class="legend"><span><i style="background:var(--win)"></i>Win</span><span><i style="background:var(--loss)"></i>Loss</span>${d ? `<span><i style="background:var(--draw)"></i>Draw</span>` : ""}<span>Bar height = ${label.toLowerCase()} margin</span></div>
      ${chart.svg}</div></div></section>` : ""}

    <section class="split">
      <div><h2>Record by month</h2><div class="card tablewrap">${s.months.length ? `<table>
        <thead><tr><th>Month</th><th class="n">W</th>${d ? `<th class="n">D</th>` : ""}<th class="n">L</th>${d ? `<th class="n">Pts</th>` : `<th class="n">Win %</th>`}<th class="n">${label} +/-</th></tr></thead>
        <tbody>${s.months.map(m => `<tr><td>${m.label}</td><td class="n">${m.r.W}</td>${d ? `<td class="n">${m.r.D}</td>` : ""}<td class="n">${m.r.L}</td><td class="n">${d ? m.pts : pct(m.r.W, m.r.GP)}</td><td class="n">${m.pf}–${m.pa}</td></tr>`).join("")}
        <tr><td><b>Season</b></td><td class="n"><b>${s.overall.W}</b></td>${d ? `<td class="n"><b>${s.overall.D}</b></td>` : ""}<td class="n"><b>${s.overall.L}</b></td><td class="n"><b>${d ? s.points : pct(s.overall.W, s.overall.GP)}</b></td><td class="n"><b>${s.pf}–${s.pa}</b></td></tr>
        </tbody></table>` : `<p class="notes">No results entered yet — this fills in as games are played.</p>`}</div></div>
      <div><h2>About this season</h2><div class="card notes">${(t.notes || []).map(n => `<p>${esc(n)}</p>`).join("") || "<p>No notes.</p>"}</div></div>
    </section>

    <section><h2>Schedule &amp; results</h2>
      <div class="toolbar"><div class="seg" role="group" aria-label="Filter games">
        ${[["all", "All"], ["results", "Results"], ["upcoming", "Upcoming"], ["Home", "Home"], ["Away", "Away"]].map(([k, l]) => `<button data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join("")}
      </div></div>
      <div class="games" id="games">${scheduleHTML(t)}</div>
    </section>`;

    app.querySelectorAll(".seg button").forEach(b => b.addEventListener("click", () => {
      filter = b.dataset.f;
      app.querySelectorAll(".seg button").forEach(x => x.setAttribute("aria-pressed", x === b));
      $("#games").innerHTML = scheduleHTML(t);
    }));
    if (chart) app.querySelectorAll(".bar").forEach(el => {
      const g = chart.games[+el.dataset.i];
      const show = (x, y) => {
        tip.innerHTML = `<b>${g.result === "W" ? "Win" : g.result === "L" ? "Loss" : "Draw"} ${scoreText(g)}</b>${esc((g.opponent ? (g.site === "Away" ? "@ " : "vs. ") : "") + oppName(g))}<br>${esc(dateText(g))}`;
        tip.hidden = false;
        const r = tip.getBoundingClientRect();
        tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + "px";
        tip.style.top = Math.max(8, y - r.height - 14) + "px";
      };
      el.addEventListener("mousemove", e => show(e.clientX, e.clientY));
      el.addEventListener("focus", () => { const r = el.getBoundingClientRect(); show(r.left + r.width / 2, r.top + 40); });
      el.addEventListener("mouseleave", () => tip.hidden = true);
      el.addEventListener("blur", () => tip.hidden = true);
    });
  }

  async function load(id) {
    const entry = index.find(t => t.id === id) || index[0];
    if (!entry) return;
    select.value = entry.id;
    try {
      const res = await fetch(entry.file, { cache: "no-cache" });
      if (!res.ok) throw new Error(res.status);
      team = await res.json(); filter = "all"; render();
      window.scrollTo({ top: 0 });
    } catch (e) {
      app.innerHTML = `<p class="error">Couldn't load ${esc(entry.file)}. If you opened index.html straight from your computer, run it through a web server or GitHub Pages instead.</p>`;
    }
  }

  async function init() {
    try {
      index = (await (await fetch("data/teams.json", { cache: "no-cache" })).json()).teams;
    } catch (e) {
      app.innerHTML = `<p class="error">Couldn't load data/teams.json. Open the site through GitHub Pages or a local web server (see README).</p>`; return;
    }
    const groups = {};
    index.forEach(t => (groups[t.sport] = groups[t.sport] || []).push(t));
    select.innerHTML = Object.entries(groups).map(([sport, ts]) =>
      `<optgroup label="${esc(sport)}">${ts.map(t => `<option value="${esc(t.id)}">${esc(t.name)} · ${esc(t.season)}</option>`).join("")}</optgroup>`).join("");
    select.addEventListener("change", () => { location.hash = select.value; });
    window.addEventListener("hashchange", () => load(location.hash.slice(1)));
    load(location.hash.slice(1));
  }
  init();
})();
