# Kaffiika Animal Feeds Website

Full-stack Vite + React + TypeScript + Tailwind frontend with a Node/Express backend using Supabase (Postgres + Storage).

## Local development

1. Install dependencies:
   ```bash
   npm ci
   ```
2. Create `.env` from `.env.example` and set at least:
   ```env
   JWT_SECRET=replace-with-a-long-random-secret
   ADMIN_EMAIL=admin@kaffiikafeeds.com
   ADMIN_DEFAULT_PASSWORD=admin123

   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_SECRET_KEY=your-supabase-secret-key
   SUPABASE_STORAGE_BUCKET=media
   DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres

   VITE_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com

   # Outgoing email (Gmail App Password — see "Email setup" below)
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=kaffiikanimalfeeds@gmail.com
   SMTP_PASS=your-16-character-google-app-password
   SMTP_FROM="Kaffiika Animal Feeds <kaffiikanimalfeeds@gmail.com>"
   FRONTEND_URL=http://127.0.0.1:5173
   ```
3. In Supabase SQL Editor, run `server/schema.sql` to create tables/indexes (or, for an existing database, run `node scripts/apply-email-schema.mjs` and `node scripts/apply-gallery-schema.mjs` to apply the email and gallery migrations; both are idempotent).
4. Ensure a Supabase Storage bucket exists (default `media`) and is public for website media reads. The server also attempts to create it on startup if missing.
5. Start the backend API:
   ```bash
   npm run dev:server
   ```
6. Start the frontend (in another terminal):
   ```bash
   npm run dev -- --host 127.0.0.1 --port 5173
   ```

Frontend: http://127.0.0.1:5173  
API: http://127.0.0.1:3001 (Vite proxies `/api` in dev)

## Production build

```bash
npm run build
npm run preview
```

## Backend

- Entry: `server/index.js`
- Database: Direct Postgres via `DATABASE_URL` (Supabase Postgres; bypasses PostgREST schema cache) for users, orders, products, branches, blogs, team, gallery, audit logs
- Media: Supabase Storage bucket (`SUPABASE_STORAGE_BUCKET`, default `media`) via `POST /api/uploads`
- Seeds default products/branches/blogs/team/gallery from `server/defaults.json` on first run
- Seeds default admin user (`ADMIN_EMAIL` / `ADMIN_DEFAULT_PASSWORD`, default `admin123`)

### Main API areas
- `POST /api/auth/register`, `/login`, `/verify`, `/resend-code`, `/google`
- `GET /api/auth/me`, `PUT /api/auth/profile`
- `POST /api/orders`, `GET /api/orders/mine`
- `POST /api/uploads` (authenticated media upload to Supabase Storage)
- `POST /api/email/subscribe`, `GET /api/email/confirm`, `GET|POST /api/email/unsubscribe`
- `POST /api/admin/login`
- `GET /api/admin/users`, `/orders`, `/logs`
- Admin CRUD: `/api/admin/products|branches|blogs|team|gallery`
- Public gallery: `GET /api/gallery` (also included in `GET /api/bootstrap`)
- `PUT /api/admin/orders/:id/status`, `DELETE /api/admin/orders/:id`
- Email admin: `GET /api/admin/email/overview`, `POST /api/admin/email/test`, `POST /api/admin/email/broadcast`
- `POST /api/admin/change-password`

## Email setup

Outgoing email is sent through Gmail SMTP as **kaffiikanimalfeeds@gmail.com** using a Google App Password (not the normal Gmail password).

