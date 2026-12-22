# Deployment Guide — All in one converter

This guide covers Supabase setup, environment variables, and deploying the
**backend to Hugging Face Spaces** + **frontend to Render** (recommended), with
plain Docker as an alternative.

---

## 1. Supabase

### 1.1 Create the project & schema
1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the contents of [`supabase/schema.sql`](./supabase/schema.sql) and run it.
   This creates the `profiles`, `files`, `conversions` and `subscriptions` tables, enables
   Row-Level Security, adds the signup trigger (auto-creates a profile + free subscription),
   and provisions a private `user-files` storage bucket.

### 1.2 Auth providers
**Authentication → Providers**:
- **Email** — enable (optionally turn on "Confirm email").
- **Google** — create OAuth credentials (type *Web application*) in Google Cloud Console; set the Authorized redirect URI to
  `https://<your-supabase-ref>.supabase.co/auth/v1/callback`.
  The site uses Google's own sign-in button, so Google names your site rather than the Supabase address:
  add your site under **Authorized JavaScript origins** (`https://<your-frontend-domain>`, your
  `onrender.com` URL, and `http://localhost:3000` + `http://localhost` for development), and set the
  frontend's `NEXT_PUBLIC_GOOGLE_CLIENT_ID` to the same client ID. Without that variable, or if
  Google's script is blocked, the regular redirect sign-in is used. To show the app name and logo
  instead of the domain, verify your brand under **Google Auth Platform → Branding**.
- **GitHub** — create an OAuth App; Authorization callback URL is the same Supabase callback above.

**Authentication → URL Configuration** → add your site URLs to *Redirect URLs*:
```
http://localhost:3000/auth/callback
https://<your-frontend-domain>/auth/callback
```

### 1.3 Keys
Find them under **Project Settings → API Keys** (or the **Connect** button at the top of the dashboard).

| Key | Where it goes |
|-----|---------------|
| Project URL | `NEXT_PUBLIC_SUPABASE_URL` (frontend) + `SUPABASE_URL` (backend) |
| Publishable key `sb_publishable_…` | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (frontend) |
| Secret key `sb_secret_…` | `SUPABASE_SECRET_KEY` (**backend only — never expose**) |

### 1.4 Moving off the legacy keys (retired by Supabase in early 2027)
The legacy `anon` / `service_role` keys (`eyJ…`) keep working — under the old names
`NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` — until you disable them. Old and new
keys work side by side, so switch one place at a time:

1. **Supabase → Settings → API Keys:** create the publishable and secret keys if you only see legacy ones.
2. **Backend (HF Space → Settings → Variables and secrets):** add the secret `SUPABASE_SECRET_KEY`.
   After the Space restarts, check `https://<user>-<space>.hf.space/api/health/db` shows `"status":"ok"`.
3. **Frontend (Render → your service → Environment):** add
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, then **redeploy** (public vars are baked in at build time).
   Sign in and run a tool to confirm.
