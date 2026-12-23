# Deploying Upwise

**All data, including uploaded files, is stored in a PostgreSQL database** named by `DATABASE_URL`. Nothing important is kept on the web host, so restarts, sleeps and redeploys never lose anything. Whichever host you use, the database is what keeps your centre's data: create it once and keep using the same connection string.

The server refuses to start without `DATABASE_URL`, so it can never quietly fall back to temporary storage.

Pick one host:

- **Option A: Render + Neon (recommended).** One Docker service on Render's free plan. Uploads up to 25 MB; the free plan sleeps when idle, which the included keep-awake workflow avoids during the day.
- **Option B: your own server.**

## Step 0: create the database (free, all options)

1. Sign up at [neon.tech](https://neon.tech) and create a project. Pick the region nearest your users, e.g. **AWS Asia Pacific (Singapore)**.
2. On the project dashboard, click **Connect** and copy the connection string. It looks like `postgresql://user:password@ep-....aws.neon.tech/neondb?sslmode=require`.
   - **Connection pooling** can be on or off; either works.
3. Keep this string private: it is the key to all your centre's data. Store it only in your host's settings, never in the code or in a chat.

Neon's free plan has about 0.5 GB of storage, which holds a lot of records. Uploaded files count towards it too. Don't use Render's free PostgreSQL: Render deletes free databases after 30 days.

Other PostgreSQL hosts work too (Supabase, Railway, your own server). If the host uses its own certificate authority, such as Supabase's connection pooler, also set `DATABASE_SSL=no-verify`.

## Option A: Render + a free Neon database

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

### Keep it awake during the day (optional, free)

In GitHub: **Settings › Secrets and variables › Actions › Variables › New repository variable**, name `UPWISE_URL`, value your Render address (e.g. `https://upwise-lms.onrender.com`). The `Keep Render awake` workflow then visits the site every 10 minutes from 07:00 to 23:00 Singapore time. Change the hours in `.github/workflows/keep-awake.yml` if your centre keeps different ones. Keeping it awake all day and night would use about 744 of Render's 750 free hours a month, which leaves no room for a second free service, so the night is left to sleep.

Render rebuilds the service on every push to `main`.

**About Render's free plan:** the service goes to sleep after about 15 minutes without visitors, and the first visit afterwards takes up to a minute to wake it. Your data is safe while it sleeps. Background work only runs while it is awake: lesson reminders due during a sleep are not sent, and a timed essay whose time ran out is submitted the next time the server wakes or the student opens it. The keep-awake workflow keeps it awake during the day. For reminders that always arrive on time, day and night, use a paid instance (Starter), which never sleeps.

### If the site shows "502 Bad Gateway"

Render shows this page when the Upwise server isn't running. Open the service in the Render dashboard and check **Logs**:

- **A message about running out of memory**: the free plan's 512 MB ran out, usually while a large scanned PDF or photo was being read. Render restarts the server by itself. Upwise frees the scanner's memory a minute after each scan, and stops retrying a file that keeps stopping the server, but very large scans can still be too much: upload typed PDFs or Word files, or move to a paid instance with more memory.
- **"can't reach the database yet"**: the server is running and waiting for the database, and pages show "Upwise is starting up" until it answers. Check in Neon that the project isn't suspended or over its free monthly allowance (**Billing** / **Usage**), and that `DATABASE_URL` on Render is still correct.
- **A deploy failed**: open **Events**, then the failed deploy's log. Use **Manual Deploy › Deploy latest commit** after fixing it, or **Rollback** to the last working deploy.

The same `Dockerfile` works on Railway, Fly.io or any Docker host. Set `DATABASE_URL`, set `COOKIE_SECURE=true` behind HTTPS, and set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_NAME` for the first start.

## A separate demo copy

`render.demo.yaml` puts a sample copy online with its own database and made-up people, so it can be explored without touching a live site. In Render choose **New › Blueprint**, pick this repository and branch, and set the Blueprint path to `render.demo.yaml`. The sign-in page then offers **Enter as a tutor** and **Enter as a student**. Never point `DEMO_DATABASE_URL` at a real centre's database; the sample data is only added when the database is empty.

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
| `DATABASE_URL` | Your PostgreSQL connection string (required) |
| `COOKIE_SECURE` | `true` (you must serve over HTTPS) |
| `CENTRE_TIMEZONE` | Your centre's IANA zone, e.g. `Asia/Singapore` |
| `PUBLIC_URL` | The site's address, e.g. `https://learn.yourcentre.com`, used in password-reset emails (Render sets `RENDER_EXTERNAL_URL` itself) |

Optional settings:

- **AI:** set `AI_PROVIDER` plus `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY` with `OPENAI_BASE_URL`. See README › "What an API key adds".
- **Email:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM`. Until these are set, homework notices and reminders appear only inside Upwise, so a student who doesn't open it won't see them. Once set, Upwise also emails students about new homework, changed due dates, "please revise" requests and reminders (the automatic one the day before the deadline and the ones you send by hand), and emails lesson alerts, guardian emails and password-reset links.
  - Use the details your email provider gives for "SMTP". For example, a Gmail or Google Workspace account needs `smtp.gmail.com`, port `587`, the full address as `SMTP_USER` and an [app password](https://support.google.com/accounts/answer/185833) (not the normal password) as `SMTP_PASS`. A sending service such as Brevo, Mailgun, SendGrid, Postmark or Amazon SES gives you a host, port, user and password the same way.
  - `SMTP_FROM` is the sender students see, e.g. `Bright Minds Tuition <homework@yourcentre.com>`. It must be an address your provider lets you send from.
  - Render's free plan may block the usual mail ports (25, 465 and 587). If test emails show as failed in **Admin › Audit & system** with a time-out, try port `2525`, which most sending services also offer, or upgrade the Render plan.
  - Check it worked: **Admin › Audit & system** lists every outgoing email with its status (`sent`, `failed` with the error, or `not_configured`).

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

The first time an administrator opens a sample account, Upwise makes a second schema, `upwise_sample`, for the made-up tutors and students. The database user needs the right to create schemas. It is safe to drop that schema; it is made again when next needed. To leave it out of a backup, add `--exclude-schema=upwise_sample`.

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
