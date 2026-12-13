#!/usr/bin/env node
// Measure Twice deck builder.
//
//   node build.mjs              fetch fresh metrics/ledger/breaks from the backend (falls back to
//                               the existing *.json snapshots), then build index.html,
//                               Measure-Twice.pptx and STORYBOARD.md
//   node build.mjs --offline    build from the existing snapshots only
//   node build.mjs --pdf        also export Measure-Twice.pdf from index.html?print (headless Chrome)
//   node build.mjs --no-pptx    skip the PowerPoint build
//
// Equivalent manual refresh:
//   curl -s localhost:8000/api/metrics > metrics.json
//   curl -s localhost:8000/api/ledger  > ledger.json
//   curl -s localhost:8000/api/breaks  > breaks.json
//   node build.mjs --offline
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { prepareAssets } from "./src/assets.mjs";
import { fetchSnapshots, loadData } from "./src/data.mjs";
import { buildHtml } from "./src/html.mjs";
import { buildStoryboard } from "./src/storyboard.mjs";

const DECK = path.dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));

const snap = await fetchSnapshots(DECK, { offline: args.has("--offline") });
console.log(snap.fetched ? "• fetched fresh snapshots from the backend" : `• using existing snapshots (${snap.reason})`);

prepareAssets(DECK);
console.log("• assets ready in deck/assets/");

const d = loadData(DECK);
console.log(`• data: ${d.n} plans / ${d.nRuns} runs · gated ${d.fmt.frac(d.gated)} · single ${d.fmt.frac(d.single)} · photo ${d.fmt.frac(d.photo)} · majority ${d.fmt.frac(d.majority)} · agree ${d.fmt.frac(d.agree)} · disagree ${d.fmt.frac(d.disagree)} · judge ${d.fmt.frac(d.judge)} · breaks ${d.breaks.total}`);
console.log(`• results headline: ${d.headline}`);

console.log("• wrote " + path.relative(DECK, buildHtml(DECK, d)));
console.log("• wrote " + path.relative(DECK, buildStoryboard(DECK, d)));

if (!args.has("--no-pptx")) {
  const { buildPptx } = await import("./src/pptx.mjs");
  console.log("• wrote " + path.relative(DECK, await buildPptx(DECK, d)));
}

if (args.has("--pdf")) {
  const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const out = path.join(DECK, "Measure-Twice.pdf");
  const url = "file://" + path.join(DECK, "index.html") + "?print";
  execFileSync(chrome, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--hide-scrollbars",
    "--virtual-time-budget=4000", `--print-to-pdf=${out}`, url], { stdio: "ignore" });
  console.log("• wrote Measure-Twice.pdf (" + Math.round(fs.statSync(out).size / 1024) + " KB)");
}