4. **GitHub (optional keep-awake fallback):** add the repo secret `SUPABASE_PUBLISHABLE_KEY`.
5. Once everything works, delete `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
   `SUPABASE_ANON_KEY`, then **disable the legacy keys** in Supabase. That step is reversible — you
   can re-enable them if something was missed.

The secret key goes only in the `apikey` header (it isn't a JWT); the backend handles that
automatically. The admin panel's live Supabase metrics may show "unavailable" once the legacy key
is gone — the rest of the app is unaffected.

---

## 2. Environment variables

> **In production:** frontend values go in the **Render** dashboard (your service →
> Environment); backend values go in the **Hugging Face Space** (Settings → Variables
> and secrets). The `.env` files below are for **local development** only.

### Frontend (`frontend/.env.local`)
```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
NEXT_PUBLIC_API_URL=https://your-backend-domain
NEXT_PUBLIC_SITE_URL=https://your-frontend-domain
```
> `NEXT_PUBLIC_*` values are **baked at build time**. When building the Docker image, pass them as
> build args (the included Dockerfile already wires this up).

### Backend (`backend/.env`)
```
CORS_ORIGINS=https://your-frontend-domain
MAX_UPLOAD_MB=100
FILE_RETENTION_MINUTES=60
RATE_LIMIT_PER_MINUTE=60
APP_SECRET_KEY=<random-strong-secret>
STORAGE_DIR=/app/storage
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
```

---

## 3. Deploy: Hugging Face Spaces (backend) + Render (frontend) — recommended

The backend needs a real container (ffmpeg + tesseract + LibreOffice), so it goes
on **Hugging Face Spaces** (free tier = 16 GB RAM, no credit card). The Next.js
frontend goes on **Render**. Your single GitHub repo stays the source of truth.
(Vercel's free Hobby plan allows only non-commercial, personal use, so a site that sells plans
or shows ads can't stay there for free.)

### 3.1 Backend → Hugging Face Space (Docker)
1. **Create the Space:** huggingface.co → **New Space → SDK: Docker**. Note the `<user>/<space>`.
2. **Set env** in the Space → **Settings → Variables and secrets**:
   - **Secrets** (encrypted): `SUPABASE_SECRET_KEY`, `APP_SECRET_KEY`
   - **Variables**: `ENVIRONMENT=production`, `SUPABASE_URL=https://<ref>.supabase.co`,
     `MAX_UPLOAD_MB=1024` (optional `CORS_ORIGINS=<custom-domain>`, see §3.3)
3. **Ship the code** (automated, single-repo):
   - Create an HF **write** token (huggingface.co → Settings → Access Tokens).
   - In GitHub: repo → **Settings → Secrets and variables → Actions** → add a secret `HF_TOKEN`.
   - Edit [`.github/workflows/deploy-hf.yml`](./.github/workflows/deploy-hf.yml) → set `HF_USERNAME` and `HF_SPACE`.
   - Push to `main` (or run the workflow manually). It pushes `backend/` to the Space, which builds (~10–20 min the first time).
   - **Manual alternative:** `git subtree push --prefix backend https://<user>:<token>@huggingface.co/spaces/<user>/<space>.git main`
4. **Backend URL:** `https://<user>-<space>.hf.space` — verify `…/api/health`.

### 3.2 Frontend → Render
[`render.yaml`](./render.yaml) holds every setting (build and start commands, health check, region, domain).

1. Render → **New → Blueprint** → select this repo.
2. Fill in the values Render asks for:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`, never the secret key)
   - `NEXT_PUBLIC_ADSENSE_CLIENT`, `NEXT_PUBLIC_ADSENSE_SLOT` (only if you show ads)
   - Forks: also change `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SITE_URL` and `domains` in `render.yaml`.
3. **Apply.** Every later push to `main` that touches `frontend/` deploys automatically. Changing a
   `NEXT_PUBLIC_*` value needs a new deploy — they're baked into the build.
4. **Test on the `onrender.com` URL** before moving the domain: do §3.3 first, then sign in, convert a
   file and open the pricing page.
5. **Move the domain:** in your DNS, point the subdomain's `CNAME` at `<your-service>.onrender.com` and
   remove any `AAAA` record for it. Render → *Settings → Custom Domains* → **Verify**; the HTTPS
   certificate is issued automatically. Leave the domain's other DNS records alone.

> **Render free plan limits**
> - **Sleep:** it stops after 15 minutes without a request and takes about a minute to wake. The backend
>   requests `/healthz` on `APP_URL` every 10 minutes to prevent this (`FRONTEND_KEEPALIVE_MINUTES`, `0` = off).
> - **750 hours a month per workspace:** enough for *one* service running all month (744 h). A second
>   always-on free service in the same workspace uses them up, and free services then stop until the next month.
> - **5 GB of traffic a month**, then $0.15/GB — or, without a payment method, the site stops until the
>   next month. Uploads and downloads go straight to the backend and don't count.
> - Render advises against the free plan for production. The *Starter* plan ($7/month) never sleeps:
>   change `plan: free` to `plan: starter`.

### 3.3 Connect them
- **CORS:** the backend already allows `all-in-one-converter*.onrender.com` and `devprithwiraj.in` with its
  subdomains. For any other address, add it to the backend's `CORS_ORIGINS`.
- **Supabase:** add your Render URL and your domain to **Authentication → URL Configuration → Redirect
  URLs** (`https://<your-service>.onrender.com/**`, `https://<your-domain>/**`).

