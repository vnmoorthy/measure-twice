// Loads the API snapshots (metrics.json, ledger.json, breaks.json) and derives every
// number the deck shows. Nothing is hard-coded: if the ledger changes, the slides change.
// The metrics schema has evolved during the hackathon, so predictors are matched by name
// pattern and anything unrecognised is still shown verbatim.
import fs from "node:fs";
import path from "node:path";
import { BREAK_EXAMPLES } from "./assets.mjs";

const API = process.env.MT_API || "http://localhost:8000";
const HERO_RUN = "r_492862fa45";

export async function fetchSnapshots(DECK, { offline = false } = {}) {
  if (offline) return { fetched: false, reason: "--offline" };
  const out = {};
  try {
    for (const name of ["metrics", "ledger", "breaks"]) {
      const res = await fetch(`${API}/api/${name}`, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      out[name] = await res.text();
      JSON.parse(out[name]); // never write a broken snapshot
    }
  } catch (e) {
    return { fetched: false, reason: String(e.message || e) };
  }
  for (const [name, body] of Object.entries(out)) fs.writeFileSync(path.join(DECK, `${name}.json`), body);
  return { fetched: true };
}

const pctStr = (x) => `${Math.round(x * 100)}%`;
const frac = (o) => `${o.correct ?? o.success}/${o.total}`;
const acc = (o) => (o && o.total ? (o.correct ?? o.success) / o.total : 0);

// name pattern → display label, sub-label, role
const RULES = [
  { re: /PAN ?2.*(gated|2 seeds)/i, label: "PAN 2 + judge, gated", sub: "commits only when both seeds agree", role: "gated", hero: true },
  { re: /PAN ?2.*1 seed/i, label: "PAN 2 + judge, one dream", sub: "a single seed, no consensus", role: "single", hero: true },
  { re: /photo.*(committed|same)/i, label: "Photo-only VLM", sub: "same judge, no world model", role: "photoCommitted" },
  { re: /photo/i, label: "Photo-only VLM", sub: "same judge, no world model", role: "photo" },
  { re: /always go/i, label: "Always say GO", sub: "never predicts a failure", role: "alwaysGo" },
  { re: /majority/i, label: "Majority class", sub: /oracle/i, role: "majority" },
  { re: /random|coin/i, label: "Coin flip", sub: "expected value", role: "random" },
];

function describe(p) {
  const rule = RULES.find((r) => r.re.test(p.name));
  const scopeCommitted = /committed/i.test(p.name);
  if (!rule) return { ...p, label: p.name, sub: "", role: "other", hero: /PAN ?2/i.test(p.name), scope: scopeCommitted ? "committed" : "all" };
  let sub = rule.sub;
  if (sub instanceof RegExp) sub = sub.test(p.name) ? "an oracle that knows the base rate" : "always guesses the commonest outcome";
  return { ...p, label: rule.label, sub, role: rule.role, hero: !!rule.hero, scope: scopeCommitted || rule.role === "gated" ? "committed" : "all" };
}

export function loadData(DECK) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(DECK, f), "utf8"));
  const metrics = read("metrics.json");
  const ledger = read("ledger.json");
  const breaks = read("breaks.json");
  const snapshotAt = fs.statSync(path.join(DECK, "metrics.json")).mtime;

  const all = metrics.predictors.map(describe);
  const by = (role) => all.find((p) => p.role === role);
  const gated = by("gated");
  const single = by("single");
  const photo = by("photoCommitted") || by("photo");
  const photoAll = by("photo") || photo;
  const majority = by("majority") || by("alwaysGo");
  const n = metrics.n_plans_scored;
  const coverage = metrics.coverage || { committed: gated ? gated.total : 0, total: n };
  coverage.asked = coverage.asked ?? coverage.total - coverage.committed;

  // Groups for the chart: plans the gate committed to vs all plans.
  const groups = [];
  const committed = all.filter((p) => p.scope === "committed");
  const allPlans = all.filter((p) => p.scope === "all");
  if (committed.length) groups.push({ title: `On the ${coverage.committed} plans the gate committed to`, rows: committed });
  if (allPlans.length) groups.push({ title: `On all ${n} graded plans`, rows: allPlans });
  // Keep the chart to 6 rows: drop the oracle first if we must.
  let rowsLeft = 6;
  for (const g of groups) { g.rows = g.rows.slice(0, rowsLeft); rowsLeft -= g.rows.length; }

  const agree = metrics.consensus?.agree || { correct: 0, total: 0 };
  const disagree = metrics.consensus?.disagree || { correct: 0, total: 0 };
  const consensusContrast = agree.total >= 5 && disagree.total >= 3 && acc(agree) - acc(disagree) >= 0.2;
  const consensusStory = consensusContrast && acc(agree) >= 0.8;
  const gatedBeatsPhoto = gated && photo && gated.total >= 3 && acc(gated) > acc(photo);
  const gatedBeatsBase = gatedBeatsPhoto && acc(gated) >= acc(majority);
  const singleBeatsBaselines = single && acc(single) > Math.max(acc(photoAll), acc(majority));

  const safety = metrics.safety || null;
  const safetyStory = safety && safety.real_failures >= 3 && safety.gate.let_through < safety.photo_only.let_through;
  let headline = "The scoreboard, unfiltered";
  if (safetyStory) headline = `Of ${safety.real_failures} real failures, the PAN 2 gate let ${safety.gate.let_through} through. Photo-only let ${safety.photo_only.let_through}.`;
  else if (consensusStory) headline = "When both dreams agree, trust them. When they don’t, ask.";
  else if (gatedBeatsBase) headline = `When PAN 2 commits, it’s right ${frac(gated)}. When it’s unsure, it asks.`;
  else if (gatedBeatsPhoto) headline = `On the same plans, the gate beats photo-only: ${frac(gated)} vs ${frac(photo)}`;
  const baseRate = majority ? { correct: majority.correct, total: majority.total } : null;

  // Break report: always show the four known types (a zero is information too).
  const byType = {};
  for (const b of breaks) byType[b.type] = (byType[b.type] || 0) + 1;
  const typeOrder = ["physics_break", "skipped_action", "wrong_outcome", "confidently_wrong"];
  const breakTypes = [...typeOrder, ...Object.keys(byType).filter((t) => !typeOrder.includes(t))].slice(0, 4)
    .map((t) => ({ type: t, count: byType[t] || 0 }));
  const breakRuns = new Set(breaks.map((b) => b.run_id)).size;
  const examples = BREAK_EXAMPLES.map((ex) => {
    const live = breaks.find((b) => b.run_id === ex.run && b.plan_id === ex.plan && b.seed === ex.seed);
    return { ...ex, type: live?.type || ex.type };
  });

  // The hero run on the demo slide: live ledger if present, else the vendored snapshot.
  const hero = ledger.entries.find((e) => e.run_id === HERO_RUN) || read("hero-run.json");
  const heroPlans = hero.plans;
  const heroCommittedPlans = heroPlans.filter((p) => p.verdict === "GO" || p.verdict === "BLOCK");
  const heroCommitted = { correct: heroCommittedPlans.filter((p) => p.correct).length, total: heroCommittedPlans.length };

  return {
    snapshotAt,
    snapshotStr: snapshotAt.toISOString().replace("T", " ").slice(0, 16) + " UTC",
    n, nRuns: metrics.n_runs, coverage,
    predictors: all, groups, gated, single, photo, photoAll, majority,
    agree, disagree, consensusStory, consensusContrast, gatedBeatsPhoto, singleBeatsBaselines, baseRate,
    judge: metrics.judge_validity,
    selection: metrics.selection,
    confidentlyWrong: metrics.confidently_wrong,
    chainValid: ledger.chain_valid,
    ledgerRuns: ledger.entries.length,
    headline, safety, safetyStory,
    breaks: { total: breaks.length, runs: breakRuns, types: breakTypes, examples },
    hero: { runId: HERO_RUN, hash: hero.hash, short: hero.hash.slice(0, 12), plans: heroPlans, committed: heroCommitted },
    fmt: { pct: pctStr, frac },
    acc,
  };
}

export const TYPE_INFO = {
  physics_break: { desc: "objects appear, vanish, morph, or move with no contact" },
  skipped_action: { desc: "the push never happens, or comes from the wrong side" },
  wrong_outcome: { desc: "a dream called the wrong result, on a plan the gate sent to ASK" },
  confidently_wrong: { desc: "both seeds agreed, the gate committed, and physics disagreed" },
};
