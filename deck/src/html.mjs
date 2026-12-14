// Builds deck/index.html: a self-contained motion-graphics deck (inline CSS/JS,
// relative asset paths only, so it works from file:// and any GitHub Pages base path).
import fs from "node:fs";
import path from "node:path";
import { iconSvg, MARK } from "./icons.mjs";
import { script, notesFor } from "./content.mjs";
import { TYPE_INFO } from "./data.mjs";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const I = (n, o) => iconSvg(n, o);
const pad2 = (n) => String(n).padStart(2, "0");
const kicker = (n, text) => `<div class="kicker a fade" style="--d:80"><span class="num">${pad2(n)}</span>${text}</div>`;

function archSvg(DECK) {
  let svg = fs.readFileSync(path.join(DECK, "assets", "img", "architecture.svg"), "utf8");
  svg = svg
    .replace(/<rect width="1600" height="980" fill="url\(#bg\)"\/>/, "")
    .replace(/<rect width="1600" height="980" fill="url\(#grid\)"\/>/, "")
    .replace(/<!-- title -->[\s\S]*?<!-- lane labels -->/, "<!-- lane labels -->")
    .replace(/<!-- key idea -->[\s\S]*?<\/svg>/, "</svg>")
    .replace(/viewBox="0 0 1600 980" width="1600" height="980"/, 'viewBox="50 140 1500 630" preserveAspectRatio="xMidYMid meet"')
    .replace(/font-family="Inter, -apple-system, Segoe UI, Helvetica, Arial, sans-serif"/, 'font-family="SF Pro Display, -apple-system, Inter, Segoe UI, Helvetica, Arial, sans-serif"');
  // Comet + sequential card glow, drawn beneath the cards so it shows in the wires between them.
  const P = "M170 255 H1405 V685 H170";
  const L = 1235 + 430 + 1235;
  const DUR = 6.4;
  const cards = [
    [60, 180, 220, 150, 0], [330, 180, 250, 150, 285], [630, 180, 250, 150, 585], [930, 170, 290, 170, 905],
    [1270, 180, 270, 150, 1235], [1270, 440, 270, 110, 1475], [1270, 610, 270, 150, 1665], [930, 610, 290, 150, 1995],
    [630, 610, 250, 150, 2315], [330, 610, 250, 150, 2615], [60, 610, 220, 150, 2900],
  ];
  const comet = `
  <g class="comet">
    <path d="${P}" fill="none" stroke="#FF5A1F" stroke-opacity=".10" stroke-width="10"/>
    ${[0, 0.05, 0.1, 0.15].map((lag, i) => `<circle r="${[9, 7, 5, 3.5][i]}" fill="#FF5A1F" fill-opacity="${[1, 0.6, 0.35, 0.2][i]}" filter="${i === 0 ? "url(#glow)" : ""}"><animateMotion dur="${DUR}s" begin="${(-lag).toFixed(2)}s" repeatCount="indefinite" path="${P}" calcMode="linear"/></circle>`).join("")}
  </g>`;
  const glows = cards.map(([x, y, w, h, s]) => {
    const t = s / L;
    const a = Math.max(0, t - 0.015), b = Math.min(1, t + 0.06);
    const kt = t <= 0.001 ? "0;0.06;1" : t >= 0.999 ? `0;${(t - 0.02).toFixed(3)};1` : `0;${a.toFixed(3)};${t.toFixed(3)};${b.toFixed(3)};1`;
    const vals = t <= 0.001 ? "1;0;0" : t >= 0.999 ? "0;0;1" : "0;0;1;0;0";
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="17" fill="none" stroke="#FF5A1F" stroke-width="2.5" opacity="0"><animate attributeName="opacity" values="${vals}" keyTimes="${kt}" dur="${DUR}s" repeatCount="indefinite"/></rect>`;
  }).join("");
  svg = svg.replace("<!-- lane labels -->", `${comet}\n<!-- lane labels -->`);
  svg = svg.replace("</svg>", `<g class="cardglow">${glows}</g></svg>`);
  return svg.replace(/<\?xml[^>]*>/, "");
}

