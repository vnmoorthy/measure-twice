// Import real recordings from a running backend into public/demo/ for the static demo build.
//
//   node scripts/import-runs.ts                      # all scored runs from http://localhost:8000
//   node scripts/import-runs.ts r_abc123 r_def456    # specific runs
//   BACKEND=http://host:8000 node scripts/import-runs.ts
//   node scripts/import-runs.ts --max-ledger 12      # cap ledger entries (and their media)
//   node scripts/import-runs.ts --merge              # keep previously imported runs/media, add new ones
//
// Writes public/demo/index.json, public/demo/runs/<id>.json (= GET /api/runs/{id}/export) and copies
// every referenced /media/... file to public/demo/media/... (the demo API maps /media/x → demo/media/x).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND = (process.env.BACKEND ?? "http://localhost:8000").replace(/\/$/, "");
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "demo");
const args = process.argv.slice(2);
let maxLedger = Infinity;
let merge = false;
const ids: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--max-ledger") maxLedger = Number(args[++i]);
  else if (args[i] === "--merge") merge = true;
  else ids.push(args[i]);
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(BACKEND + path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

function collectMedia(v: unknown, into: Set<string>) {
  if (typeof v === "string") {
    if (v.startsWith("/media/")) into.add(v.split("?")[0]);
  } else if (Array.isArray(v)) v.forEach((x) => collectMedia(x, into));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => collectMedia(x, into));
}

type RunItem = { id: string; status: string; objective: string; first_frame_url: string };

const runs = await get<RunItem[]>("/api/runs");
const chosen = ids.length ? runs.filter((r) => ids.includes(r.id)) : runs.filter((r) => r.status === "scored");
if (!chosen.length) {
  console.error("No scored runs found. Pass run ids explicitly.");
  process.exit(1);
}

const indexRuns: { id: string; objective: string; first_frame_url: string; n: number }[] = [];
if (merge && existsSync(join(root, "index.json"))) {
  const prev = JSON.parse(readFileSync(join(root, "index.json"), "utf8")) as { runs: { id: string; objective: string; first_frame_url: string }[] };
  for (const r of prev.runs) {
    if (chosen.some((c) => c.id === r.id) || !existsSync(join(root, "runs", `${r.id}.json`))) continue;
    const rec = JSON.parse(readFileSync(join(root, "runs", `${r.id}.json`), "utf8")) as { events: unknown[] };
    indexRuns.push({ ...r, n: rec.events?.length ?? 0 });
  }
} else {
  rmSync(join(root, "runs"), { recursive: true, force: true });
  rmSync(join(root, "media"), { recursive: true, force: true });
}
mkdirSync(join(root, "runs"), { recursive: true });

const media = new Set<string>();
for (const r of chosen) {
  const exp = await get<{ run: unknown; events: unknown[] }>(`/api/runs/${r.id}/export`);
  writeFileSync(join(root, "runs", `${r.id}.json`), JSON.stringify(exp));
  collectMedia(exp, media);
  indexRuns.push({ id: r.id, objective: r.objective, first_frame_url: r.first_frame_url, n: exp.events.length });
  console.log(`run ${r.id}: ${exp.events.length} events`);
}
// runs with a full event timeline first (they replay most faithfully)
indexRuns.sort((a, b) => b.n - a.n);

const [ledger, metrics, breaks, presets] = await Promise.all([
  get<{ chain_valid: boolean; entries: unknown[] }>("/api/ledger"),
  get<unknown>("/api/metrics"),
  get<unknown[]>("/api/breaks"),
  get<unknown[]>("/api/presets"),
]);
ledger.entries = ledger.entries.slice(0, maxLedger);
collectMedia(ledger, media);
collectMedia(breaks, media);

let bytes = 0;
for (const m of media) {
  const dest = join(root, m.slice(1)); // /media/x → demo/media/x
  if (existsSync(dest)) continue;
  mkdirSync(dirname(dest), { recursive: true });
  const res = await fetch(BACKEND + m);
  if (!res.ok) {
    console.warn(`  skip ${m} (${res.status})`);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  bytes += buf.length;
  writeFileSync(dest, buf);
}

writeFileSync(join(root, "index.json"), JSON.stringify({ runs: indexRuns.map(({ n: _n, ...r }) => r), ledger, metrics, breaks, presets }, null, 1));
console.log(`imported ${indexRuns.length} runs, ${ledger.entries.length} ledger entries, ${media.size} media files (${(bytes / 1e6).toFixed(1)} MB) → ${root}`);
