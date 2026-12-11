# Deploying Upwise

**All data, including uploaded files, is stored in a PostgreSQL database** named by `DATABASE_URL`. Nothing important is kept on the web host, so restarts, sleeps and redeploys never lose anything. Whichever host you use, the database is what keeps your centre's data: create it once and keep using the same connection string.

The server refuses to start without `DATABASE_URL`, so it can never quietly fall back to temporary storage.

Pick one host:

- **Option B: Render + Neon (recommended).** One Docker service on Render's free plan. Uploads up to 25 MB; the free plan sleeps when idle, which the included keep-awake workflow avoids during the day. Coming from Netlify? See [Moving from Netlify to Render](#moving-from-netlify-to-render).
- **Option A: Netlify + Neon.** Nothing to manage, but Netlify's free plan is a monthly credit allowance and each production deploy uses some of it, so frequent deploys can run it out and stop the site updating. Uploads are limited to 4 MB each.
- **Option C: your own server.**

## Step 0: create the database (free, all options)

1. Sign up at [neon.tech](https://neon.tech) and create a project. Pick the region nearest your users, e.g. **AWS Asia Pacific (Singapore)**.
2. On the project dashboard, click **Connect** and copy the connection string. It looks like `postgresql://user:password@ep-....aws.neon.tech/neondb?sslmode=require`.
   - For **Netlify**, turn **Connection pooling on** (the host name then contains `-pooler`). Netlify starts many short-lived copies of the API, and pooling keeps the number of database connections low.
   - For **Render** or your own server, either works.
3. Keep this string private: it is the key to all your centre's data. Store it only in your host's settings, never in the code or in a chat.

Neon's free plan has about 0.5 GB of storage, which holds a lot of records. Uploaded files count towards it too. Don't use Render's free PostgreSQL: Render deletes free databases after 30 days.

Other PostgreSQL hosts work too (Supabase, Railway, your own server). If the host uses its own certificate authority, such as Supabase's connection pooler, also set `DATABASE_SSL=no-verify`.

## Option A: Netlify + Neon

The repository's `netlify.toml` sets everything up. The web app is served as static files, and the API runs as three Netlify Functions in `server/netlify/functions/`:

| Function | What it does |
|---|---|
| `api` | Every `/api/...` request. Same code as the Docker server. |
| `jobs-background` | Reads uploaded files (including OCR of scans), builds activities and AI suggestions. Started straight after an upload; runs for up to 15 minutes. |
| `scheduler` | Every minute: submits timed essays whose time ran out, sends lesson alerts, and restarts stuck work. |

### Steps

1. Create the database (Step 0) with **connection pooling on**.
2. In Netlify: **Add new site › Import an existing project**, connect GitHub and pick this repository and the `main` branch.
3. On the build settings screen, leave **Base directory**, **Build command**, **Publish directory** and **Functions directory** **empty**. `netlify.toml` provides them. If you fill in a base directory, Netlify won't find `netlify.toml` and the deploy fails.
4. Before the first deploy (or afterwards under **Site configuration › Environment variables**), add:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | The pooled connection string from Step 0 (required) |
   | `INITIAL_ADMIN_EMAIL` | Your email (first administrator) |
   | `INITIAL_ADMIN_NAME` | Your name |
   | `INITIAL_ADMIN_PASSWORD` | Recommended on Netlify: the password you want (8+ characters, a number, upper and lower case). Without it, a temporary password is written once to **Logs › Functions › api**. |
   | `CENTRE_TIMEZONE` | Optional, default `Asia/Singapore` |

   Leave each variable's scope as **All scopes** (the functions need them). Don't set `PORT`, `UPWISE_DATA_DIR` or `COOKIE_SECURE`: Upwise sets the right values on Netlify itself.
5. Deploy. Open the site and sign in with that email and password.

From then on, every deploy keeps all your data, because it lives in Neon, not on Netlify. The first administrator is only created while the database has no admin, so later deploys never add or reset one.

### If a deploy fails

- **"Initializing" failed:** this happens before the build starts, so it is a site settings problem, not the code. Open **Site configuration › Build & deploy › Build settings** and make sure **Base directory** is empty and **Package directory** is empty or `/`, then **Deploys › Trigger deploy › Clear cache and deploy site**. Also check that the site is linked to this repository and branch.
- **The site opens but says the database isn't reachable:** check `DATABASE_URL` (no spaces or quotes around it), then **Trigger deploy** so the functions pick it up.
- **Logs:** **Logs › Functions** shows each function's output, including `[setup]` and `[jobs]` lines.

### Netlify limits to know

- **Uploads are limited to 4 MB per file** (Netlify Functions accept about 6 MB per request). Larger scans: lower the resolution, or use Option B.
- **Lesson alerts and essay time-outs** are checked once a minute, so they can arrive up to a minute later than on a normal server. A timed essay is also submitted the moment the student opens it after time runs out.
- **Background work:** if your Netlify plan can't run background functions, the `scheduler` function processes queued uploads instead, about once a minute. Long scans (many OCR pages) may then not finish; use typed PDFs or Word files, or Option B.
- To use your own domain, add it under **Domain management**; Netlify provides HTTPS. If emails should link to it, set `PUBLIC_URL` (e.g. `https://learn.yourcentre.com`). Otherwise Netlify's site address is used.

## Option B: Render + a free Neon database

Render's own disk is wiped on every deploy unless you pay for a persistent disk, so the data goes in a separate database.

### Step 1: create the database

See Step 0 above.

### Step 2a: you already have an Upwise service on Render

1. Open the service in Render and go to **Environment**.
2. Add `DATABASE_URL` with the connection string from Step 1. Save and let it redeploy.
3. If there was a disk under **Disks**, you no longer need it.

From then on every record and upload is in the database and stays there across deploys. Data from before this change was kept on the container's disk and can't be recovered. On the first start with the new database, your administrator account is created again from `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_NAME`, as described below.

### Step 2b: a new Render service

The repository has a `Dockerfile` and a Render Blueprint (`render.yaml`) for one web service on the free plan.

1. In Render, choose **New › Blueprint** and connect the GitHub repository. If the app is still on a branch, pick that branch.
2. Render asks for the values marked `sync: false`:
   - `DATABASE_URL`: the connection string from Step 1.
   - `INITIAL_ADMIN_EMAIL`: your email.
   - `INITIAL_ADMIN_NAME`: your name.
   - `INITIAL_ADMIN_PASSWORD` (optional): the password you want. If you set it, no temporary password is printed and none needs changing. It must have 8+ characters, a number, and upper and lower case. Keep it only in Render, never in the code. Use a strong one, and change it later from Settings.
3. Apply. The first deploy takes a few minutes.
4. Open the service's **Logs**. Look for lines starting with `[setup]`, which show your temporary password **once**.
5. Open the `.onrender.com` URL, sign in with that email and password, and choose a new password.

The first administrator is only created while the database has no admin, so later deploys never add another one.

If an admin was already created but you never managed to sign in (for example, you lost the temporary password), set `INITIAL_ADMIN_PASSWORD` and redeploy. It is applied to that account only while the account has never been used, so it can't overwrite a password you've changed later.

An administrator can also teach. In **Courses & classes**, admins appear in the teacher list with "(admin)", so one account and one email can run the centre and teach classes. You can remove `INITIAL_ADMIN_EMAIL` afterwards.

Optional settings, under **Environment** in the dashboard:

- `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` to turn on the AI features.
- The `SMTP_*` settings to send email.
- `CENTRE_TIMEZONE` if you are not in Singapore.

To use your own domain, add it under **Settings › Custom Domains**. Render provides HTTPS, which installing to the desktop needs.

Keep `numInstances: 1`: the background job worker and timers run inside the process.

### Moving from Netlify to Render

Your data is in Neon, not on Netlify, so moving keeps every account, class and upload. You reuse the same database.

1. **Copy the database address.** In Netlify, open **Site configuration › Environment variables** and copy `DATABASE_URL`. The pooled address (with `-pooler`) works on Render too; the direct one is also fine.
2. **Create the Render service** as in [Step 2b](#step-2b-a-new-render-service), pasting that `DATABASE_URL`. Your administrator already exists, so `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_NAME` can be left empty (nothing is created while an admin exists). Copy `AI_PROVIDER`, `ANTHROPIC_API_KEY`, the `SMTP_*` settings and `CENTRE_TIMEZONE` across if you set them on Netlify.
3. **Check it.** Open the `.onrender.com` address and sign in with your usual account.
4. **Turn on keep-awake** (optional, free). In GitHub: **Settings › Secrets and variables › Actions › Variables › New repository variable**, name `UPWISE_URL`, value your Render address (e.g. `https://upwise-lms.onrender.com`). The `Keep Render awake` workflow then visits the site every 10 minutes from 07:00 to 23:00 Singapore time. Change the hours in `.github/workflows/keep-awake.yml` if your centre keeps different ones. Keeping it awake all day and night would use about 744 of Render's 750 free hours a month, which leaves no room for a second free service, so the night is left to sleep.
5. **Move your domain** if you used one: add it under the Render service's **Settings › Custom Domains** and point the DNS record to Render, as Render shows you. Remove it from Netlify afterwards.
6. **Stop Netlify.** Once Render works, in Netlify open **Site configuration › Build & deploy › Continuous deployment** and open **Build settings › Configure** and choose **Stop builds**, or delete the site. `netlify.toml` stays in the repository so you can go back later; it does nothing on Render.

Render rebuilds the service on every push to `main`.

**About Render's free plan:** the service goes to sleep after about 15 minutes without visitors, and the first visit afterwards takes up to a minute to wake it. Your data is safe while it sleeps. Background work only runs while it is awake: lesson reminders due during a sleep are not sent, and a timed essay whose time ran out is submitted the next time the server wakes or the student opens it. The keep-awake workflow above keeps it awake during the day. For reminders that always arrive on time, day and night, use a paid instance (Starter), which never sleeps.

The same `Dockerfile` works on Railway, Fly.io or any Docker host. Set `DATABASE_URL`, set `COOKIE_SECURE=true` behind HTTPS, and set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_NAME` for the first start.

## Option C: your own server

## 1. Install and build

```bash
git clone <your repository> upwise && cd upwise
```

```bash
npm run setup
```

```bash
npm run build
```

```bash
cp server/.env.example server/.env
```

Then edit `server/.env`. For production, set at least:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | The internal port, e.g. `4000` |
| `DATABASE_URL` | Your PostgreSQL connection string (required) |
| `COOKIE_SECURE` | `true` (you must serve over HTTPS) |
| `CENTRE_TIMEZONE` | Your centre's IANA zone, e.g. `Asia/Singapore` |
| `PUBLIC_URL` | The site's address, e.g. `https://learn.yourcentre.com`, used in password-reset emails (Render sets `RENDER_EXTERNAL_URL` itself) |

Optional settings:

- **AI:** set `AI_PROVIDER` plus `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY` with `OPENAI_BASE_URL`. See README › "What an API key adds".
- **Email:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` to send guardian emails.

## 2. Create the first administrator

Do **not** run `npm run seed` against your real database. It replaces the database with sample data. It refuses to run when `NODE_ENV=production`, and it refuses to touch a database that has any real (non-sample) account. Instead:

```bash
npm run create-admin -- --email you@yourcentre.com --name "Your Name"
```

This prints a temporary password. Sign in with it and you will be asked to choose a new one. Then, from the admin area:

1. Set the centre name, currency and the teacher sign-up code under **Settings**.
2. Create courses and classes.
3. Add people under **People**, either one at a time or by CSV import.

## 3. Run it as a service

The database schema migrates automatically on start. A systemd example:

```ini
# /etc/systemd/system/upwise.service
[Unit]
Description=Upwise
After=network.target

[Service]
WorkingDirectory=/opt/upwise/server
ExecStart=/usr/bin/npm start
Restart=always
User=upwise
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

Run **one instance only**. The background job worker and the essay timer sweeper run inside the process.

## 4. HTTPS reverse proxy

Put nginx, Caddy or a cloud load balancer in front and forward to `PORT`. The app trusts one proxy hop (`trust proxy = 1`), so client IPs come through for the sign-in rate limit. Caddy example:

```
learn.yourcentre.com {
  reverse_proxy localhost:4000
  request_body { max_size 30MB }
}
```

Keep the proxy's upload limit at or above `MAX_UPLOAD_MB`.

## 5. Backups

Everything is in the database, so backing up the database backs up everything, uploads included. Hosted providers such as Neon keep a short restore history of their own. To keep your own copies:

```bash
pg_dump "$DATABASE_URL" --format=custom --file="upwise-$(date +%F).dump"
```

To restore into an empty database:

```bash
pg_restore --no-owner --dbname="$DATABASE_URL" upwise-2026-12-05.dump
```

## 6. Upgrading

```bash
git pull
```

```bash
npm run setup
```

```bash
npm run build
```

```bash
sudo systemctl restart upwise
```

New migrations in `server/src/db/migrations` are applied when the server starts. Take a backup first.

## 7. Health and monitoring

- `GET /api/health` returns `{ ok: true, time }` for uptime checks.
- **Admin › Audit & system** shows the AI provider status, SMTP status, background jobs (including failed ones and their errors), AI usage and outgoing email.

## Data and privacy notes

- Uploaded files are stored privately and served only through endpoints that check permissions.
- When AI is enabled, the following are sent to the configured provider: answer-key files, the text of student answers for questions that need judgement, essay text, and class summaries for the assistant. Student surnames are not included in assistant requests. Choose a provider whose data terms suit your centre.
- Disabling a user signs them out everywhere. Their work is kept.
