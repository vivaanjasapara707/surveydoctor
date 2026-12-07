# Deploying SurveyDoctor

The analysis server (API) runs on **Render** and the website on **Vercel**. Both deploy from the GitHub repository, and both have free plans. Everything they need is already in the repository: `render.yaml` for Render and `frontend/vercel.json` for Vercel. Allow about 30 minutes the first time.

You need: the GitHub account that owns the repository, and a Render and a Vercel account (sign up for both with that GitHub account).

## 1. The API on Render

1. In Render, choose **New → Blueprint**, and connect the `surveydoctor` repository. Render reads `render.yaml` and proposes one web service, `surveydoctor-api` (free plan, Singapore).
2. Render asks for `ALLOWED_ORIGINS`. The website's address is not known yet: enter `https://example.invalid` for now (step 3 replaces it).
3. Choose **Apply**. The first build takes a few minutes.
4. Open the service's address followed by `/api/health`, for example `https://surveydoctor-api.onrender.com/api/health`. It should show `{"status":"ok", … "max_rows":25000, …}`. Note the address without `/api/health`: this is the **API address**.

What `render.yaml` sets, and why:

| Setting | Value | Why |
|---|---|---|
| Region | Singapore | Closest Render region to India. The website's Privacy page names it: if you change the region, change `frontend/src/screens/InfoPages.tsx` too. |
| `MAX_ROWS` | 25000 | An analysis of 25,000 rows peaks at about 336 MB, and 50,000 at 468 MB (`scripts/stress_test.py` on Linux, 7 December 2026). The free plan has 512 MB. |
| `ANALYSIS_CONCURRENCY` | 1 | Two large analyses at once could run out of memory. Others wait a few seconds. |
| `RATE_LIMIT_PER_MINUTE` | 60 | Per address. A whole class on one college Wi-Fi shares one address, so it is generous. |
| `PYTHON_VERSION` | 3.11 | The version the tests run on. |

## 2. The website on Vercel

1. In Vercel, choose **Add New → Project** and import the same repository.
2. Set **Root Directory** to `frontend`. Vercel then reads `frontend/vercel.json` (Vite, `npm ci`, `npm run build`, output `dist`).
3. Under **Environment Variables**, add `VITE_API_URL` with the API address from step 1.4 (with `https://`, without a `/` at the end).
4. Choose **Deploy**. Note the website's address, for example `https://surveydoctor.vercel.app`.

`vercel.json` also sends security headers with every page, including a Content Security Policy that allows the page to call only its own address and `https://*.onrender.com`. If the API later gets its own domain, add that domain to `connect-src` in `frontend/vercel.json`.

## 3. Connect the two

1. In Render, open `surveydoctor-api` → **Environment**, and set `ALLOWED_ORIGINS` to the website's address (exactly as the browser shows it, with `https://`, without a `/` at the end). For more than one address, separate them with commas. Save: Render restarts the service.
2. Open the website and choose **Try with sample data**. The first request after a quiet spell takes up to a minute while the free server wakes up; the website says so. The sample should load and **Run checks** should show the results.

If the website says it cannot reach the server: check that `ALLOWED_ORIGINS` matches the website's address exactly, and that `VITE_API_URL` matches the API address (a change to `VITE_API_URL` needs a new deployment in Vercel: **Deployments → … → Redeploy**).

## 4. Check the live site

1. **Automated QA** against the live site, from `frontend/` (see the top of the script for axe-core):
   ```bash
   QA_SITE=https://surveydoctor.vercel.app/ AXE_CORE=<path>/axe.min.js node scripts/qa_browser.mjs
   ```
   (In PowerShell: `$env:QA_SITE = "https://…/"` and `$env:AXE_CORE = "…"` on separate lines first.) The first check can be slow while the server wakes up.
2. **The rate limit counts each visitor separately.** Behind Render's proxy, the API takes the client's address from the last entry of `X-Forwarded-For` unless `CLIENT_IP_HEADER` names a better header. To check it:
   1. In Render, set `RATE_LIMIT_PER_MINUTE` to `3` and save.
   2. From the laptop, send four requests within a minute (from the repository root):
      ```bash
      curl -s -o /dev/null -w "%{http_code}\n" -F "file=@backend/tests/fixtures/google_forms_sample.csv" https://<API address>/api/inspect
      ```
      The first three print `200` and the fourth `429`.
   3. Within that minute, on a phone using **mobile data** (not the same Wi-Fi), open the website and choose **Try with sample data**. It should load.
   4. If the phone gets "too many requests" too, every visitor is being counted as one. Set `CLIENT_IP_HEADER` to `cf-connecting-ip`, save, and repeat from step 2; if that does not help, try `true-client-ip`.
   5. Set `RATE_LIMIT_PER_MINUTE` back to `60`.

## Updating

Every push to `main` deploys both automatically (Render: `autoDeploy: true`; Vercel: its default). GitHub Actions runs the tests on the same push, but the hosts do not wait for it, so look at the Actions tab after pushing. To deploy only after the tests pass, turn on Render's option to deploy after CI checks pass (**Settings → Build & Deploy**), if your plan offers it.

## Free plan: what to expect

- The free server **goes to sleep after 15 minutes without requests** and takes up to a minute to wake up. The website shows a message while it waits. A paid plan keeps it awake; check Render's current prices before deciding.
- The free server has **512 MB of memory**, which is why `MAX_ROWS` is 25,000.
- Optional: an uptime monitor (for example a free UptimeRobot check of `/api/health` every 5 minutes) tells you when the server is down. Requests from the monitor also keep the free server awake, which uses its free hours: check Render's free-plan limits first. Do not add an error-reporting service that could capture uploaded survey data.

## Custom domain (optional)

Buy the domain, then add it in Vercel (**Project → Settings → Domains**) and follow Vercel's DNS instructions. Then add the new address to `ALLOWED_ORIGINS` in Render (comma-separated, keep the old one until the new one works).
