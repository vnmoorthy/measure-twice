# Security Policy

- **Never commit API keys.** `.env` is git-ignored; use `.env.example` as the template. Keys are only ever used server-side.
- The backend serves only `scenes/`, `cache/` and `runs/` under `/media`; the ledger database is never exposed.
- Report vulnerabilities via **GitHub → Security → Report a vulnerability** (private advisory). Please don't open public issues for security problems.
