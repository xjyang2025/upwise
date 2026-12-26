# Upwise

Upwise is a learning platform for private tutors, teaching one-to-one or in groups. It has three roles:

- **Students** do homework and timed essays, practise with games made from their lessons, and look after a pet that depends on them.
- **Tutors** add students, book lessons at any time, record attendance and feedback, set and mark work, and send parents progress reports. The marking engine suggests marks and is careful about what it is unsure of.
- **Administrators** run the centre: people, classes, timetable, fees, reports and settings. They can also open Upwise as a sample tutor or sample student, and read the feedback people send.

Anyone can run their own copy. A new installation starts empty, with no built-in accounts or passwords. See [`docs/PRODUCT_PLAN.md`](docs/PRODUCT_PLAN.md) for the original assessment and [`docs/TRACKER.md`](docs/TRACKER.md) for what was preserved, improved and added.

---

## Getting started

You need **Node 22 or later** and a **PostgreSQL** database (version 14 or later). No API keys are required.

Everything (accounts, classes, work, marks, pets and uploaded files) is saved in that database, so nothing is lost when the server restarts or is redeployed. For a quick local database, run this if you have Docker:

```bash
docker run -d --name upwise-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=upwise -p 5432:5432 postgres:16
```

Then point Upwise at it:

```bash
cp server/.env.example server/.env
```

In `server/.env`, set `DATABASE_URL=postgres://postgres:postgres@localhost:5432/upwise`. For a free hosted database, see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

```bash
npm run setup
```

```bash
npm run build
```

Create the first administrator. This prints a temporary password, which must be changed at first sign-in:

```bash
npm run create-admin -- --email you@example.com --name "Your Name"
```

```bash
npm start
```

Open http://localhost:4000 and sign in. Then, as the administrator:

1. **Settings:** set the centre name and a **teacher sign-up code**. Teachers can't sign up until you set one, and the welcome page then tells tutors to ask you for an account.
2. **Courses & classes:** create classes. Each class gets its own join code for students.
3. **People:** add teachers and students, or let them sign up with the codes.

To put Upwise online, see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). It covers **Render** (recommended: `render.yaml`, `Dockerfile` and a keep-awake workflow are included) and your own server, each with a free Neon database, so your data is kept across every deploy.

### Look around with sample data

```bash
npm run demo
```

This builds the app and opens a full working copy at http://localhost:4000 with made-up tutors and students. It needs no database (it carries one inside) and ignores `DATABASE_URL`, so it can't touch real data. On the sign-in page, choose **Enter as a tutor** or **Enter as a student**. Everything works and can be changed; it starts fresh each time. To put a demo online, use [`render.demo.yaml`](render.demo.yaml), which makes its own service and database.

### Sample data (local development only)

```bash
npm run seed
```

This **replaces the database named by `DATABASE_URL`** with a sample centre. The sample accounts' password, the class join codes and the teacher sign-up code are generated on each run and printed in your terminal. None of them are stored in this repository.

It refuses to run when `NODE_ENV=production`, and it refuses to touch any database that holds a real (non-sample) account. Never run it on a live site.

### Forgotten passwords

The sign-in page has **Forgot password?**. It emails a one-time link that expires after an hour.

- Sending email needs the `SMTP_*` settings and the site's public address. Set `PUBLIC_URL`; Render sets `RENDER_EXTERNAL_URL` automatically.
- Without email, the request is passed to the centre's administrators as a notification. They reset the password under **People**.
- The form never reveals whether an email address has an account.

### Development

To work on the code, run the API and the web client in two terminals.

```bash
npm run dev:server
```

```bash
npm run dev:client
```

Vite serves the client on http://localhost:5173 and forwards `/api` to the server on port 4000.

---

## Language, first-run welcome and installing

- **Language.** English and 简体中文. Pick it on the sign-in page, in the first welcome step, or in Settings. Once you are signed in, the choice is saved to your account (`prefs.lang`); before that it is remembered on the device only. Every screen is translated, including messages from the server. What people write (homework, notes, reports) stays in the language they wrote it in. Untranslated strings fall back to English, never to a key.
- **Welcome steps.** A new student or teacher sees `/welcome` once, on first sign-in:
  - Students: language, year, join a class (optional, uses the real join code), a short tour, then adopt a pet.
  - Teachers: language, subjects (saved to the teacher profile), a tour, and first steps.
  - The server records `users.onboarded_at`. Accounts created before this change are treated as already onboarded (migration `004_onboarding.sql`).
