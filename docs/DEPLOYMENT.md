# Deploying Upwise

Upwise runs as **one Node process** that serves both the API and the built web app. All data is kept in one SQLite database plus an uploads folder, both inside `UPWISE_DATA_DIR`. A small VM or container with Node 22 and about 1 GB of RAM is enough for a single centre. OCR and PDF rendering use most of that memory.

## Option A: Render (recommended, no server to manage)

The repository has a `Dockerfile` and a Render Blueprint (`render.yaml`). The blueprint creates one web service with a 1 GB persistent disk at `/var/data` for the database and uploads. A disk needs a paid instance type, about US$7 a month for Starter plus the disk.

1. In Render, choose **New › Blueprint** and connect the GitHub repository. If the app is still on a branch, pick that branch.
2. Render asks for the values marked `sync: false`:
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

Keep `numInstances: 1`: SQLite and the background worker expect a single process. Back up the disk with Render's disk snapshots.

The same `Dockerfile` works on Railway, Fly.io or any Docker host. Mount a persistent volume at `/var/data`, set `COOKIE_SECURE=true` behind HTTPS, and set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_NAME` for the first start.

## Option B: your own server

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
| `UPWISE_DATA_DIR` | A persistent path, e.g. `/var/lib/upwise` |
| `COOKIE_SECURE` | `true` (you must serve over HTTPS) |
| `CENTRE_TIMEZONE` | Your centre's IANA zone, e.g. `Asia/Singapore` |
| `PUBLIC_URL` | The site's address, e.g. `https://learn.yourcentre.com`, used in password-reset emails (Render sets `RENDER_EXTERNAL_URL` itself) |

Optional settings:

- **AI:** set `AI_PROVIDER` plus `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY` with `OPENAI_BASE_URL`. See README › "What an API key adds".
- **Email:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` to send guardian emails.

## 2. Create the first administrator

Do **not** run `npm run seed` in production. It replaces the database with sample data, and it refuses to run when `NODE_ENV=production`. Instead:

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

Run **one instance only**. The background job worker and the essay timer sweeper run inside the process, and SQLite expects a single writer.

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

Back up `UPWISE_DATA_DIR`. It holds `upwise.db` and the `files/` folder. To take a consistent copy of the database while it is running:

```bash
sqlite3 /var/lib/upwise/upwise.db ".backup '/backups/upwise-$(date +%F).db'"
```

Copy `files/` alongside it with `rsync` or similar. To restore, stop the service, put both back, and start it again.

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