> **HF free tier notes:** 16 GB RAM (handles LibreOffice/video), **sleeps after ~48 h idle** (kept awake by the workflow in §3.5), and storage is **ephemeral** (fine — files auto-delete after 60 min). Keep secrets in HF **Secrets**; never commit `.env`.

### 3.4 Payments (Razorpay)
1. **Schema:** re-run [`supabase/schema.sql`](./supabase/schema.sql) (safe to re-run) — it adds the
   `payments` ledger and stops users from editing their own `plan` column.
2. **Keys:** Razorpay Dashboard → *Account & Settings → API Keys*. Add `RAZORPAY_KEY_ID` (variable)
   and `RAZORPAY_KEY_SECRET` (secret) to the HF Space. Use `rzp_test_…` keys to try it end-to-end,
   then switch to `rzp_live_…` keys (requires an activated Razorpay account) to take real payments.
3. **Webhook:** Dashboard → *Webhooks → Add new webhook*:
   - URL: `https://<user>-<space>.hf.space/api/payments/webhook`
   - Events: `payment.authorized`, `payment.captured`, `order.paid` (and, for auto-renew, `subscription.charged`, `subscription.cancelled`, `subscription.completed`, `subscription.halted`)
   - Secret: a strong random value — add the same value as the `RAZORPAY_WEBHOOK_SECRET` secret.
4. **Prices** (optional): `RAZORPAY_PRO_AMOUNT` / `RAZORPAY_BUSINESS_AMOUNT` in paise (defaults ₹99 / ₹499)
   and `PRO_PERIOD_DAYS` / `BUSINESS_PERIOD_DAYS` (default 30). Keep them in sync with the pricing
   copy in `frontend/src/lib/site-config.ts`.

Checkout confirms every payment against Razorpay's API (the plan comes from the order, not the
browser), captures authorized payments, and records each payment once — so the checkout callback
and the webhook never grant twice. `GET /api/payments/config` shows `"enabled": true` once the
keys are set.

### 3.5 Keep the free tiers awake (24/7)
Free plans go idle: the **Hugging Face Space sleeps after 48 h** without a request, and the
**Supabase project pauses after 7 days** without database activity. The
[`keep-warm.yml`](./.github/workflows/keep-warm.yml) workflow prevents both — no setup needed:

- every 30 min it requests `/api/health`, waking the Space if needed;
- daily it calls `/api/health/db`, which writes a `heartbeat` row (re-run `schema.sql` to create the
  table; without it a read query is used) — Supabase counts real queries, not pings;
- daily it re-enables itself, so GitHub never auto-disables the schedule (public repos lose
  scheduled workflows after 60 days without activity).

A failed run means a service was unreachable, and GitHub emails you. Extra safety (optional):
- add `SUPABASE_URL` + `SUPABASE_PUBLISHABLE_KEY` as **repo secrets** so Supabase stays active even if the
  backend is down;
- point a free external monitor (UptimeRobot, cron-job.org) at `https://<user>-<space>.hf.space/api/health`.

If Supabase has *already* paused, restore it once from the Supabase dashboard — pings can't unpause
it. Only paid tiers (Supabase Pro, upgraded HF hardware) guarantee no idling at all.

### 3.6 Admin Panel: site settings, custom icon & installable app
Sign in with an email listed in the backend's `ADMIN_EMAILS` → **Dashboard → Admin Panel**.

1. **Schema (once):** re-run [`supabase/schema.sql`](./supabase/schema.sql). It creates the
   `site_settings` table (public, read-only to visitors), the public `site-assets` storage bucket
   for the icon, and keeps payment records when an account is deleted (tax law requires them).
