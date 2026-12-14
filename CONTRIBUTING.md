# Contributing to Measure Twice

Thanks for wanting to make world models more accountable. 🛠️

## Ground rules
1. **Never fudge a number.** Every metric in the UI, README and deck is computed from the hash-chained ledger. PRs that hand-edit results will be closed.
2. **Outcome-free captions.** Anything that compiles PAN 2 captions must pass `reasoner/caption.py::lint` (no result words) and `validate` (PAN 2 schema).
3. **Lock before act.** `/act` must stay impossible until predictions are hash-locked.

## Dev setup
```bash
cp .env.example .env            # REACTOR_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY
cd backend && uv sync && uv run uvicorn app.api:app --reload --port 8000
cd frontend && pnpm install && pnpm dev     # http://localhost:5173
python3 scripts/e2e.py edge-of-glory        # headless end-to-end check
```
No API keys? `cd frontend && pnpm dev:demo` runs the full UI against recorded real runs.

## Good first contributions
- **New actuators** — an SO-100 / LeRobot driver that turns an `ActionSpec` into joint trajectories (`backend/app/twin/`).
- **New scene objects** — add a kind to `core/models.py`, the MuJoCo builder in `twin/referee.py` and the Blender builder in `twin/blender_twin.py` (keep geometry identical).
- **Break Report → dataset** — export misses as an evaluation set for world-model researchers.
- **More baselines** — e.g. a text-only LLM prior, a second world model, a learned dynamics model.

## Pull requests
- One concern per PR, with a short "how I verified it" section (screenshots for UI, `scripts/e2e.py` output for backend).
- Keep the frontend `pnpm build` clean (zero TypeScript errors).
