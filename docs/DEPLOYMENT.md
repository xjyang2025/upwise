# Deploying Upwise

Upwise runs as **one Node process** that serves both the API and the built web app. All data is kept in one SQLite database plus an uploads folder, both inside `UPWISE_DATA_DIR`. A small VM or container with Node 22 and about 1 GB of RAM is enough for a single centre. OCR and PDF rendering use most of that memory.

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

Optional settings:

- **AI:** set `AI_PROVIDER` plus `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY` with `OPENAI_BASE_URL`. See README › "What an API key adds".
- **Email:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` to send guardian emails.

## 2. Create the first administrator

Do **not** run `npm run seed` in production. It replaces the database with demo data. Instead:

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