- **Install to desktop / home screen.** Upwise is an installable website (PWA): `client/public/manifest.webmanifest`, icons in `client/public/icons/` and a service worker (`client/public/sw.js`).
  - Chrome and Edge show an **Add to desktop** button (sign-in page, welcome steps, Settings › App).
  - Safari and iOS get the right manual steps.
  - The service worker caches only the app shell (built JS/CSS, icons). It **never caches `/api/` responses or uploaded files**, so no student data is stored offline.
  - Installing needs HTTPS in production (localhost works for testing).

## What works without any API key

Everything below runs on built-in engines that work offline.

- **Reading files:**
  - PDF, DOCX, DOC, PPTX and TXT text extraction.
  - OCR of scanned pages and photos using Tesseract. English data is bundled.
- **Answer keys:** uploaded keys are parsed into questions, answers, alternatives, marks, units and tolerances.
  - Unclear items are flagged.
  - A key is only used once a teacher has confirmed it.
- **The marking engine:**
  - Handles multiple choice, true/false, exact and fuzzy text, numbers with tolerance and units, and algebraic equivalence (via mathjs).
  - It only finalises a mark when it is confident. Anything uncertain, open-ended or hard to read goes to the teacher with the reason. It never marks an answer wrong just because it was unsure.
- **Timed essays:**
  - The server keeps the time, and a background sweeper auto-submits when time runs out.
  - Drafts autosave with version checks. If the device goes offline, a backup is kept on the device, and a newer draft is never overwritten.
- **Activities:** 11 types generated from the material's own sentences, and every item links back to its source. Generated activities are always drafts until a teacher publishes them.
- **Scheduling:** classes repeat like calendar events (every day, weekdays, every week or N weeks on chosen days, monthly, or once), ending on a date, after N classes or never. Each class has a location and an optional meeting link. The admin timetable has week and month views.
- **Changing one date:** click any lesson in the timetable or calendar to move it (e.g. Wednesday → Tuesday), cancel just that week (students are told, with your reason) or restore it. Other weeks are untouched, and re-applying the class schedule never brings back a lesson you moved or cancelled.
- **Archived courses and classes:** open **Courses & classes** and scroll to **Archived** at the bottom. Click **Restore** to bring one back with its lessons and students.
- **Screen sizes:** designed for phones, tablets and laptops. On a laptop the calendar pages fit the window without scrolling.
- **Answers after a pass:** a wrong answer in an activity comes with a hint, not the right answer. The student can open the answers after passing, after 3 finished tries, or once homework using the activity can't be done again. Replays later that day are practice and can't raise the stars; the next day they count again.
- **Open questions:** mini practice tests and videos can include a question answered in the student's own words. It isn't scored; the tutor reads it under Results. In homework it is worth 1 mark, given by the tutor.
- **Easy to guess:** the tutor is told when always picking the longest option would pass an activity, and which questions to change.
- **Language marking:** a wrong verb ending or agreement is a wrong answer, not a spelling slip. `œ` and `oe` are the same.
- **Time limits:** any homework except paper work can have one. The clock starts when the student presses Start, runs on the server, and hands in whatever was saved when it ends, even with the page closed. The questions, writing task and attached files stay hidden until Start. Teachers can add time while a student is working. Timed homework can't be taken back.
- **Quest map:** a class's published activities form a path: each topic with a published activity is a stage, each activity a stop, and a boss level mixes the stage's own questions. The best score gives 1 to 3 stars (60%, 80% and 100%, or 40% for the first if the tutor chooses), and one star opens the next stop. The server enforces the locks. Homework, activities with a deadline and activities already played never lock. The tutor sets the order, the score needed and the boss, and can open the next stop for one student.
- **More on the quest map:** a class can have several named maps. The tutor puts topics on one, and each map keeps its own score and rules; topics no map claims stay on the first one. Practice opens with *This week's stop*, chosen from the timetable: a game made from the lesson's own material, or the student's place in the lesson's topic. Without a lesson this week it follows the last lesson taught, then the next one booked. Tutors drag stops into order, add many games with one alert per student, and can preview the map as a new student or as one of theirs.
- **Mixed homework:** one homework can hold two to four of questions, an essay, a file and an activity. It has one deadline, one hand-in and one total; the teacher marks each part.
- **Typing only:** boxes where students write homework answers refuse copy, cut, paste and dropped text. Input methods such as pinyin work. This discourages copying; it can't stop someone retyping a text or changing the page with developer tools.
- **Homework reminders:** a day before the deadline, students who haven't handed in get a reminder with that homework's late rule, e.g. "Due tomorrow, 10:00. Late work loses 50%." or "Late work is not accepted." Teachers can turn it off per assignment, and still send reminders by hand. Homework notices and reminders are emailed too once SMTP is set up; until then they appear only inside Upwise.
- **Lesson alerts:** the teacher and enrolled students get an in-app alert before each class (30 minutes by default; set per class, or off). If email (SMTP) is configured, the alert is emailed too. No API key needed.
- **The full LMS:** courses, classes, calendar, attendance, gradebook, messaging, announcements, planner, mistake notebook, journey, pet, shop and rewards.