1. Sign in to the `kaffiikanimalfeeds@gmail.com` Google account and enable 2-Step Verification.
2. Go to Google Account → Security → App Passwords (or https://myaccount.google.com/apppasswords) and create an app password named `Kaffiika Website`.
3. Copy the 16-character password (spaces are fine; Gmail ignores them).
4. Set these environment variables locally in `.env` and in Netlify → Site configuration → Environment variables, scoped to **Functions**:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=kaffiikanimalfeeds@gmail.com
   SMTP_PASS=your-16-character-google-app-password
   SMTP_FROM="Kaffiika Animal Feeds <kaffiikanimalfeeds@gmail.com>"
   FRONTEND_URL=https://kaffiikaanimalfeeds.netlify.app
   ```
5. Redeploy the site so the Netlify function picks up the new variables.
6. Confirm `GET /api/health` reports `email.configured: true` and `email.user: "kaffiikanimalfeeds@gmail.com"`, then log in to `/admin` → **Email Updates** and send a test email.

**What the site sends automatically**

- 6-digit account verification codes (15-minute expiry, hashed in the database, 30-second resend cooldown). Production registration and unverified login return `503` if SMTP is not configured; demo codes are only returned in local non-production runs when SMTP is absent.
- Order received, payment completed/failed, order status changes, delivery/delivery-fee changes, refund updates, cancellation/refund requests, and "order received" confirmations.
- Product updates, price updates, blog/news updates and general announcements from the admin **Email Updates** panel.

**Audience and unsubscribe**

- Broadcast recipients are verified, opted-in non-admin registered users plus confirmed blog subscribers who have not unsubscribed. Registered accounts control delivery preferences for their email, and admins are excluded.
- Broadcasts include a per-recipient unsubscribe link and `List-Unsubscribe` headers. Preferences can also be changed in the user's profile.
- Broadcasts are sent in batches of 5 per request (up to 10) and the admin UI loops until complete, avoiding Netlify function timeouts. Gmail's free account limit is roughly 500 recipients per day; monitor the daily limit in the admin Email Updates panel.
- The blog page has a public double opt-in subscribe box. Confirmation and unsubscribe links require `FRONTEND_URL` to be set to the public site URL in production.

**Database**

- `server/schema.sql` includes the `verification_sent_at`, `email_opt_in`, `unsubscribe_token`, and `last_email_sent_at` columns on `users`, the `email_subscribers` table/indexes, and the `gallery` table.
- For an existing database, run `node scripts/apply-email-schema.mjs` once (it is idempotent and backfills unsubscribe tokens) and `node scripts/apply-gallery-schema.mjs` (idempotent; creates and seeds the gallery table if empty).

## Google sign-in setup

Set `VITE_GOOGLE_CLIENT_ID` (frontend) and `GOOGLE_CLIENT_ID` (backend verification) to the same Google OAuth Web client ID. Add authorized JavaScript origins in Google Cloud Console for your local/dev and production domains.

## Admin

- Admin dashboard: `/admin`
- Backend-authenticated admin login
- Manages products, branches, blogs, photo gallery (photo, title, description, activity), team, users, orders
- System activity logs replace reset-defaults/lock controls

## Single deployment (frontend + backend together)

The backend serves the built frontend from `dist/`, so you can deploy as one Node service.

**Build command**
```bash
npm ci && npm run build
```

**Start command**
```bash
npm start
```

**Environment variables**
- `JWT_SECRET` (required, strong random value)
- `ADMIN_EMAIL` / `ADMIN_DEFAULT_PASSWORD`
- `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET`
- `DATABASE_URL` (direct Postgres connection string)
- `VITE_GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_ID`
- `CORS_ORIGIN` (optional for same-origin; set for custom/cross domains)
- `VITE_API_URL` (only if frontend and backend are on different domains)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (outgoing email; see Email setup)
- `FRONTEND_URL` (public site URL used in email links and unsubscribe/confirm pages)

Works on Render/Railway/Fly/VPS. It can also be deployed as a single Vercel project (frontend + serverless API) using the included `api/[...path].js` and `vercel.json` rewrites.

## Deployment notes

- Use HTTPS, strong secrets, and rotate any keys exposed in chat/logs.
- Supabase handles persistent structured data and media storage.
- Outgoing email requires the Gmail SMTP environment variables listed in **Email setup**; without `SMTP_PASS`, production registration and unverified login are blocked and admin broadcast/test emails return a clear `503`.
- Netlify environment changes only apply after a fresh deploy.
