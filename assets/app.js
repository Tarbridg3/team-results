/* Team Results Tracker — reads data/teams.json and data/teams/<id>.json.
   All records, points, streaks and monthly splits are calculated here from the games list.
   Edit mode lets you enter results for games that don't have one yet: changes are kept in
   this browser right away, and "Save to GitHub" writes them into the team's JSON file. */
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
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  };

  let index = [], ABBR = {}, team = null, published = null, filter = "all", toastTimer = null;

  /* ---------- record rules ---------- */
  const fmtOf = t => t.recordFormat || (t.allowDraws ? "W-D-L" : "W-L");
  const isOTL = (t, g) => fmtOf(t) === "W-L-OTL" && g.result === "L" && !!g.decision;
  const hasPoints = t => fmtOf(t) === "W-D-L" || fmtOf(t) === "W-L-OTL";
  // NFL-style W-L-T: a tie counts as half a win
  const winPct = r => pct(r.W + 0.5 * r.D, r.GP);
  const recText = (f, r) => f === "W-D-L" ? `${r.W}-${r.D}-${r.L}` : f === "W-L-OTL" ? `${r.W}-${r.L}-${r.OTL}` : f === "W-L-T" ? `${r.W}-${r.L}${r.D ? "-" + r.D : ""}` : `${r.W}-${r.L}`;
  function record(games, t) {
    const r = { W: 0, D: 0, L: 0, OTL: 0 };
    games.forEach(g => { if (!isPlayed(g)) return; if (isOTL(t, g)) r.OTL++; else r[g.result]++; });
    r.GP = r.W + r.D + r.L + r.OTL;
    const f = fmtOf(t);
    r.text = recText(f, r);
    r.pts = f === "W-D-L" ? r.W * (t.pointsForWin ?? 3) + r.D * (t.pointsForDraw ?? 1)
      : f === "W-L-OTL" ? r.W * (t.pointsForWin ?? 2) + r.OTL * (t.pointsForOTL ?? 1) : null;
    return r;
  }
  const chipText = (t, g) => isOTL(t, g) ? "OTL" : g.result === "D" && fmtOf(t) === "W-L-T" ? "T" : g.result;

  /* ---------- stats ---------- */
  function computeStats(t) {
    const reg = t.games.filter(g => g.stage !== "Postseason");
    const post = t.games.filter(g => g.stage === "Postseason");
    const s = { overall: record(reg, t), post: record(post, t) };
    ["Home", "Away", "Neutral"].forEach(k => s[k] = record(reg.filter(g => g.site === k), t));
    const scored = reg.filter(g => isPlayed(g) && hasScore(g));
    s.pf = scored.reduce((a, g) => a + g.teamScore, 0);
    s.pa = scored.reduce((a, g) => a + g.oppScore, 0);
    s.scoredGames = scored.length;
    let w = 0, l = 0, u = 0; s.maxW = s.maxL = s.maxU = 0;
    reg.forEach(g => {   // a game with no result breaks a streak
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
    const months = new Map();
    reg.filter(g => isPlayed(g) && g.date).forEach(g => {
      const key = g.date.slice(0, 7);
      if (!months.has(key)) months.set(key, []);
      months.get(key).push(g);
    });
    s.months = [...months.entries()].sort().map(([k, gs]) => {
      const sc = gs.filter(hasScore);
      return { label: `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`, r: record(gs, t),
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
  const scoreText = g => hasScore(g) ? `${g.teamScore}–${g.oppScore}${g.decision ? " " + g.decision : ""}` : "";
  const oppName = g => g.opponent || (g.seriesGame ? `Series game ${g.seriesGame}` : "Opponent TBD");
  const dateText = g => g.date ? fmtDate(g.date) : (g.dateLabel || "TBD");
  const stat = (k, v, d = "") => `<div class="card stat"><div class="k">${k}</div><div class="v">${v}</div>${d ? `<div class="d">${d}</div>` : ""}</div>`;
  const gameLine = g => g ? `${scoreText(g)} ${g.opponent ? (g.site === "Away" ? "@ " : "vs. ") + esc(g.opponent) : ""} · ${esc(dateText(g))}` : "—";
  const resultWord = (t, g) => g.result === "W" ? "Win" : g.result === "D" ? (fmtOf(t) === "W-L-T" ? "Tie" : "Draw") : isOTL(t, g) ? (g.decision === "SO" ? "Shootout loss" : "Overtime loss") : "Loss";

  function chartSVG(t) {
    const games = t.games.filter(g => isPlayed(g) && hasScore(g));
    if (!games.length) return null;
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
    const color = g => g.result === "W" ? "var(--win)" : g.result === "D" ? "var(--draw)" : isOTL(t, g) ? "var(--otl)" : "var(--loss)";
    const bars = games.map((g, i) => {
      const m = g.teamScore - g.oppScore, x = padL + i * step + (step - bw) / 2;
      const h = Math.max(3, Math.abs(m) * scale), y = m >= 0 ? mid - h : mid;
      const r = Math.min(4, bw / 2);
      const path = m >= 0
        ? `M${x},${mid}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${mid}Z`
        : `M${x},${mid}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + bw - r}Q${x + bw},${y + h} ${x + bw},${y + h - r}V${mid}Z`;
      return `<g class="bar" tabindex="0" data-i="${i}" aria-label="${esc(`${resultWord(t, g)} ${scoreText(g)} ${oppName(g)} — ${dateText(g)}`)}">
        <rect x="${padL + i * step}" y="${padT}" width="${step}" height="${H - padT - padB}" fill="transparent"/>
        <path d="${path}" fill="${color(g)}"/></g>`;
    }).join("");
    const every = Math.ceil(games.length / 12);
    const xl = games.map((g, i) => (i % every === 0) ? `<text x="${padL + i * step + step / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--ink2)">${i + 1}</text>` : "").join("");
    return { svg: `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Scoring margin for each game">${grid}${bars}${xl}</svg>`, games };
  }

  /* ---------- schedule ---------- */
  const abbrOf = name => ABBR[name] || initials(name);
  // Which side our team's box goes on: home team on the right, except soccer (home on the left).
  function teamOnLeft(t, g) {
    const homeRight = t.sport !== "Soccer";
    return g.site === "Home" ? !homeRight : g.site === "Away" ? homeRight : true;
  }
  function editorHTML(t, g, i) {
    const f = fmtOf(t);
    const v = x => typeof x === "number" ? x : "";
    const cls = isOTL(t, g) ? "OTL" : isPlayed(g) ? g.result : "U";
    const us = t.shortName || abbrOf(t.name);
    const them = g.opponent && g.opponent !== "TBD" ? (g.oppAbbr || abbrOf(g.opponent)) : "OPP";
    const homeTag = (isUs) => (g.site === "Home" && isUs) || (g.site === "Away" && !isUs) ? `<i class="h" title="Home team">H</i>` : "";
    const box = (isUs) => `<label class="sbox${isUs ? " us" : ""}"><span class="abbr">${esc(isUs ? us : them)}${homeTag(isUs)}</span>
      <input class="score" type="number" min="0" step="1" inputmode="numeric" name="${isUs ? "team" : "opp"}" value="${v(isUs ? g.teamScore : g.oppScore)}" placeholder=" "
        aria-label="${esc(isUs ? t.name : oppName(g))} score" title="${esc(isUs ? t.name : oppName(g))} — click to edit"></label>`;
    const left = teamOnLeft(t, g);
    return `<form class="editor" data-i="${i}" onsubmit="return false">
      ${box(left)}<span class="dash" aria-hidden="true">–</span>${box(!left)}
      ${f === "W-L-OTL" ? `<label class="sbox"><span class="abbr">&nbsp;</span><select name="decision" aria-label="How the game ended" title="Final, overtime or shootout">
          <option value="">&nbsp;</option><option value="OT"${g.decision === "OT" ? " selected" : ""}>OT</option><option value="SO"${g.decision === "SO" ? " selected" : ""}>SO</option></select></label>` : ""}
      <span class="chip ${cls}" data-chip>${isPlayed(g) ? chipText(t, g) : "–"}</span>
      <span class="msg" aria-live="polite"></span></form>`;
  }

  function gameRow(g, i, runRec) {
    const t = team;
    const cls = isOTL(t, g) ? "OTL" : isPlayed(g) ? g.result : "U";
    const site = g.site ? `<span class="ha">${esc(g.site)}</span>` : "";
    const local = g._local ? `<span class="local" title="Changed on this device and not saved to GitHub yet">Unsaved</span>` : "";
    const meta = [g.note, g.venue, g.stage === "Postseason" && !g.note ? "Postseason" : null].filter(Boolean).map(esc).join(" · ");
    const pre = g.opponent ? (g.site === "Away" ? "@ " : g.site === "Home" ? "vs. " : "") : "";
    return `<div class="card game ${cls}${isPlayed(g) ? "" : " upcoming"}" data-i="${i}">
      <div class="no">${g.game != null ? (typeof g.game === "number" ? "GM " + g.game : esc(g.game)) : ""}</div>
      <div class="dt"><b>${esc(dateText(g))}</b>${g.date ? parseDate(g.date).getFullYear() : ""}</div>
      <div class="lg">${oppLogo(g)}</div>
      <div class="opp"><div class="nm">${esc(pre + oppName(g))}</div><div class="meta">${site}${meta}${local}</div></div>
      <div class="res"><span class="rec">${runRec ? esc(runRec) : ""}</span>${editorHTML(t, g, i)}</div></div>`;
  }

  function runningRecords(t) {
    const run = record([], t), f = fmtOf(t);
    return t.games.map(g => {
      if (g.stage === "Postseason" || !isPlayed(g)) return "";
      if (isOTL(t, g)) run.OTL++; else run[g.result]++;
      return recText(f, run);
    });
  }
  function scheduleHTML() {
    const t = team, recs = runningRecords(t);
    const rows = t.games.map((g, i) => ({ g, i, rec: recs[i] })).filter(({ g }) => filter === "all" ? true
      : filter === "results" ? isPlayed(g)
      : filter === "upcoming" ? !isPlayed(g)
      : g.site === filter);
    if (!rows.length) return `<p class="notes card">No games match this filter.</p>`;
    if (filter === "results") rows.reverse();   // results tab: most recent game first
    let html = "", lastSeries = null, lastStage = null;
    rows.forEach(({ g, i, rec }) => {
      if (g.series && g.series !== lastSeries) { html += `<div class="series-h">Series starting ${esc(fmtDate(g.series, { weekday: "short", month: "short", day: "numeric", year: "numeric" }))}</div>`; lastSeries = g.series; }
      if (g.stage === "Postseason" && lastStage !== "Postseason") html += `<div class="series-h">Postseason</div>`;
      else if (filter === "results" && lastStage === "Postseason" && g.stage !== "Postseason") html += `<div class="series-h">Regular season</div>`;
      lastStage = g.stage;
      html += gameRow(g, i, rec);
    });
    return html;
  }

  /* ---------- local edits ---------- */
  const editKey = () => `trt-edits:${published.id}`;
  const sameResult = (a, b) => a.result === b.result && a.teamScore === b.teamScore && a.oppScore === b.oppScore && (a.decision || null) === (b.decision || null);
  function applyEdits() {
    const edits = store.get(editKey()) || {};
    let changed = false;
    team = JSON.parse(JSON.stringify(published));
    Object.entries(edits).forEach(([i, e]) => {
      const g = team.games[i], p = published.games[i];
      if (!g || sameResult(e, p)) {      // GitHub already has this (or the game is gone): drop the local copy
        delete edits[i]; changed = true; return;
      }
      Object.assign(g, e, { _local: true });
    });
    if (changed) store.set(editKey(), Object.keys(edits).length ? edits : null);
    return Object.keys(edits).length;
  }
  function saveEdit(i, e) {
    const edits = store.get(editKey()) || {};
    if (e) edits[i] = e; else delete edits[i];
    store.set(editKey(), Object.keys(edits).length ? edits : null);
  }
  function readEditor(form) {
    const i = +form.dataset.i, t = team;
    const ts = form.team.value === "" ? null : Math.max(0, Math.round(+form.team.value));
    const os = form.opp.value === "" ? null : Math.max(0, Math.round(+form.opp.value));
    const decision = form.decision ? form.decision.value || null : null;
    const msg = form.querySelector(".msg"); msg.textContent = "";
    const keep = e => saveEdit(i, sameResult(e, published.games[i]) ? null : e);
    if (ts == null && os == null) return keep({ result: null, teamScore: null, oppScore: null, decision: null });  // cleared
    if (ts == null || os == null) return;                       // half-typed: wait for the other score
    const result = ts > os ? "W" : ts < os ? "L" : "D";
    if (result === "D" && !t.allowDraws) { msg.textContent = "Scores can't be tied"; return; }
    keep({ result, teamScore: ts, oppScore: os, decision: result === "D" ? null : decision });
  }

  /* ---------- GitHub save ---------- */
  async function repoInfo() {
    try { const r = await fetch("data/site.json", { cache: "no-cache" }); if (r.ok) return await r.json(); } catch (e) { /* fall through */ }
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    return m ? { owner: m[1], repo: location.pathname.split("/").filter(Boolean)[0] || `${m[1]}.github.io`, branch: "main" } : null;
  }
  const b64encode = str => { const bytes = new TextEncoder().encode(str); let bin = ""; bytes.forEach(b => bin += String.fromCharCode(b)); return btoa(bin); };
  const b64decode = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), c => c.charCodeAt(0)));

  function tokenDialog() {
    return new Promise(resolve => {
      const d = document.createElement("dialog");
      d.className = "dlg";
      d.innerHTML = `<form method="dialog">
        <h3>Save to GitHub</h3>
        <p>Paste a GitHub token that can write to this site's repository. It is sent only to GitHub and, if you tick the box, kept in this browser.</p>
        <details><summary>How to make one</summary><ol>
          <li>On GitHub open <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens</b> and click <b>Generate new token</b>.</li>
          <li>Under <b>Repository access</b> choose <b>Only select repositories</b> and pick this site's repository.</li>
          <li>Under <b>Permissions → Repository permissions</b> set <b>Contents</b> to <b>Read and write</b>.</li>
          <li>Generate it and paste it here.</li></ol></details>
        <label class="fld">Token<input type="password" name="token" autocomplete="off" required></label>
        <label class="chk"><input type="checkbox" name="remember" checked> Remember on this device</label>
        <div class="row"><button value="cancel" formnovalidate class="ghost">Cancel</button><button value="ok" class="primary">Save</button></div>
      </form>`;
      document.body.appendChild(d);
      d.addEventListener("close", () => {
        const f = d.querySelector("form");
        resolve(d.returnValue === "ok" && f.token.value.trim() ? { token: f.token.value.trim(), remember: f.remember.checked } : null);
        d.remove();
      });
      d.showModal();
    });
  }

  async function saveToGitHub(btn) {
    const edits = store.get(editKey()) || {};
    if (!Object.keys(edits).length) return status("Nothing new to save.");
    const repo = await repoInfo();
    if (!repo) return status("Couldn't tell which GitHub repository this site is in. Add data/site.json (see README).", true);
    let token = store.get("trt-github-token");
    if (!token) {
      const got = await tokenDialog();
      if (!got) return;
      token = got.token; if (got.remember) store.set("trt-github-token", token);
    }
    const entry = index.find(x => x.id === team.id);
    const path = entry.file, api = `https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/${path}`;
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
    btn.disabled = true; status("Saving to GitHub…");
    try {
      const cur = await fetch(`${api}?ref=${encodeURIComponent(repo.branch || "main")}`, { headers, cache: "no-store" });
      if (cur.status === 401 || cur.status === 403) { store.set("trt-github-token", null); throw new Error("GitHub didn't accept that token (it may be expired or missing Contents: Read and write). Try again with a new one."); }
      if (!cur.ok) throw new Error(`GitHub answered ${cur.status} while reading ${path}.`);
      const body = await cur.json();
      const remote = JSON.parse(b64decode(body.content));
      let applied = 0;
      Object.entries(edits).forEach(([i, e]) => {
        const g = remote.games[i];
        if (g && g.opponent === published.games[i].opponent) { Object.assign(g, e); applied++; }
      });
      if (!applied) throw new Error("Couldn't match those games in the file on GitHub. Reload the page and try again.");
      const names = Object.keys(edits).map(i => remote.games[i]?.opponent).filter(Boolean);
      const put = await fetch(api, { method: "PUT", headers, body: JSON.stringify({
        message: `Update ${remote.name} results: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` +${names.length - 3} more` : ""}`,
        content: b64encode(JSON.stringify(remote, null, 1) + "\n"), sha: body.sha, branch: repo.branch || "main" }) });
      if (put.status === 401 || put.status === 403) { store.set("trt-github-token", null); throw new Error("That token can read but not write. Make one with Contents: Read and write."); }
      if (put.status === 409) throw new Error("The file changed on GitHub while saving. Reload the page and try again.");
      if (!put.ok) throw new Error(`GitHub answered ${put.status} while saving.`);
      published = remote; applyEdits(); render(true);
      status(`Saved ${applied} result${applied > 1 ? "s" : ""} to GitHub. The live site updates in about a minute.`);
    } catch (e) {
      status(e.message || "Saving failed.", true);
    } finally { btn.disabled = false; }
  }
  function status(text, bad) {
    let el = $("#toast");
    if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = text; el.classList.toggle("bad", !!bad); el.hidden = false;
    clearTimeout(toastTimer); if (!bad) toastTimer = setTimeout(() => el.hidden = true, 6000);
    if (bad) { el.onclick = () => el.hidden = true; el.title = "Click to dismiss"; }
  }
  function downloadJSON() {
    const out = JSON.parse(JSON.stringify(team)); out.games.forEach(g => delete g._local);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1) + "\n"], { type: "application/json" }));
    a.download = `${team.id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------- render ---------- */
  function standingsHTML(t, s) {
    const st = t.standings; if (!st || !st.rows) return "";
    const hockey = fmtOf(t) === "W-L-OTL", nfl = fmtOf(t) === "W-L-T";
    const rows = st.rows.map(r => ({ d: 0, otl: 0, adj: 0, ...r }));
    const byName = Object.fromEntries(rows.map(r => [r.team, r]));
    const self = byName[t.name];
    if (self) Object.assign(self, { gp: s.overall.GP, w: s.overall.W, d: s.overall.D, l: s.overall.L, otl: s.overall.OTL, gf: s.pf, ga: s.pa });
    // opponents in the table: add their games against us played after the table's date
    t.games.filter(g => isPlayed(g) && hasScore(g) && g.date > st.asOf && g.stage !== "Postseason" && byName[g.opponent]).forEach(g => {
      const r = byName[g.opponent];
      r.gp++; r.gf += g.oppScore; r.ga += g.teamScore;
      if (g.result === "L") r.w++; else if (g.result === "D") r.d++; else if (hockey && g.decision) r.otl++; else r.l++;
    });
    rows.forEach(r => { r.pts = (hockey ? 2 * r.w + r.otl : 3 * r.w + r.d) + r.adj; r.pct = r.gp ? (r.w + 0.5 * r.d) / r.gp : 0; });
    rows.sort(nfl ? (a, b) => b.pct - a.pct || b.w - a.w || (b.gf - b.ga) - (a.gf - a.ga)
      : hockey ? (a, b) => b.pts - a.pts || a.gp - b.gp || b.w - a.w
      : (a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
    const zone = k => (st.zones || []).find(z => k >= (z.from || 1) && k <= z.to);
    const sign = v => (v > 0 ? "+" : "") + v;
    const cols = nfl ? ["W", "L", "T", "PCT", "PF", "PA", "DIFF"] : hockey ? ["GP", "W", "L", "OTL", "PTS", "DIFF"] : ["P", "W", "D", "L", "GD", "PTS"];
    const cells = r => nfl ? [r.w, r.l, r.d, `<b>${pct(r.w + 0.5 * r.d, r.gp)}</b>`, r.gf, r.ga, sign(r.gf - r.ga)]
      : hockey
      ? [r.gp, r.w, r.l, r.otl, `<b>${r.pts}</b>`, (r.gf - r.ga > 0 ? "+" : "") + (r.gf - r.ga)]
      : [r.gp, r.w, r.d, r.l, (r.gf - r.ga > 0 ? "+" : "") + (r.gf - r.ga), `<b>${r.pts}</b>${r.adj ? "*" : ""}`];
    const asOf = fmtDate(st.asOf, { month: "short", day: "numeric", year: "numeric" });
    const us = esc(t.shortName || t.name);
    return `<div><h2>${esc(st.title || "Standings")}</h2><div class="card tablewrap standings"><table>
      <thead><tr><th>#</th><th>Team</th>${cols.map(c => `<th class="n">${c}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r, k) => { const z = zone(k + 1); return `<tr class="${r.team === t.name ? "me" : ""}">
        <td class="rk${z ? " " + z.cls : ""}" ${z ? `title="${esc(z.label)}"` : ""}>${k + 1}</td>
        <td><span class="tm">${r.logo ? `<img src="${esc(r.logo)}" alt="">` : `<span class="nologo"></span>`}<span class="full">${esc(r.team)}</span><span class="ab">${esc(abbrOf(r.team))}</span></span></td>
        ${cells(r).map(c => `<td class="n">${c}</td>`).join("")}</tr>`; }).join("")}</tbody></table>
      ${st.zones && st.zones.length ? `<div class="zones">${st.zones.map(z => `<span><i class="${z.cls}"></i>${esc(z.label)}</span>`).join("")}</div>` : ""}
      <p class="foot-note">${us} update with the scores on this page. Other teams as of ${esc(asOf)}, plus their games against ${us} since then.${st.footnote ? ` * ${esc(st.footnote)}` : ""}</p></div></div>`;
  }

  function summaryHTML(t) {
    const s = computeStats(t), f = fmtOf(t), pts = hasPoints(t);
    const form = t.games.filter(isPlayed).slice(-5);
    const label = t.scoreLabel || "Points";
    const chart = chartSVG(t);
    const splits = ["Home", "Away", "Neutral"].filter(k => s[k].GP || t.games.some(g => g.site === k));
    const pill = f === "W-D-L" ? `${s.overall.pts} pts` : f === "W-L-OTL" ? `${s.overall.pts} pts · ${pct(s.overall.pts, 2 * s.overall.GP)} pts %` : `${winPct(s.overall)} win %`;
    const legend = `<span><i style="background:var(--win)"></i>Win</span><span><i style="background:var(--loss)"></i>Loss</span>`
      + (f === "W-D-L" || f === "W-L-T" ? `<span><i style="background:var(--draw)"></i>${f === "W-L-T" ? "Tie" : "Draw"}</span>` : "")
      + (f === "W-L-OTL" ? `<span><i style="background:var(--otl)"></i>OT/SO loss</span>` : "");
    const mcols = f === "W-D-L" ? [["W","W"], ["D","D"], ["L","L"]] : f === "W-L-OTL" ? [["W","W"], ["L","L"], ["OTL","OTL"]] : f === "W-L-T" ? [["W","W"], ["L","L"], ["T","D"]] : [["W","W"], ["L","L"]];
    return {
      chart, html: `
    <div class="hero"><div class="hero-in">
      <div class="crest">${crest(t)}</div>
      <div>
        <div class="kicker">${esc(t.league)} · ${esc(t.sport)} · ${esc(t.season)} season</div>
        <h1>${esc(t.name)}</h1>
        <div class="sub">${s.overall.GP} of ${s.overall.GP + s.remaining} regular-season games played${s.post.GP ? ` · Postseason ${s.post.text}` : ""}</div>
        ${form.length ? `<div class="form"><span class="lbl">Last ${form.length}</span>${form.map(g => `<span class="chip ${isOTL(t, g) ? "OTL" : g.result}" title="${esc(scoreText(g) + " " + oppName(g))}">${chipText(t, g)}</span>`).join("")}</div>` : ""}
      </div>
      <div class="big-record"><div class="lbl">Record${f !== "W-L" ? ` (${f})` : ""}</div><div class="num">${s.overall.text}</div><span class="pts">${pill}</span></div>
    </div></div>

    <div class="stats">
      ${splits.map(k => stat(`${k} record`, s[k].text, `${s[k].GP} played`)).join("")}
      ${s.scoredGames ? stat(`${label} for / against`, `${s.pf} / ${s.pa}`, `Differential ${s.pf - s.pa > 0 ? "+" : ""}${s.pf - s.pa}`) : ""}
      ${stat("Current streak", s.current || "—", "Includes postseason")}
      ${stat("Longest win streak", s.maxW)}
      ${stat("Longest losing streak", s.maxL, f === "W-L-OTL" ? "Includes OT/SO losses" : "")}
      ${f === "W-D-L" ? stat("Longest unbeaten run", s.maxU, "Wins or draws") : ""}
      ${s.best ? stat("Biggest win", `+${s.best.teamScore - s.best.oppScore}`, gameLine(s.best)) : ""}
      ${s.most ? stat(`Most ${label.toLowerCase()} in a game`, s.most.teamScore, gameLine(s.most)) : ""}
      ${pts && s.overall.GP ? stat("Points per game", (s.overall.pts / s.overall.GP).toFixed(2)) : ""}
    </div>

    ${chart ? `<section><h2>Game by game</h2><div class="card chart"><div class="chartscroll">
      <div class="legend">${legend}<span>Bar height = ${label.toLowerCase()} margin</span></div>
      ${chart.svg}</div></div></section>` : ""}

    <section class="split">
      ${(() => { const monthsBlock = `<div><h2>Record by month</h2><div class="card tablewrap">${s.months.length ? `<table>
        <thead><tr><th>Month</th>${mcols.map(([c]) => `<th class="n">${c}</th>`).join("")}<th class="n">${pts ? "Pts" : "Win %"}</th><th class="n">${label} +/-</th></tr></thead>
        <tbody>${s.months.map(m => `<tr><td>${m.label}</td>${mcols.map(([, k]) => `<td class="n">${m.r[k]}</td>`).join("")}<td class="n">${pts ? m.r.pts : winPct(m.r)}</td><td class="n">${m.pf}–${m.pa}</td></tr>`).join("")}
        <tr><td><b>Season</b></td>${mcols.map(([, k]) => `<td class="n"><b>${s.overall[k]}</b></td>`).join("")}<td class="n"><b>${pts ? s.overall.pts : winPct(s.overall)}</b></td><td class="n"><b>${s.pf}–${s.pa}</b></td></tr>
        </tbody></table>` : `<p class="notes">No results entered yet — this fills in as games are played.</p>`}</div></div>`;
        const side = t.standings ? standingsHTML(t, s) : `<div><h2>About this season</h2><div class="card notes">${(t.notes || []).map(n => `<p>${esc(n)}</p>`).join("") || "<p>No notes.</p>"}</div></div>`;
        return t.standings ? side + monthsBlock : monthsBlock + side; })()}
    </section>` };
  }

  function wireSummary(chart) {
    if (!chart) return;
    app.querySelectorAll(".bar").forEach(el => {
      const g = chart.games[+el.dataset.i];
      const show = (x, y) => {
        tip.innerHTML = `<b>${resultWord(team, g)} ${scoreText(g)}</b>${esc((g.opponent ? (g.site === "Away" ? "@ " : "vs. ") : "") + oppName(g))}<br>${esc(dateText(g))}`;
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
  function refreshRecs() {
    const recs = runningRecords(team);
    app.querySelectorAll(".game[data-i]").forEach(r => { const el = r.querySelector(".rec"); if (el) el.textContent = recs[+r.dataset.i]; });
  }
  function refreshSummary() {
    const { html, chart } = summaryHTML(team);
    $("#summary").innerHTML = html; wireSummary(chart);
    const pending = Object.keys(store.get(editKey()) || {}).length;
    const bar = $("#saveBar");
    if (bar) {
      bar.hidden = !pending;
      $("#pendingCount").textContent = `${pending} unsaved score${pending > 1 ? "s" : ""}`;
    }
  }
  function refreshRow(i) {
    const row = app.querySelector(`.game[data-i="${i}"]`); if (!row) return;
    const g = team.games[i], cls = isOTL(team, g) ? "OTL" : isPlayed(g) ? g.result : "U";
    row.className = `card game ${cls}${isPlayed(g) ? "" : " upcoming"}`;
    const chip = row.querySelector("[data-chip]");
    if (chip) { chip.className = `chip ${cls}`; chip.textContent = isPlayed(g) ? chipText(team, g) : "–"; }
    const meta = row.querySelector(".meta"); let tag = meta.querySelector(".local");
    if (g._local && !tag) meta.insertAdjacentHTML("beforeend", `<span class="local">Unsaved</span>`);
    if (!g._local && tag) tag.remove();
  }

  function render(keepScroll) {
    const t = team, y = window.scrollY;
    document.documentElement.style.setProperty("--dark", t.colors?.dark || "#1F2937");
    document.documentElement.style.setProperty("--accent", t.colors?.accent || "#F59E0B");
    document.title = `${t.name} ${t.season} — Results`;
    app.innerHTML = `<div id="summary"></div>
    <section><h2>Schedule &amp; results</h2>
      <div class="toolbar">
        <div class="seg" role="group" aria-label="Filter games">
          ${[["all", "All"], ["results", "Results"], ["upcoming", "Upcoming"], ["Home", "Home"], ["Away", "Away"]].map(([k, l]) => `<button data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join("")}
        </div>
        <span class="hint">Click any score to change it</span>
      </div>
      <div class="games" id="games">${scheduleHTML()}</div>
    </section>
    <div class="savebar" id="saveBar" hidden>
      <span id="pendingCount"></span>
      <div class="actions"><button class="ghost" id="discard">Discard</button><button class="ghost dl" id="dlJson">Download file</button><button class="primary" id="ghSave">Save<span class="long"> to GitHub</span></button></div>
    </div>`;
    refreshSummary();

    app.querySelectorAll(".seg button").forEach(b => b.addEventListener("click", () => {
      filter = b.dataset.f;
      app.querySelectorAll(".seg button").forEach(x => x.setAttribute("aria-pressed", x === b));
      $("#games").innerHTML = scheduleHTML();
    }));
    $("#ghSave").addEventListener("click", e => saveToGitHub(e.currentTarget));
    $("#dlJson").addEventListener("click", downloadJSON);
    $("#discard").addEventListener("click", () => {
      if (!confirm("Discard the scores you changed that aren't saved to GitHub?")) return;
      store.set(editKey(), null); applyEdits(); render(true); status("Unsaved scores discarded.");
    });
    const onEdit = e => {
      const form = e.target.closest("form.editor");
      if (!form || !form.isConnected || !published.games[+form.dataset.i]) return;   // ignore events from a page we just left
      readEditor(form); applyEdits(); refreshSummary(); refreshRow(+form.dataset.i); refreshRecs();
    };
    $("#games").addEventListener("input", onEdit);
    $("#games").addEventListener("change", onEdit);
    $("#games").addEventListener("focusin", e => { if (e.target.matches("input.score")) e.target.select(); });
    $("#games").addEventListener("keydown", e => {   // Enter jumps to the next score box
      if (e.key !== "Enter" || !e.target.matches("input.score")) return;
      e.preventDefault();
      const all = [...app.querySelectorAll("input.score")], k = all.indexOf(e.target);
      (all[k + 1] || e.target).focus();
    });
    if (keepScroll) window.scrollTo({ top: y }); else window.scrollTo({ top: 0 });
  }

  async function load(id) {
    const entry = index.find(t => t.id === id) || index[0];
    if (!entry) return;
    select.value = entry.id;
    try {
      const res = await fetch(entry.file, { cache: "no-cache" });
      if (!res.ok) throw new Error(res.status);
      published = await res.json(); published.id = published.id || entry.id;
      filter = "all";
      applyEdits(); render();
    } catch (e) {
      console.error(e);
      app.innerHTML = `<p class="error">Couldn't load ${esc(entry.file)}. If you opened index.html straight from your computer, run it through a web server or GitHub Pages instead.</p>`;
    }
  }

  async function init() {
    try {
      index = (await (await fetch("data/teams.json", { cache: "no-cache" })).json()).teams;
      try { ABBR = await (await fetch("data/abbreviations.json", { cache: "no-cache" })).json(); } catch (e) { ABBR = {}; }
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