## What an API key adds

AI features are **optional**. Set them in `server/.env`, starting from [`server/.env.example`](server/.env.example).

| Feature | Without a key | With a key |
|---|---|---|
| Answer-key reading | Built-in parser plus Tesseract OCR | The AI reads the document, including handwriting, tables and worked solutions. The teacher still reviews and confirms. |
| Open-ended answers | Sent to the teacher, with key-idea coverage hints | Adds an AI-suggested mark, reasoning and feedback. The teacher decides. |
| Essays | Teacher marks with the rubric and comments | Adds an AI rubric suggestion, strengths and next steps, shown as a suggestion only |
| Activity generation | Built from definitions, facts, steps and lists found in the text | An "AI-assisted" engine option. Output is still a draft. |
| Teaching assistant | Shows that it is switched off | Drafts lesson plans, feedback and guardian updates from the teacher's own class data |
| Guardian email | Logged in Admin › Audit & system, not sent | Needs **SMTP** settings, not an AI key |

Supported providers are `AI_PROVIDER=anthropic` (default model `claude-opus-5-5`) and `AI_PROVIDER=openai`, which works with any OpenAI-compatible endpoint through `OPENAI_BASE_URL`.

- API keys are used **only on the server** and never reach the browser.
- AI output is never published or released automatically.
- Each AI call is logged (purpose, provider, outcome and token counts) in Admin › Audit & system.

Student file uploads (photos of handwritten homework) are read with the built-in OCR. When a reading is unclear, it is flagged as "Couldn't read" for the teacher rather than marked.

---

## Project layout

```
client/   React 18 + Vite + Tailwind web app (TanStack Query, React Router, TipTap)
  public/art/       pictures of the pets, their home and shop items (see docs/PET_ART.md)
  src/pages/        student/, teacher/, admin/, common/
server/   Node 22 + Express 5 + TypeScript (run with tsx), PostgreSQL via node-postgres
  src/app.ts        the Express app; src/index.ts runs it as a server
  src/db/migrations versioned SQL schema
  src/routes/       auth, academics, content, assignments, activities, comms, student, teacher, admin
  src/services/     marking engine, extraction/OCR, activity generation, writing sessions, jobs, AI, rewards, pets
  tests/            unit tests (node:test)
e2e/      Playwright end-to-end tests per role (fresh, isolated database schema)
docs/     product plan, tracker, testing report, deployment
```

## Scripts

| Command | What it does |
|---|---|
| `npm run setup` | Installs server, client and e2e dependencies |
| `npm run seed` | Replaces the development database with sample data (development only; prints its own sign-in details) |
| `npm run build` | Builds the web client into `client/dist` |
| `npm start` | Starts the API, which also serves the built client |
| `npm run typecheck` | Type-checks the server and client |
| `npm test` | Runs the server unit tests: marking engine, answer-key parser, activities |
| `npm run test:e2e` | Runs the Playwright tests for student, teacher and admin on port 4300, in a throwaway `upwise_e2e` schema of the database in `E2E_DATABASE_URL` |

## Security and privacy

- **Passwords:** hashed with bcrypt. Accounts that admins create get a temporary password that must be changed on first sign-in. Reset links are single-use, expire after an hour, are stored only as a hash, and are kept out of the outgoing-email log.
- **Sessions:** server-side, in an httpOnly SameSite cookie, and revoked when an account is disabled or its password is reset.
- **Requests:** state-changing requests must carry an `x-upwise` header (CSRF protection). Sign-in is rate-limited.
- **Access control:** every API route checks the user's role and what they are allowed to see.
  - Teachers see only their own classes.
  - Students see only their own work.
  - Routes for other roles return 403 or 404 without revealing anything.
