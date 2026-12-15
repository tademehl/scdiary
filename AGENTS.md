# Agent rules for scdiary / tademehl.com

## Absolute

- Do not push to `origin main` or deploy production unless Tade explicitly asked in the current task.
- Do not change design, URLs, human-visible content, or access permissions unless explicitly requested.
- Do not put private diary, liquidity, admin, or edu bodies into repo artifacts, fixtures, logs, or committed screenshots. Counts and opaque hashes are fine.
- Prefer a feature branch + PR. Wait for approval before production.

## Before claiming done (single entrypoint)

1. Start the app if needed: `npm start` (or rely on `PLAYWRIGHT_WEB_SERVER=1`).
2. Run **`npm run test:all`** and fix failures. This is the required quality gate (lint + full Playwright including visual).
3. Optional focused suites while iterating: `npm test` (non-visual), `npm run test:visual`, `npm run test:integrity:prod`.
4. GitHub Actions workflow **`verify`** (`.github/workflows/verify.yml`) runs the same gate on pull requests — keep it green. It does **not** run `test:integrity:prod` (needs live www).

| Script | What it checks |
|---|---|
| **`npm run test:all`** | **Required gate:** ESLint (`tests/`+`scripts/`) + all Playwright suites |
| `npm test` | Fast non-visual suite (smoke, machine, AI access, integrity, auth, dead-code guards) |
| `npm run test:smoke` | Route status/titles/redirects |
| `npm run test:machine` | Plain-text + AI accessibility contracts |
| `npm run test:integrity` | Counts/hashes correspondence (local shape; floors when prod) |
| `npm run test:integrity:prod` | Live www floors vs Phase 1 freeze (read-only) |
| `npm run test:auth` | Unauthenticated gates only |
| `npm run test:visual` | Safe public snapshots |
| `npm run test:lint` | ESLint on `tests/` and `scripts/` only |
| `npm run baseline:perf` | TTFB/size sampler |

## Stack

Node, Express, EJS, Vercel. No unnecessary frameworks.
