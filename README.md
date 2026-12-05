# Upwise

Upwise is a learning platform for tuition centres. It has three roles:

- **Students** do homework and timed essays, practise with games made from their lessons, and look after a pixel pet.
- **Teachers** set and mark work. The marking engine suggests marks and is careful about what it is unsure of.
- **Administrators** run the centre: people, classes, timetable, fees, reports and settings.

It started as a single-file HTML prototype. This version keeps the prototype's look and ideas (the pixel pet, missions, streaks, the catch-up radar) and adds a real backend and database, logins, and working features. See [`docs/PRODUCT_PLAN.md`](docs/PRODUCT_PLAN.md) for the original assessment and [`docs/TRACKER.md`](docs/TRACKER.md) for what was preserved, improved and added.

---

## Quick start

You need **Node 22 or later**. No database server and no API keys are required.

```bash
npm run setup
```

```bash
npm run seed
```

```bash
npm run build
```

```bash
npm start
```

Open http://localhost:4000. The sign-in page does not list any accounts. For local development, `npm run seed` creates these, all with the password `Upwise2026!`:

| Role | Email | What to look at |
|---|---|---|
| Student | `mei.chen@upwise.demo` | Mid-term student: homework, a timed essay, activities, pet, mistake notebook |
| Student | `sofia.lim@upwise.demo` | New student: sees the welcome steps on first sign-in |
| Teacher | `daniel.koh@upwise.demo` | Additional Maths: work queue, answer keys, marking, gradebook |
| Teacher | `rachel.tan@upwise.demo` | English and French: essays, materials, activities |
| Admin | `grace.ho@upwise.demo` | People, courses and classes, timetable, fees, reports, settings, audit |

Codes from the seed: class join codes are `FR-0520` (French), `EN-0500` (English) and `AM-0606` (Add Maths). The teacher sign-up code is `BRIGHT-26`.

`npm run seed` **deletes and recreates** the database in `server/data`. Use it only for demo data.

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

- **Language.** English and 简体中文. Pick it on the sign-in page, in the first welcome step, or in Settings. Once you are signed in, the choice is saved to your account (`prefs.lang`); before that it is remembered on the device only. Translations cover the navigation, sign-in and sign-up, the welcome steps, Settings, page titles, statuses, empty states and dialogs. Some longer page text is still English: untranslated strings fall back to English, never to a key.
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
  src/pixel/        procedural pixel art: pet renderer (cat, dog, rabbit), room, icons
  src/pages/        student/, teacher/, admin/, common/
server/   Node 22 + Express 5 + TypeScript (run with tsx), SQLite via better-sqlite3
  src/db/migrations versioned SQL schema
  src/routes/       auth, academics, content, assignments, activities, comms, student, teacher, admin
  src/services/     marking engine, extraction/OCR, activity generation, writing sessions, jobs, AI, rewards, pets
  tests/            unit tests (node:test)
e2e/      Playwright end-to-end tests per role (fresh, isolated database)
docs/     product plan, tracker, testing report, deployment
```

## Scripts

| Command | What it does |
|---|---|
| `npm run setup` | Installs server, client and e2e dependencies |
| `npm run seed` | Recreates the demo database |
| `npm run build` | Builds the web client into `client/dist` |
| `npm start` | Starts the API, which also serves the built client |
| `npm run typecheck` | Type-checks the server and client |
| `npm test` | Runs the server unit tests: marking engine, answer-key parser, activities |
| `npm run test:e2e` | Runs the Playwright tests for student, teacher and admin against a throwaway database on port 4300 |

## Security and privacy

- **Passwords:** hashed with bcrypt. Accounts that admins create get a temporary password that must be changed on first sign-in.
- **Sessions:** server-side, in an httpOnly SameSite cookie, and revoked when an account is disabled or its password is reset.
- **Requests:** state-changing requests must carry an `x-upwise` header (CSRF protection). Sign-in is rate-limited.
- **Access control:** every API route checks the user's role and what they are allowed to see.
  - Teachers see only their own classes.
  - Students see only their own work.
  - Routes for other roles return 403 or 404 without revealing anything.
- **Uploads:** checked by size and file signature, kept outside the web root, and served only through permission-checked endpoints.
- **Activity games:** answer data is hidden from students using opaque per-attempt tokens.
- **Audit log:** grade changes, role changes, exports and settings changes are recorded with who made them and why.
- **Data storage:** all data lives in SQLite. The browser's localStorage is only a temporary safety copy of unsaved drafts and is never the main store.

## More documentation

- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): running in production, HTTPS, backups and upgrades
- [`docs/TESTING.md`](docs/TESTING.md): what was tested, how, and the results
- [`docs/TRACKER.md`](docs/TRACKER.md): preserved, improved, new, completed, configuration required and outstanding
- [`docs/PRODUCT_PLAN.md`](docs/PRODUCT_PLAN.md): prototype inspection and plan

## Artwork

All pixel art is drawn in code and was written for this project. It lives in `client/src/pixel/`:

- `pet.js`: the pets (cat, dog and rabbit only), with breeds, outfits and animations.
- `kit.js`: the room, shop items and shop scene.
- `client/src/brand/logo.js`: the sticker logo, also used to render the app icons.
- `icons.js`: a 12×12 two-tone icon set used across the app. The interface uses no emoji.
- `scenes.js`: a dusk valley with stepped hills, a cosy night room, and garden, classroom, library and study banners (day and night), plus the props the pets rest on in empty states.

The look ("Starlit Study") takes the general direction of cosy pixel-art games and calm "healing" apps. Pages are lavender mist with soft white cards, framed by a dusk-indigo night-sky sidebar. Buttons are chunky and outlined, the active state is pink, and headlines are set as word pills. It also has a CSS wooden signboard, sticky notes, a glowing mascot orb, a staircase page wipe for students (off with reduced motion) and night mode. All of it is original; no game logos, characters or artwork are used. Fonts are self-hosted from npm, with no Google Fonts requests: **Pixelify Sans** for headings and **Lexend** for body text, both under the SIL Open Font License. **No third-party sprite assets are included or redistributed.** If you license a sprite pack such as ToffeeCraft, add it under its own licence and keep its licence file next to the assets.