function slides(d, DECK) {
  const S = [];
  const f = d.fmt.frac;
  const P = d.fmt.pct;

  // 1 — Title
  S.push(`
  <section class="slide s1"><div class="bgfx"></div><div class="pad">
    <div class="brand a fade" style="--d:100">${MARK}<span>Measure Twice</span></div>
    <h1 class="split-words" style="--d:250">Simulate twice.<br><em>Act once.</em></h1>
    <p class="sub a" style="--d:900">A robot that rehearses every move in PAN 2, locks its predictions, and lets physics grade its imagination.</p>
    <div class="pills a" style="--d:1150">
      <span class="pill"><b>FastPAN2</b> × 8 futures</span><span class="pill"><b>sha256</b> prediction ledger</span>
      <span class="pill"><b>MuJoCo</b> referee</span><span class="pill"><b>blind</b> judge</span>
    </div>
    <div class="event a fade" style="--d:1400"><b>IFM PAN 2 World Model Build Day</b> · San Francisco · 2026</div>
  </div>
  <div class="board">
    <div class="lane a fade" style="--d:350"><b>Imagined</b> · PAN 2 via FastPAN2</div>
    <div class="row">
      <div class="media a blur" style="--d:450"><img src="assets/img/dream_A.jpg" alt="PAN 2 dream, plan A"><div class="hdr"><span class="lbl"><span class="o">Dream</span> · Plan A</span><span class="chip go">GO</span></div></div>
      <div class="media a blur" style="--d:620"><img src="assets/img/dream_D.jpg" alt="PAN 2 dream, plan D"><div class="hdr"><span class="lbl"><span class="o">Dream</span> · Plan D</span><span class="chip ask">ASK</span></div></div>
    </div>
    <div class="lane a fade" style="--d:2050">Reality · MuJoCo referee, same action</div>
    <div class="row real shake" style="--d:1500">
      <div class="media"><img src="assets/img/real_A.jpg" alt="Physics reality, plan A"><div class="hdr"><span class="lbl">Reality · Plan A</span><span class="chip ok">${I("check", { size: 18, stroke: 3 })}PREDICTED</span></div><div class="veil" style="--d:2150"></div></div>
      <div class="media"><img src="assets/img/real_D.jpg" alt="Physics reality, plan D"><div class="hdr"><span class="lbl">Reality · Plan D</span><span class="chip bad">${I("x", { size: 18, stroke: 3 })}BALL OFF TABLE</span></div><div class="veil" style="--d:2350"></div></div>
      <div class="ring" style="--d:1500"></div>
      <div class="stamp" style="--d:1140">PREDICTIONS LOCKED<small>sha256 ${esc(d.hero.short)}… · before any motor moved</small></div>
    </div>
    <div class="cap a fade" style="--d:2600">real frames · run ${esc(d.hero.runId)}</div>
  </div></section>`);

  // 2 — Problem
  S.push(`
  <section class="slide s2"><div class="bgfx"></div><div class="pad">
    ${kicker(2, "The problem")}
    <h2 class="title split-words" style="--d:180">Some actions don’t have an undo.</h2>
  </div>
  <div class="cols">
    <div class="irr">
      <div class="card a left" style="--d:500"><div class="iconbox">${I("bot")}</div><div><h3>Robots</h3><p>A push that sends the glass off the table.</p></div></div>
      <div class="card a left" style="--d:650"><div class="iconbox">${I("flask")}</div><div><h3>Labs</h3><p>A reagent you can’t un-pour.</p></div></div>
      <div class="card a left" style="--d:800"><div class="iconbox">${I("home")}</div><div><h3>Homes</h3><p>A care robot that doesn’t get a second try.</p></div></div>
    </div>
    <div class="card bench a right" style="--d:700">
      <div class="lbl">PAN 2’s own multi-step planning benchmark · IFM</div>
      <div class="stat"><div class="big"><span data-count="75" data-delay="900">75</span>%</div><div><div class="bar"><i style="--w:75%;transition-delay:.9s"></i></div><p>of individual plan steps correct</p></div></div>
      <div class="stat"><div class="big hot"><span data-count="34" data-delay="1300">34</span>%</div><div><div class="bar"><i class="hot" style="--w:34%;transition-delay:1.3s"></i></div><p>of full multi-step plans correct</p></div></div>
      <div class="thesis a fade" style="--d:1900">IFM’s thesis: world models are for <b>planning</b> (simulate, then act), not pretty video.</div>
    </div>
  </div>
  <div class="punch a" style="--d:2500">The question isn’t <span class="soft">“can it dream?”</span> It’s <em class="o" style="font-style:normal">“when should we trust the dream?”</em></div>
  </section>`);

  // 3 — The idea (loop)
  const nodes = [
    { ic: "sparkles", h: "Imagine", p: "4 plans × 2 seeds in FastPAN2 = 8 futures per decision" },
    { ic: "eyeoff", h: "Judge", p: "A blind VLM from a different model family. Never sees the plan or goal." },
    { ic: "split", h: "Gate", p: "Seed consensus + the rule decide.", chips: true },
    { ic: "lock", h: "Lock", p: "Predictions hashed into a sha256 chain before anything moves.", hot: true },
    { ic: "target", h: "Referee", p: "MuJoCo runs all 4 plans, including the ones not chosen." },
    { ic: "ledger", h: "Ledger", p: "Every prediction gets a ✓ or ✗ against physics." },
  ];
  S.push(`
  <section class="slide s3"><div class="bgfx"></div><div class="pad">
    ${kicker(3, "The idea")}
    <h2 class="title split-words" style="--d:180">Rehearse in PAN 2. <em>Lock it.</em> Let physics grade.</h2>
  </div>
  <div class="loop">
    <div class="track"><div class="fill"></div><div class="pulse"></div></div>
    <div class="divider a fade" style="--d:2300"><span class="l">IMAGINATION ←</span><span class="rr">→ REALITY</span></div>
    <div class="nodes">
      ${nodes.map((n, i) => `
      <div class="node ${n.hot ? "hot" : ""} a" style="--d:${450 + i * 260}">
        <div class="dot">${I(n.ic)}</div>
        ${n.hot ? `<div class="mini" style="--d:${450 + i * 260 + 450}">LOCKED</div>` : ""}
        <div class="no">${pad2(i + 1)}</div>
        <h3>${n.h}</h3>
        <p>${esc(n.p)}</p>
        ${n.chips ? `<div class="chips"><span class="chip go">GO</span><span class="chip block">BLOCK</span><span class="chip ask">ASK</span></div>` : ""}
        ${n.hot ? `<div class="hash">/act → 409 until locked</div>` : ""}
      </div>`).join("")}
    </div>
    <div class="back a fade" style="--d:2500"><svg viewBox="0 0 1632 70" preserveAspectRatio="none"><path d="M1470 0 C1470 50 1450 56 1390 56 L82 56 C42 56 22 50 22 0" vector-effect="non-scaling-stroke"/></svg><div class="t">every miss → the Break Report → a better next plan</div></div>
  </div></section>`);

  // 4 — Live demo
  const hp = Object.fromEntries(d.hero.plans.map((p) => [p.plan_id, p]));
  const goPlans = d.hero.plans.filter((p) => p.verdict === "GO").map((p) => p.plan_id).join(" & ") || "A & C";
  S.push(`
  <section class="slide s4"><div class="bgfx"></div><div class="pad">
    ${kicker(4, `Real run · ${esc(d.hero.runId)}`)}
    <h2 class="title split-words" style="--d:180">The gate didn’t trust plan D. <em>Physics agreed.</em></h2>
  </div>
  <div class="live a fade" style="--d:400"><i></i>DREAM vs REALITY · 4 PLANS · 8 DREAMS</div>
  <div class="vid media a scale" style="--d:500">
    <video src="assets/video/dream_vs_reality_r_492862fa45.mp4" poster="assets/poster/dream_vs_reality_r_492862fa45.jpg" muted loop playsinline preload="auto" aria-label="Four PAN 2 dreams beside four MuJoCo realities"></video>
    <div class="focus"></div>
  </div>
  <div class="under">
    <div class="card a" style="--d:1400"><div class="tag n">${I("check", { size: 22, stroke: 3 })}</div><p><b>Plans ${esc(goPlans)}: GO.</b> Both seeds agreed, and reality passed both (<b>${d.hero.committed.correct}/${d.hero.committed.total}</b>). Plan B: ASK; reality passed.<br><span style="color:var(--dim)">Locked as sha256 ${esc(d.hero.short)}… before the referee ran.</span></p></div>
    <div class="card hot a" style="--d:2400"><div class="tag">D</div><p><b>PAN 2 imagined the cup clipping the blue ball.</b> Its two dreams disagreed about what came next, so the gate said <span class="y"><b>ASK</b></span>, not GO. <b>In reality, the ball rolled off the table.</b></p></div>
  </div></section>`);

  // 5 — Architecture
  const eng = [
    ["One ActionSpec", "compiles to both the PAN 2 caption and the robot trajectory"],
    ["Outcome-free captions", "a linter bans 30+ outcome words; PAN 2 schema validator"],
    ["Pre-push pose", "PAN 2 imagines only the contact-rich part"],
    ["Token bucket + cache", "fits Reactor’s rate limit; cached sha256 rollouts replay instantly"],
    ["Blind judge", "a different model family from the planner; never sees the caption"],
  ];
  S.push(`
  <section class="slide s5"><div class="bgfx"></div><div class="pad">
    ${kicker(5, "Architecture")}
    <h2 class="title split-words" style="--d:180">Built so every prediction is <em>falsifiable.</em></h2>
  </div>
  <div class="archwrap a blur" style="--d:500">${archSvg(DECK)}</div>
  <div class="eng">${eng.map(([b, s], i) => `<div class="card a" style="--d:${1300 + i * 140}"><div class="n">${i + 1}</div><div><b>${esc(b)}</b><span>${esc(s)}</span></div></div>`).join("")}</div>
  </section>`);

  // 6 — Why PAN 2
  S.push(`
  <section class="slide s6"><div class="bgfx"></div><div class="pad">
    ${kicker(6, "Why PAN 2 specifically")}
    <h2 class="title split-words" style="--d:180">Every plan becomes a <em>controlled experiment.</em></h2>
  </div>
  <div class="reasons">
    <div class="reason a left" style="--d:600"><div class="iconbox">${I("braces")}</div><div><h3>Structured, timed captions</h3><p>The scene block is <b>frozen per scene</b>. Only the action event changes between plans, so differences in the dream come from the action.</p></div></div>
    <div class="reason a left" style="--d:780"><div class="iconbox">${I("image")}</div><div><h3>First-frame conditioning</h3><p>Every dream starts from <b>the exact scene</b>: a digital-twin render, a webcam still, or a phone photo.</p></div></div>
    <div class="reason a left" style="--d:960"><div class="iconbox">${I("zap")}</div><div><h3>FastPAN2 speed</h3><p>A 5-second clip in <b>2.69 s</b> on 8×B300 (IFM’s figure). That makes <b>8 futures per decision</b> affordable.</p></div></div>
  </div>
  <div class="src a fade" style="--d:1300">PAN 2: LLM conceptual reasoner → 29B MMDiT · 1248×704 @ 24 fps · Apache-2.0 open weights</div>
  <div class="vid media a scale" style="--d:450">
    <video src="assets/video/sample_pan2.mp4" poster="assets/poster/sample_pan2.jpg" muted loop playsinline preload="auto" aria-label="Raw PAN 2 output"></video>
    <div class="hdr"><span class="lbl"><span class="o">Raw PAN 2 output</span> · unedited · 5 s</span><span class="chip lock">FastPAN2</span></div>
  </div>
  <div class="code card a" style="--d:1100"><span class="tagx frz">FROZEN PER SCENE</span><span class="k">"perspective_view"</span>: <span class="s">"Static elevated three-quarter view … fixed camera"</span>,
<span class="k">"subjects_lifecycle"</span>: <span class="s">[ robot paddle, red cup, green bottle, block tower, blue ball ]</span>,
<span class="k">"events"</span>: [ … { <span class="k">"time_range_sec"</span>: <span class="s">"0.6 to 1.4"</span>, <span class="k">"contained_actions"</span>: [
<span class="hl">  "&lt;|Subject1|&gt; pushes &lt;|Subject2|&gt; quickly and forcefully toward the camera"</span>] } … ]<span class="tagx var">ONLY THIS VARIES</span></div>
  </section>`);

  // 7 — Results
  let ri = 0;
  const row = (p) => {
    const i = ri++;
    const dl = 700 + i * 150;
    return `
      <div class="crow ${p.hero ? "hero" : ""} ${i === 0 ? "first" : ""}" title="${esc(p.name)}: ${p.correct}/${p.total}, Wilson 95% CI ${P(p.ci[0])}–${P(p.ci[1])}">
        <div class="nm"><b>${esc(p.label)}</b><span>${esc(p.sub)}</span></div>
        <div class="trk"><div class="bar" style="--w:${(p.accuracy * 100).toFixed(1)}%;--d:${dl}"></div><div class="ci" style="left:${(p.ci[0] * 100).toFixed(1)}%;width:${((p.ci[1] - p.ci[0]) * 100).toFixed(1)}%;--d:${dl}"></div></div>
        <div class="val"><b data-count="${p.accuracy}" data-fmt="pct" data-delay="${dl}">${P(p.accuracy)}</b><span>${p.correct}/${p.total}</span></div>
      </div>`;
  };
  const agreeTxt = (o) => (o.total ? `<span data-count="${o.correct}" data-delay="1100">${o.correct}</span><small>/${o.total}</small>` : `—<small> n=0</small>`);
  const sel = d.selection || { pan2: { success: 0, total: 0 }, photo_only: { success: 0, total: 0 } };
  S.push(`
  <section class="slide s7"><div class="bgfx"></div><div class="pad">
    ${kicker(7, "Results · live ledger")}
    <h2 class="title split-words" style="--d:180">${esc(d.headline)}</h2>
  </div>
  <div class="chart card a" style="--d:400">
    <div class="head"><span class="lbl">Predicting pass / fail before acting · scored against exact physics</span><span class="lbl">Wilson 95% CI</span></div>
    ${d.groups.map((g) => `<div class="grp">${esc(g.title)}</div><div class="rows">${g.rows.map(row).join("")}</div>`).join("")}
    <div class="axis"><div></div><div class="sc">${[0, 25, 50, 75, 100].map((v) => `<i style="left:${v}%">${v}%</i>`).join("")}</div><div></div></div>
    ${d.baseRate ? `<div class="note">Base rate: ${d.baseRate.correct} of ${d.baseRate.total} plans pass, so “always GO” is a strong baseline at this n. Intervals overlap.</div>` : ""}
  </div>
  <div class="tiles">
    <div class="tile card a right" style="--d:900">
      ${d.safetyStory ? `<div class="lbl">Safety · real failures let through</div>
      <div class="duo">
        <div><div class="k">PAN 2 GATE</div><div class="v"><span data-count="${d.safety.gate.let_through}" data-delay="1100">${d.safety.gate.let_through}</span><small>/${d.safety.real_failures}</small></div><div class="mbar"><i style="--w:${((d.safety.gate.let_through / Math.max(1, d.safety.real_failures)) * 100).toFixed(1)}%;--d:1100;background:var(--acc)"></i></div></div>
        <div><div class="k">PHOTO-ONLY</div><div class="v"><span data-count="${d.safety.photo_only.let_through}" data-delay="1250">${d.safety.photo_only.let_through}</span><small>/${d.safety.real_failures}</small></div><div class="mbar"><i style="--w:${((d.safety.photo_only.let_through / Math.max(1, d.safety.real_failures)) * 100).toFixed(1)}%;--d:1250;background:#71717a"></i></div></div>
      </div>
      <p>Gate blocked ${d.safety.gate.blocked}, asked a human on ${d.safety.gate.asked}. Price: asks on ${Math.round(d.safety.asked_rate * 100)}% of plans. GO precision ${d.safety.go_precision.pan2.correct}/${d.safety.go_precision.pan2.total}.</p>` : `<div class="lbl">Coverage · the gate abstains when unsure</div>
      <div class="duo">
        <div><div class="k">COMMITTED</div><div class="v"><span data-count="${d.coverage.committed}" data-delay="1100">${d.coverage.committed}</span><small>/${d.coverage.total}</small></div><div class="mbar"><i style="--w:${((d.coverage.committed / Math.max(1, d.coverage.total)) * 100).toFixed(1)}%;--d:1100;background:var(--acc)"></i></div></div>
        <div><div class="k">SENT TO ASK</div><div class="v"><span data-count="${d.coverage.asked}" data-delay="1250">${d.coverage.asked}</span><small>/${d.coverage.total}</small></div><div class="mbar"><i style="--w:${((d.coverage.asked / Math.max(1, d.coverage.total)) * 100).toFixed(1)}%;--d:1250;background:var(--ask)"></i></div></div>
      </div>
      <p>Seed agreement: right ${d.agree.correct}/${d.agree.total} when dreams agree, ${d.disagree.correct}/${d.disagree.total} when they don’t.</p>`}
    </div>
    <div class="tile card a right" style="--d:1050">
      <div class="lbl">Judge validity</div>
      <div class="bigrow"><div class="bign"><span data-count="${d.judge.correct}" data-delay="1300">${d.judge.correct}</span><small>/${d.judge.total}</small></div>${d.judge.field_total ? `<div class="side"><b>${d.judge.field_correct}/${d.judge.field_total}</b> outcome fields</div>` : ""}</div>
      <p>The blind judge watches the referee’s real clips. This is how often it matches exact physics.</p>
    </div>
    <div class="tile card a right" style="--d:1200">
      <div class="lbl">Selection success</div>
      <div class="bigrow"><div class="bign"><span data-count="${sel.pan2.success}" data-delay="1450">${sel.pan2.success}</span><small>/${sel.pan2.total}</small></div>${sel.pan2.abstained ? `<div class="side">abstained on <b>${sel.pan2.abstained}</b></div>` : ""}</div>
      <p>The plan it chose passed in reality. Photo-only: ${sel.photo_only.success}/${sel.photo_only.total}. Random pick: ${P(sel.random_expected ?? 0)} expected.</p>
    </div>
  </div>
  <div class="foot a fade" style="--d:1800"><span><b>${d.n}</b> graded plans · <b>${d.nRuns}</b> runs</span><span>confidently wrong: <b>${d.confidentlyWrong}</b></span><span class="${d.chainValid ? "ok" : "r"}">hash chain ${d.chainValid ? "verified ✓" : "INVALID"}</span><span>small n: read the counts, not the %</span><span>snapshot ${esc(d.snapshotStr)}</span></div>
  </section>`);

  // 8 — Breaks
  const ex = d.breaks.examples;
  S.push(`
  <section class="slide s8"><div class="bgfx"></div><div class="pad">
    ${kicker(8, "Where PAN 2 breaks")}
    <h2 class="title split-words" style="--d:180">Every miss is logged. <em>That’s a gift to IFM.</em></h2>
  </div>
  <div class="clips">
    ${ex.map((e, i) => `
    <div class="clip a" style="--d:${450 + i * 150}">
      <div class="media"><video src="assets/video/break_${e.key}.mp4" poster="assets/poster/break_${e.key}.jpg" muted loop playsinline preload="auto" aria-label="${esc(e.title)}"></video>
        <div class="hdr"><span class="lbl"><span class="o">Dream</span></span><span class="typ">${esc(e.type)}</span></div></div>
      <h3>${esc(e.title)}</h3><p>${esc(e.note)}</p><div class="ref">${esc(e.run)} · plan ${e.plan} · seed ${e.seed}</div>
    </div>`).join("")}
  </div>
  <div class="counts">
    <div class="card total a pop" style="--d:1200"><b data-count="${d.breaks.total}" data-delay="1250">${d.breaks.total}</b><span>flagged dreams<br>across ${d.breaks.runs} runs</span></div>
    ${d.breaks.types.slice(0, 4).map((t, i) => `<div class="card tc a" style="--d:${1350 + i * 120}"><b data-count="${t.count}" data-delay="${1400 + i * 120}">${t.count}</b><div class="ty">${esc(t.type)}</div><p>${esc((TYPE_INFO[t.type] || {}).desc || "")}</p></div>`).join("")}
  </div>
  <div class="gift a fade" style="--d:1900"><div class="iconbox">${I("database")}</div><div>Each one comes with its clip, caption and seed: <b>a ready-made, reproducible PAN 2 evaluation set.</b></div><code>GET /api/breaks</code></div>
  </section>`);

  // 9 — Impact
  S.push(`
  <section class="slide s9"><div class="bgfx"></div><div class="pad">
    ${kicker(9, "Impact & what’s next")}
    <h2 class="title split-words" style="--d:180">A preflight check for <em>anything you can’t undo.</em></h2>
  </div>
  <div class="who">
    <div class="card a left" style="--d:500"><div class="iconbox">${I("arm")}</div><div><h3>Robot teams</h3><p>GO / BLOCK / ASK before irreversible actions, with the evidence clip attached.</p></div></div>
    <div class="card a left" style="--d:650"><div class="iconbox">${I("ruler")}</div><div><h3>Sim-to-real evaluation</h3><p>Calibrated trust: know which scenes and actions a world model gets right.</p></div></div>
    <div class="card a left" style="--d:800"><div class="iconbox">${I("shield")}</div><div><h3>IFM evaluation & red-teaming</h3><p>A falsifiable harness and a growing gallery of PAN 2 failure modes.</p></div></div>
  </div>
  <div class="road card a right" style="--d:700">
    <div class="lbl">Roadmap</div>
    <ol>
      <li><i>1</i><div><b>SO-100 arm</b><span>Same ActionSpec, now as a joint trajectory on real hardware</span></div></li>
      <li><i>2</i><div><b>Closed-loop replanning</b><span>Feed <code>last_frame.png</code> back as the next first frame</span></div></li>
      <li><i>3</i><div><b>“Scrub the future”</b><span>Interactive previews on Reactor real-time serving</span></div></li>
      <li><i>4</i><div><b>Publish the Break Report</b><span>An open PAN 2 evaluation dataset</span></div></li>
    </ol>
  </div>
  <div class="sdk card a" style="--d:1200"><span class="lbl">PYTHON SDK</span><span class="kw">from</span> sdk.measure_twice <span class="kw">import</span> MeasureTwice
r = MeasureTwice().rehearse(layout, <span class="st">"Clear the red cup without knocking anything off the table"</span>)
r.verdicts   <span class="c"># GO / BLOCK / ASK for each plan, then .lock() and .act()</span></div>
  </section>`);

  // 10 — Close
  const mosaic = ["dream_A", "dream_B", "dream_C", "dream_D", "real_A", "real_B", "real_C", "real_D"];
  S.push(`
  <section class="slide s10">
    <div class="mosaic">${mosaic.map((m) => `<img src="assets/img/${m}.jpg" alt="">`).join("")}</div>
    <div class="shade"></div>
    <div class="center">
      <div class="a pop" style="--d:150">${MARK.replace("<svg ", '<svg class="mk" ')}</div>
      <h2 class="split-words" style="--d:300">Measure twice.<br><em>Act once.</em></h2>
      <div class="links a" style="--d:1100">
        <a href="https://github.com/vnmoorthy/measure-twice">${I("github")}github.com/vnmoorthy/measure-twice</a>
        <a href="https://vnmoorthy.github.io/measure-twice/">${I("globe")}vnmoorthy.github.io/measure-twice</a>
      </div>
      <div class="stack a" style="--d:1400">
        <span class="pill"><b>FastPAN2</b> × 8 futures</span><span class="pill"><b>Claude Opus 5.5</b> reasoner</span><span class="pill"><b>GPT-6.3-astra</b> blind judge</span>
        <span class="pill"><b>sha256</b> ledger</span><span class="pill"><b>MuJoCo</b> referee</span><span class="pill"><b>Blender</b> twin</span><span class="pill"><b>FastAPI · React</b></span>
      </div>
      <div class="thanks a fade" style="--d:1800">Thank you, IFM · FastVideo · Reactor · B.E.L.L.E Community</div>
    </div>
  </section>`);
  return S;
}

