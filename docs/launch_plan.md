# Launch plan: from "built" to college-ready, trustworthy and sellable

Written 7 December 2026 from a status check of the repo. The owner approved everything that does not need an account the same day ("do everything you need to do in the list"); the status column records the result.

**Status at the end of 7 December 2026:** everything Claude can do is done. What is left needs the owner (accounts, licence, posting two issue drafts), the supervisor (`docs/supervisor_questions.md`) or real users. Checks: backend 624 tests passed (WSL, Python 3.11), website 167 tests, lint, format and build clean, automated browser QA 88 of 88, `pip-audit` and `npm audit` (shipped packages) clean. Details of every change: `docs/decisions.md`, "Launch work — 7 December 2026".

Who does it: **C** = Claude, **O** = owner, **S** = supervisor.

## A. Save the work and make it safe (first)

| # | Change | Who | Status |
|---|---|---|---|
| A1 | Commit and push the ~84 uncommitted files (v1.1 and the redesign exist only on this laptop) | C | Done |
| A2 | First GitHub Actions run; fix anything it finds | C | Done (checked after each push) |
| A3 | A Linux test setup in WSL (Python 3.11 via uv), because Windows now blocks numpy | C | Done (`~/sd-venv` in WSL Ubuntu) |
| A4 | Add a LICENSE file (see E3 for the choice) | O decides, C adds | **Waiting for O** |
| A5 | Clear the Starlette/httpx test-client deprecation warning | C | Done (filtered in `pyproject.toml`) |

## B. Make the results trustworthy

| # | Change | Who | Status |
|---|---|---|---|
| B1 | **Too many people flagged.** Review the thresholds, rerun the simulation and proxy evaluation, update the docs. No tuning to DASS. | C proposes, O/S approve | Done: correlation rules need 90% certainty (bfi 24.5% → 5.9%, DASS 45.9% → 11.3%). **S to confirm 0.90** (question 1) |
| B2 | Close the open methods decisions: fsQCA 0.5 crossover, fsQCA chip, [VERIFY] 16, 17, 20, robustness "unstable" rule, DASS licence | S decides; C prepares a question list | Question list ready: `docs/supervisor_questions.md`. **Waiting for S** |
| B3 | Owner marks [VERIFY] 6, 13, 18, 19 as confirmed in `verification_log.md` | O | **Waiting for O** |
| B4 | State the known limitations in the README and on the website | C | Done (README, Help page, report limitations) |
| B5 | Report the factor_analyzer `phi_` ordering bug (new) and comment on issue #151 | C drafts, O posts | Drafts with a runnable repro: `docs/upstream_issues.md`. **O to post** |

## C. Make it work online reliably (Stage 15)

| # | Change | Who | Status |
|---|---|---|---|
| C1 | Render config, Python 3.11 pin, health check; Vercel config; `VITE_API_URL`, `ALLOWED_ORIGINS` | C; O creates the accounts | Done: `render.yaml`, `frontend/vercel.json`, `docs/deploy.md`. **O: accounts, then follow `docs/deploy.md`** |
| C2 | Memory on Render's 512 MB | O decides plan, C sets limit | Done: 25,000 rows on the free plan (peak 336 MB; 50,000 rows peak 468 MB, measured on Linux) |
| C3 | Request limit too low for a class on one Wi-Fi | C | Done: 60 analyses per minute per address; reading is not counted |
| C4 | Cold start: the free server sleeps | O decides | **O** (paid plan keeps it awake; check Render's prices) |
| C5 | Split the 585 KB Results bundle | C | Done (largest file now the 416 KB chart library, cached separately) |
| C6 | Uptime monitor | C sets up, O creates a free account | Steps in `docs/deploy.md`. **After deploy** |
| C7 | Optional custom domain | O buys, C configures | Steps in `docs/deploy.md`. **Optional** |

## D. Make it usable for real colleges

| # | Change | Who | Status |
|---|---|---|---|
| D1 | Accept Excel files (`openpyxl`, owner approval) | O approves, C builds | Done |
| D2 | Flags CSV: guard against spreadsheet formula injection | C | Done |
| D3 | "How to read your results" help page and an example report | C | Done (Help page; `docs/example_report_bfi.html`) |
| D4 | Full QA checklist, laptop and phone width, automated | C | Done locally (88/88, `frontend/scripts/qa_browser.mjs`). **Rerun on the live site after deploy** |
| D5 | Accessibility pass | C | Done (axe WCAG 2.1 AA, 3 problems fixed) |
| D6 | Pilot: one real course-feedback export and 3–5 real users | S/O arrange; C runs and fixes | **After deploy** |
| D7 | README: live link, screenshots, results from `results/`, demo video | C | Done except the live link and a demo video (both after deploy) |

## E. Trust and legal (needed before selling)

| # | Change | Who | Status |
|---|---|---|---|
| E1 | Privacy policy and terms of use (DPDP Act; nothing stored; server location), checked by someone qualified | C drafts, O/S review | Pages live in the website. **Review by someone qualified** (question 7) |
| E2 | Dataset credits in the app | C | Done (Credits page) |
| E3 | Licence choice. factor_analyzer is GPL-2.0 and pingouin GPL-3.0: a hosted service is fine; selling installable copies brings GPL duties. Recommended: MIT for this code, sell the hosted service and support | O decides | **Waiting for O** |
| E4 | Security: pip-audit and npm audit in CI, upload-parsing review | C | Done (pillow and opentelemetry upgraded; Excel zip-bomb guard; rate-limit memory fix) |

## F. Selling (outside the current blueprint; needs O and S)

| # | Change | Who |
|---|---|---|
| F1 | Business model. Recommended: free public tool, paid plan for institutions (hosting, support, workshops). Build payment features only once a college wants to pay | O decides |
| F2 | If SaaS later: accounts, saved projects (breaks "nothing stored"), payments, per-course batch reports, institution dashboard. All are BLUEPRINT §1.2 v2 items | S approves scope; weeks of work |
| F3 | JOSS paper after early January 2027 (licence, ~3 months of work, AI-assisted development policy) | O and S |

## Order

A → B → C → D → E. F only after real users exist.
