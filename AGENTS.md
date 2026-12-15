# Agent rules for scdiary / tademehl.com

## Absolute

- Do not push to `origin main` or deploy production unless Tade explicitly asked in the current task.
- Do not change design, URLs, human-visible content, or access permissions unless explicitly requested.
- Do not put private diary, liquidity, admin, or edu bodies into repo artifacts, fixtures, logs, or committed screenshots. Counts and opaque hashes are fine.
- Prefer a feature branch + PR. Wait for approval before production.

## Before claiming done

1. Start the app if needed: `npm start` (or `PLAYWRIGHT_WEB_SERVER=1`).
2. Run **`npm test`** and fix failures.
3. If you touched public HTML/CSS/safe static pages covered by visual snaps, also run **`npm run test:visual`**.
4. If you claim production content integrity, run **`npm run test:integrity:prod`** (hits live `www.tademehl.com`, read-only).

Enforceable scripts (not optional prose):

| Script | What it checks |
|---|---|
| `npm test` | Smoke + machine-readable + content integrity (local) + auth boundaries |
| `npm run test:smoke` | Route status/titles/redirects |
| `npm run test:machine` | Plain-text contracts |
| `npm run test:integrity` | Counts/hashes correspondence (local shape; floors when prod) |
| `npm run test:auth` | Unauthenticated gates only |
| `npm run test:visual` | Safe public snapshots |
| `npm run test:lint` | ESLint on `tests/` and `scripts/` only |

## Stack

Node, Express, EJS, Vercel. No unnecessary frameworks.