export function buildHtml(DECK, d) {
  const css = fs.readFileSync(path.join(DECK, "src", "deck.css"), "utf8");
  const js = fs.readFileSync(path.join(DECK, "src", "deck.js"), "utf8");
  const sc = script(d);
  const parts = slides(d, DECK).map((html, i) => html.replace('<section class="slide', `<section data-notes="${esc(notesFor(sc[i]))}" aria-label="Slide ${i + 1}: ${esc(sc[i].name)}" class="slide`));
  const out = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Measure Twice · Simulate twice. Act once.</title>
<meta name="description" content="A robot that rehearses every move in PAN 2, locks its predictions, and lets physics grade its imagination.">
<meta property="og:title" content="Measure Twice · Simulate twice. Act once.">
<meta property="og:image" content="assets/img/hero.png">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(MARK)}">
<style>${css}</style>
</head><body>
<div id="viewport"><div id="stage">
<div id="progress"></div>
${parts.join("\n")}
<div id="chrome"><div class="brand">${MARK}Measure Twice</div><div class="count" id="count"></div></div>
<div id="notes"></div>
<div id="hint">← → navigate · F fullscreen · N notes</div>
</div></div>
<script>${js}</script>
<!-- generated by deck/build.mjs from the metrics snapshot of ${d.snapshotStr}; do not edit by hand -->
</body></html>
`;
  fs.writeFileSync(path.join(DECK, "index.html"), out);
  return path.join(DECK, "index.html");
}