2. **Site & app tab:** upload one square image (≥ 512 × 512 px) and the backend generates the
   favicon, iPhone icon and installable-app icons. Edit the site name, short name, tagline,
   description, contact email, app colors and the announcement banner. Saving updates the live
   site immediately; otherwise pages refresh the settings every 5 minutes.
3. **Installable app (PWA):** nothing to configure. The site ships a web-app manifest and a small
   service worker (`/sw.js` — network-first, with only an offline page cached). An **Install app**
   button appears in the footer and phone menu on supported browsers (Chrome, Edge, Samsung
   Internet; Safari on iPhone/iPad shows "Add to Home Screen" steps).
4. **Data tabs:** Users (add/invite, view, edit, change plan, delete), Files & conversion history,
   Teams, API keys and Payments (read-only). Admins never see download links or file contents,
   as promised in the Privacy Policy, and every admin action is written to the admin log.

### 3.7 Discount coupons
Admin Panel → **Coupons** (re-run `schema.sql` once: it creates `coupons` and `coupon_redemptions`).

- **Settings per coupon:** code (or a random one), percent or fixed ₹ discount, maximum discount
  for percentages, which plans (Pro / Business), optional start and end dates, total uses and uses
  per customer, first-time buyers only, an optional list of allowed emails, **auto-apply** (no code
  needed — the biggest eligible offer wins) and active / paused.
- **Checkout:** "Upgrade" now opens an order summary with a coupon box. The price is calculated on
  the server when the Razorpay order is created and the coupon is saved in the order's notes, so the
  browser can't change it. A coupon covering the full price activates the plan without Razorpay;
  otherwise the minimum charge is ₹1. Discounted prices are rounded to whole rupees.
- **Share links:** the copy button gives `https://<site>/?coupon=CODE`. The code is remembered on
  that device for 30 days and filled in at checkout, even if the visitor signs up first.
- **Reports:** each coupon shows uses, discount given and revenue, with a per-customer usage history;
  the Payments tab shows the coupon used for each payment. Deleting a coupon keeps its past uses.

### 3.8 Plans & pricing
Admin Panel → **Sales → Plans & pricing**. Re-run `schema.sql` once: it creates the `plans` table and
lets the plan columns hold any plan ID. The backend fills the table with your current Free / Pro /
Business plans the first time (using `RAZORPAY_*_AMOUNT` and `*_PERIOD_DAYS`), so nothing changes
until you edit something. After that, those env values are no longer used.

- **Every setting per plan:** name, ID, description, badge ("Most popular"), button text, price,
  validity (days), max file size, storage, conversions per day (or unlimited), how long files are
  kept, ads on/off, REST API access, team workspace, the ✓ lines on the pricing card, shown on the
  pricing page, available to buy, and the order. Create, duplicate, edit, reorder and delete plans.
- **What follows automatically:** the pricing page, checkout, quotas, ads, the API and Team menus,
  receipt and reminder emails, the FAQ, API docs, and the deletion times in the Privacy Policy and
  Terms.
- **Rules:** the Free plan can't be deleted or charged for; a plan with people on it can't be
  deleted (hide it or move them first). Price changes apply to new purchases and renewals. Limit
  changes apply to everyone on the plan straight away, so the editor warns you before you reduce
  what paying customers get (your Terms promise changes apply to future purchases).
- **Server ceiling:** a file is also limited by the backend's `MAX_UPLOAD_MB`.

### 3.9 Revenue & ad earnings
Admin Panel → **Overview → Revenue** shows plan sales per day (or month), ad revenue, orders,
average order, new paying customers, free-to-paid conversion, sign-ups, revenue by plan and coupon
results, compared with the previous period. Days are counted in India time.

**Ad revenue** (from free-plan ads) comes from either:
- **Entered by hand:** Revenue → *Ad revenue* → *Add earnings* (a whole month or a date range — a
  range is spread evenly over its days in the charts). Copy the numbers from AdSense → Reports.