- **Uploads:** checked by size and file signature, kept outside the web root, and served only through permission-checked endpoints.
- **Activity games:** answer data is hidden from students using opaque per-attempt tokens.
- **Audit log:** grade changes, role changes, exports and settings changes are recorded with who made them and why.
- **Data storage:** all data, including uploaded files, lives in PostgreSQL, so it survives restarts and redeploys. The server refuses to start without a database. The browser's localStorage is only a temporary safety copy of unsaved drafts and is never the main store.

## More documentation

- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): running in production, HTTPS, backups and upgrades
- [`docs/TESTING.md`](docs/TESTING.md): what was tested, how, and the results
- [`docs/TRACKER.md`](docs/TRACKER.md): preserved, improved, new, completed, configuration required and outstanding
- [`docs/PRODUCT_PLAN.md`](docs/PRODUCT_PLAN.md): prototype inspection and plan

## Tutoring

- **Students and classes.** A tutor adds a student, one-to-one or into a group, and gets sign-in details to pass on. An administrator can switch this off in Settings.
- **Flexible lessons.** A class can repeat weekly, or have each lesson booked on its own, several at a time, with clash warnings. Students can ask to move a lesson and suggest times; the tutor accepts, offers another or keeps the time.
- **Slides on a lesson.** A tutor attaches up to 10 slide links (Google Slides, Canva, PowerPoint or any web link) to a lesson, and its students open them from the lesson. Links typed into the objectives earlier can be moved over with one button; nothing is moved automatically.
- **Videos.** A tutor pastes a YouTube, Vimeo, Bilibili or Google Drive link, or an https link to an .mp4, .m4v or .webm file, and it plays inside Upwise. A *video activity* pauses at the moments the tutor picks and waits for an answer; questions with no time come after the video. Up to 10 videos can go on a lesson, for its students to watch from the course or the calendar, and video links in Materials play on their own page. While a tutor pastes a link, Upwise asks its site whether the video plays elsewhere and warns if it won't. The first time, a student can go back but can't jump past the furthest point they have watched; once they have reached the end they can go anywhere. *Hear it again* replays the last 15 seconds. A video activity keeps its instructions open beside the video, for a list of new words. Bilibili and Google Drive players can't be controlled by another site, so their questions always come after and they have no *Hear it again*. Videos stay where they are hosted: Upwise stores only the link.
- **After a lesson.** Attendance, what was covered, effort, what went well and the next step, plus notes only the tutor sees.
- **Progress reports.** Choose a student and any dates. Attendance, homework, results, topics and lesson feedback are gathered and a first wording is drafted in English or Chinese. Edit it, download a PDF, print it, email it, or share a private link that expires and can be switched off.

## The study pet

- A pet needs about one meal a day. Homework, lessons and practice earn food; if it runs out there is one free bowl a day.
- Missed meals add up slowly: hungry after about two days, poorly after about four, in the clinic after about six. Its colours fade and it moves less, and students get gentle warnings.
- It never dies or leaves, and coins, items and levels are never lost. Three good days (a meal and a little learning) bring it home.
- Feeding streaks pay coins and meals. Rest days cover a missed day, students can pause their pet for up to 10 days a month, and tutors can pause it for illness or travel.
- Administrators can choose **Gentle** care, where pets get hungry but never fall ill. The rules are in `server/src/services/pets.ts`.

## Look and artwork

The look ("Quiet Desk") is an organised planner: white cards on cream, a light sidebar, the week and month near the top, and five muted colours (sage, dusty blue, sand, peach, rosewood) that stand for courses and kinds of work. Tokens and classes are in `client/src/index.css`; shared parts in `client/src/components/ui.tsx`, `CalendarKit.tsx`, `Charts.tsx` and `Scenery.tsx`.

Visitors see a welcome page at `/`; anyone signed in goes straight to their own home. Pets and part of the furniture are pictures supplied by the project owner, and the rest was drawn to match, in `client/public/art/`. **Check the rights before opening the app to students:** see [`docs/PET_ART.md`](docs/PET_ART.md).
