# Launch plan: from "built" to college-ready, trustworthy and sellable

Written 7 December 2026 from a status check of the repo. Nothing here is started until the owner says so.

Status on 7 December 2026: Stages 1–14, 10A and 10B are done, and v1.1 (BLUEPRINT §14) is built. Stages 15 (deploy) and 16 (final review) are left. Website: 160/160 Vitest, build, eslint and prettier clean; backend ruff clean. The backend tests could not run on this laptop because Windows Application Control blocks a numpy file (`_sfc64`); the last recorded run was 591 passed (11 November 2026).

Who does it: **C** = Claude, **O** = owner, **S** = supervisor.

## A. Save the work and make it safe (first)

| # | Change | Who |
|---|---|---|
| A1 | Commit and push the ~84 uncommitted files (v1.1 and the redesign exist only on this laptop) | C, after O says "commit push" |
| A2 | First GitHub Actions run; fix anything it finds | C |
| A3 | A Linux test setup in WSL (Python 3.11 via uv), because Windows now blocks numpy | C, needs O's permission to install uv |
| A4 | Add a LICENSE file (see E3 for the choice) | O decides, C adds |
| A5 | Clear the Starlette/httpx test-client deprecation warning | C |

## B. Make the results trustworthy

| # | Change | Who |
|---|---|---|
| B1 | **Too many people flagged.** On DASS the default rule flags 46.3% of respondents, with precision 0.135 against a base rate of 0.131. In the simulation (random responding, 5%), flag precision is 0.174. Even-odd and synonyms each flag about 23% on DASS. Review their thresholds from the published literature (the even-odd review postponed in Stage 7), consider "flagged by 2+ rules" as the headline, rerun the simulation and proxy evaluation, and update the docs. No tuning to DASS. | C proposes with sources, O/S approve |
| B2 | Close the open methods decisions: fsQCA 0.5 crossover (28% of bfi at exactly 0.5), fsQCA chip in the verdict band, [VERIFY] 16, 17, 20, robustness "unstable" rule, DASS licence | S decides; C prepares a one-page question list |
| B3 | Owner marks [VERIFY] 6, 13, 18, 19 as confirmed in `verification_log.md` | O (C fills the rows) |
| B4 | State the known limitations in the README and on the website: composite weak against straightlining, item order affects longstring, DASS agreement near chance | C |
| B5 | Report the factor_analyzer `phi_` ordering bug (new) and add a confirming comment on issue #151 (communalities, already reported) | C drafts, O posts |

## C. Make it work online reliably (Stage 15)

| # | Change | Who |
|---|---|---|
| C1 | Render config (`render.yaml`), Python 3.11 pin, health check; Vercel config; `VITE_API_URL`, `ALLOWED_ORIGINS` | C; O creates the accounts |
| C2 | Memory: the 50,000-row peak is 491 MB against 512 MB on Render's free plan. Lower the row limit on the free plan, or use a paid plan | O decides plan, C sets limit |
| C3 | Request limit: 20 per minute per address is too low for a class on one college Wi-Fi. Raise it and count only analyses | C |
| C4 | Cold start: the free server sleeps. For real daily use, a paid plan (price to be confirmed) | O decides |
| C5 | Split the 585 KB Results bundle so phones load faster | C |
| C6 | Uptime monitor so we know when it is down (no error tool that could capture survey data) | C sets up, O creates a free account |
| C7 | Optional custom domain | O buys, C configures |

## D. Make it usable for real colleges

| # | Change | Who |
|---|---|---|
| D1 | Accept Excel files: Microsoft Forms downloads `.xlsx`, which is rejected today. Needs `openpyxl` (new dependency, owner approval) | O approves, C builds |
| D2 | Flagged-respondents CSV: guard against spreadsheet formula injection (cells starting with = + - @) | C |
| D3 | A "How to read your results" help page and an example report | C |
| D4 | Full QA checklist on the live site, laptop and phone width, automated | C |
| D5 | Accessibility pass (keyboard, contrast, screen-reader labels) | C |
| D6 | Pilot: one real course-feedback export from the college (with permission, anonymised) and 3–5 real users | S/O arrange; C runs and fixes |
| D7 | README: live link, screenshots, results copied from `results/`, 2-minute demo video | C |

## E. Trust and legal (needed before selling)

| # | Change | Who |
|---|---|---|
| E1 | Privacy policy and terms of use pages (India's DPDP Act; nothing stored; where the server runs). Have them checked by someone qualified | C drafts, O/S review |
| E2 | Show dataset credits in the app (course_feedback is CC BY 4.0; check bfi/psych terms) | C |
| E3 | Licence choice. factor_analyzer is GPL-2.0 and pingouin is GPL-3.0. A hosted service is fine; selling installable copies brings GPL duties. Recommended: open source (MIT) code and sell the hosted service and support | O decides |
| E4 | Security pass: dependency vulnerability scans (pip-audit, npm audit) in CI, upload-parsing review | C |

## F. Selling (outside the current blueprint; needs O and S)

| # | Change | Who |
|---|---|---|
| F1 | Business model. Recommended: free public tool, paid plan for institutions (hosting, support, workshops). Build payment features only once a college wants to pay | O decides |
| F2 | If SaaS later: accounts, saved projects (breaks "nothing stored"), payments, per-course batch reports, institution dashboard. All are BLUEPRINT §1.2 v2 items | S approves scope; weeks of work |
| F3 | JOSS paper after early January 2027 (licence, ~3 months of work, AI-assisted development policy) | O and S |

## Order

A → B → C → D → E. F only after real users exist.