- **Imported from AdSense automatically (optional):**
  1. In [Google Cloud Console](https://console.cloud.google.com/), create a project, enable the
     **AdSense Management API**, and create an **OAuth client ID** (type: Web application) with
     `https://developers.google.com/oauthplayground` as an authorized redirect URI.
  2. Open the [OAuth 2.0 Playground](https://developers.google.com/oauthplayground), click the gear
     icon → *Use your own OAuth credentials* → paste the client ID and secret. Authorize the scope
     `https://www.googleapis.com/auth/adsense.readonly` with the Google account that owns AdSense,
     then *Exchange authorization code for tokens* and copy the **refresh token**.
  3. Add to the Hugging Face Space: variables `ADSENSE_ACCOUNT_ID` (your `pub-…` publisher ID) and
     `GOOGLE_OAUTH_CLIENT_ID`; secrets `GOOGLE_OAUTH_CLIENT_SECRET` and `ADSENSE_REFRESH_TOKEN`.
  4. Revenue → *Import from AdSense*. After that, the last 30 days are refreshed automatically every
     few hours whenever you open Revenue. Don't also enter the same days by hand.

### 3.10 Growth & billing features
Re-run `supabase/schema.sql` once — it adds everything below (safe to re-run).

**GST invoices** — Admin Panel → **Sales → Invoices & GST**: enter your legal name, address and
state (plus GSTIN and SAC code if you're GST-registered). From then on every payment gets a numbered
invoice (`PREFIX/2026-27/0001`, per financial year), downloadable by the customer in Settings and by
you in the admin panel. Prices are GST-inclusive; customers can add their GSTIN in Settings → Billing
details before paying.

**Auto-renew (UPI AutoPay / card)** — enable **Subscriptions** in your Razorpay dashboard, add the
`subscription.*` webhook events above, then set `RAZORPAY_SUBSCRIPTIONS=true` on the backend.
Checkout then offers "Pay once" or "Renew automatically" (full price; coupons apply to one-time
payments). Customers turn it off in Settings; the plan runs to the end of the paid period. Razorpay
sends the RBI pre-debit notice before each charge.

**Referrals** — Admin Panel → **Growth → Referrals**: switch on, choose the reward plan, days for the
friend and the inviter, when it's given (verified sign-up or first purchase) and a monthly cap. Users
get a "Refer & earn" page with their link (`/?ref=CODE`).

**Students** — Admin Panel → **Growth → Students**: switch on and review the accepted email endings.
Verified students get the **free plan** chosen there (Pro by default) until their verification ends
(12 months by default); then they return to Free unless they verify again — they're emailed a few days
before. Paid days are always kept, and revoking a student ends their free plan. Optionally also create a
coupon with **Verified students only**. Needs email sending (Resend or SMTP) for the 6-digit codes.

**"Your file is ready" emails** — sent when a conversion takes longer than `NOTIFY_AFTER_SECONDS`
(default 90; `0` turns it off), if email sending is set up. Users can switch them off in Settings.

### 3.11 Email that arrives instantly
Two senders are involved, and both must be set up:

1. **This backend (Resend)** — welcome, receipts, invoices, student codes, reminders, "file ready".
   - In [Resend → Domains](https://resend.com/domains) add your domain and create the DNS records it
     shows (a `resend._domainkey` TXT, an MX and a TXT on `send`) at your DNS host; wait for **Verified**.
   - Backend secrets: `RESEND_API_KEY=re_…` and `EMAIL_FROM=All in one converter <noreply@your-domain>`
     (an address on the verified domain).
   - **Don't keep the default `onboarding@resend.dev`**: Resend delivers it only to the email you signed
     up to Resend with and rejects everyone else.
   - Check it in **Admin Panel → Website → Email** → *Send test*. It shows exactly why an email failed.
   Emails are sent the moment something happens; a Resend rate limit or hiccup is retried within seconds.
2. **Supabase** — confirm-email, password-reset and magic-link emails. Its built-in sender allows only a
   few emails an hour and is often slow. **Authentication → Emails → SMTP Settings** → enable custom SMTP:
   host `smtp.resend.com`, port `465`, username `resend`, password = your Resend API key, sender = the
   same address as `EMAIL_FROM`. Then raise the limit in **Authentication → Rate Limits**.

---

## 4. Alternative: Render (backend)

The backend can also run on Render, set up by hand: **New → Web Service** → this repo → **Language:
Docker**, **Root Directory:** `backend`, **Health Check Path:** `/api/health`, and the variables from §3.1.
Then change the frontend's `NEXT_PUBLIC_API_URL` to its URL and deploy the frontend again.

> ⚠️ Render's **free** tier is 512 MB RAM — enough for PDF/image/OCR/audio, but
> **LibreOffice (Word/Excel/PPT) and video conversions will likely run out of memory**.
> Use Hugging Face (above) or a paid Render plan (≥ 2 GB) for those. Two free services in one
> workspace also share the 750 monthly hours (see §3.2).

---

## 5. Deploy with Docker (any host)

```bash
# Backend
docker build -t aio-backend ./backend
docker run -d -p 8000:8000 --env-file backend/.env -v aio_storage:/app/storage aio-backend

# Frontend (pass NEXT_PUBLIC_* as build args)
docker build -t aio-frontend ./frontend \
  --build-arg NEXT_PUBLIC_API_URL=https://your-backend-domain \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_... \
  --build-arg NEXT_PUBLIC_SITE_URL=https://your-frontend-domain
docker run -d -p 3000:3000 aio-frontend
```

Or just `docker compose up --build` for both at once (see README).

---

## 6. Production hardening checklist

- [ ] Set a strong, unique `APP_SECRET_KEY`.
- [ ] Lock `CORS_ORIGINS` to your real frontend domain(s) only.
- [ ] Put the backend behind a CDN/WAF; keep `RATE_LIMIT_PER_MINUTE` sensible (or move the limiter to Redis for multi-instance).
- [ ] Wire the `scan_for_malware` hook (`backend/app/core/security.py`) to ClamAV / VirusTotal.
- [ ] Use a managed object store (e.g. Supabase Storage / S3) instead of local disk if you run multiple backend instances.
- [ ] Enable Supabase email confirmation and configure SMTP (see 3.11 — Resend SMTP for instant email).
- [ ] Set realistic per-plan upload limits and enforce them server-side.
- [ ] Add monitoring/alerts on `/api/health` (it reports ffmpeg/tesseract/libreoffice availability).
- [ ] Run `npm run build` and `pytest` in CI before deploying.

---

## 7. Health & observability

- **Liveness:** `GET /api/health` → `{ status, version, capabilities: { ffmpeg, tesseract, libreoffice } }`
- **API docs:** `GET /docs` (Swagger) and `/redoc`
- **Sitemap:** `GET /sitemap.xml` · **Robots:** `GET /robots.txt`

---

## 8. Search engines and AI assistants

The site already sends everything they need: `/sitemap.xml` with true dates, `/robots.txt` that lets every
search and AI crawler in, `/llms.txt` with a plain-text overview, and structured data on every page. These
steps are done once, by the owner of the domain:

1. **Google:** open [Search Console](https://search.google.com/search-console), add the site, choose
   *HTML tag*, and put the code in Render as `GOOGLE_SITE_VERIFICATION`. Deploy, press **Verify**, then
   submit `sitemap.xml` under *Sitemaps*.
2. **Bing** (also used by Copilot and ChatGPT search): open [Bing Webmaster Tools](https://www.bing.com/webmasters)
   and choose *Import from Google Search Console*.
3. **New pages:** nothing to do. After each deployment `.github/workflows/indexnow.yml` waits until the new
   version is live and sends the changed addresses to IndexNow. Google finds them through the sitemap.
   To send every page again: *Actions → Tell search engines about new pages → Run workflow*.

Crawlers give up on slow servers, so keep the site awake (§3.2) or use a paid Render plan. The same site on
the `onrender.com` address is marked `noindex`, so it doesn't compete with the main domain.
