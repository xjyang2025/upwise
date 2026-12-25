# Upwise: delivery tracker

Status as of 23 December 2026. See [`TESTING.md`](TESTING.md) for evidence. "Verified" means the item is covered by an automated test or by the route crawl.

## Preserved from the prototype

| Item | Where |
|---|---|
| Visual identity, **redesigned** as "Quiet Desk": white cards on cream, a light sidebar, tinted heading bands, the week and month near the top, stat tiles and charts, five muted planner colours, night mode throughout | `client/src/index.css`, `tailwind.config.js`, `client/src/components/Grove.tsx` |
| **Welcome page** for visitors at `/`: a day with Upwise told as you scroll, what tutors, students and parents can do, pets to try, and the way to sign in or sign up. English and Chinese | `pages/common/Landing.tsx` |
| **New logo**: an owl whose body is a U, with matching app icons | `brand/logo.js`, `scripts/icons.mjs` |
| **Sign-in page**: clean centred card with the logo, language switch, the pets and their home | `pages/common/Auth.tsx` |
| 10 pets (5 cats, 5 dogs) that share one flat pixel room and one furniture collection | `client/public/art/`, `docs/PET_ART.md` |
| Pet care, now with real stakes: hunger, health, a clinic and a three-day recovery, streak rewards, rest days and breaks. A pet never dies or leaves. | `server/src/services/pets.ts` |
| Missions, XP and levels, coins, streaks with streak shields, bond levels | `services/rewards.ts`, `routes/student.ts` |
| Class join codes and the teacher centre code | `routes/auth.ts`, `routes/academics.ts` |
| Catch-up detection after a missed lesson, now the "Catch-up radar" | `services/progress.ts` |
| Attendance (present, absent, late, excused), fees, lesson cancellation | `routes/academics.ts`, `routes/admin.ts` |
| Live centre numbers on the sign-in page (counts only, no personal data) | `GET /auth/public` |

## Improved

| Prototype | Now |
|---|---|
| Keyword "AI suggestion" while marking | A **hybrid marking engine**: multiple choice, numbers with tolerance and units, algebraic equivalence, fuzzy text. Every mark shows its confidence and reason. Uncertain answers go to review and are never auto-marked wrong (verified). Teachers release results. |
| Homework as a simple list | Answer keys, attempts, late rules and penalties, available-from dates, per-student recipients, offline scores, bulk actions, analytics, CSV export |
| One hard-coded quiz | **11 activity types** generated from the teacher's materials, with source tracking (verified), always drafts, teacher edit and publish (verified), analytics |
| Month calendar | Day, week and month views; events; lesson moves with clash detection; an admin timetable with teacher and room clashes |
| A course also served as the class | Separate **Course** (syllabus and topics) and **Class** (teacher, schedule, roster, fees) |
| 5 animals plus novelty skins | **5 cats and 5 dogs**, with a cap, collars, badges, and one pixel room with 16 spots to decorate. Earlier looks are retired: their coins are refunded once and a new look is free |
| Dashboards with static KPIs | A **teacher work queue** sorted by urgency; student "due soon", missions and radar |
| In-memory state that reset on reload | PostgreSQL with migrations and a DB-backed job queue. Survives restarts and redeploys. |

## New

- **Private tutoring:** students managed by the tutor, one-to-one classes, lessons booked one at a time, requests to move a lesson, slide links on a lesson, lesson feedback and notes, insights, and progress reports for any dates in English or Chinese (PDF, print, email, private link).
- **Demo copy:** `npm run demo`, or `render.demo.yaml` for a hosted one.
- **Scheduling like a calendar app:** classes repeat daily, on chosen weekdays, every N weeks, monthly or not at all, ending on a date, after N classes or never. A location replaces "room", and each class or lesson can carry a meeting link. Teachers and students get an alert before class (30 minutes by default, adjustable or off). The admin timetable has week and month views.

- **Security:** real authentication with bcrypt and server-side sessions. Role and resource access checks on every route (verified). CSRF header, rate-limited sign-in, audit log.
- **Answer keys:**
  - Upload PNG, JPG, PDF, DOC, DOCX or TXT, or paste or type the key.
  - Text extraction plus offline OCR (verified for PNG, PDF and DOCX).
  - Teacher review with the original file side by side, then confirm. A key is never used before it is confirmed (verified).
- **Student uploads:** handwritten or photographed work is read with OCR, matched to questions and marked. Unclear readings are flagged as "Couldn't read" rather than marked.
- **Timed essays:**
  - The server keeps the time; pause and resume, grace period, auto-submit by a background sweeper.
  - Rich editor (TipTap) with autosave, version conflicts and an offline backup on the device. A newer draft is never overwritten (verified).
  - Students can upload Word or PDF instead. Only staff can extend time, with a reason.
- **Essay marking:** quote-anchored comments, rubric scoring, and an AI suggestion clearly labelled as a suggestion.
- **Change history:** released marks can only be changed with a reason, which is kept in the history.
- **Gradebook:** weighted by category, released marks only, CSV export.
- **Communication:** messaging, announcements (class or centre, pinned, optional guardian email), notifications.
- **Student tools:**
  - A planner with suggested revision blocks.
  - A **mistake notebook** with spaced repetition, filled automatically from released work and activities.
  - A **learning journey** map.
- **Pet and shop:** room and wardrobe. The shop uses idempotent purchases: no duplicates and no negative coins (verified).
- **Rewards tied to effort:** given once per piece of work, capped per day, and nothing for rushing an activity (verified).
- **Admin:**
  - People, with CSV import checked before anything is created (verified).
  - Forced password change for temporary passwords (verified).
  - Courses and topics, classes and enrolment, timetable, fees, reports.
  - Settings for rewards, missions, shop, pets and marking safety, with validation (verified).
  - Delete an account or a course for good. The page lists what would go (work, marks, files, payments) and offers disabling or archiving instead; the name must be typed. A tutor's classes and materials pass to someone else first.
  - Delete payment records made by mistake, several at a time, from Fees › By student › Payments received. Balances return and the log keeps a copy.
  - Audit log and system status.
- **AI assistant** for teachers. It uses only that teacher's own class data, and its output is drafts.
- **Responsive design:** works at phone width (verified on 15 pages), keyboard-operable controls, skip link, reduced-motion support.
- **Payments the tutor's way:** per lesson, month, term or their own arrangement, for a class or one student. Tutors record payments, extra charges and discounts, and correct their own entries; administrators see all of it under Fees (`services/fees.ts`, `routes/payments.ts`).
- **Sample accounts for administrators:** one sample tutor and one sample student, opened from Admin › Try as tutor or student. They live in a separate `<schema>_sample` schema, made on first use, so nothing in them reaches real records, and they send no email (`services/sample.ts`, `lib/db.ts`).
- **Feedback:** students and tutors write to the administrators, with a picture if they like. Only administrators can read the words or open the picture (`routes/feedback.ts`).
- **First-admin CLI** for real installs (`npm run create-admin`).

## Completed deliverables

| Deliverable | Location |
|---|---|
| Application: server and client | `server/`, `client/` |
| Database schema and migrations | `server/src/db/migrations/` |
| Authentication and access control | `server/src/lib/auth.ts`, `server/src/lib/access.ts` |
| Pet and home pictures (supplied by the owner, rights to be confirmed) | `client/public/art/`, `docs/PET_ART.md` |
| `.env.example` | `server/.env.example` |
| Setup instructions and README | `README.md` |
| Sample data for development | `npm run seed`: password and codes are generated per run and printed in the terminal; nothing is stored in the repository |
| Testing report | `docs/TESTING.md` |
| Unit tests (17) and per-role E2E tests (16) | `server/tests/`, `e2e/tests/` |
| Deployment instructions | `docs/DEPLOYMENT.md` |
| Product plan | `docs/PRODUCT_PLAN.md` |
| This tracker | `docs/TRACKER.md` |

## Configuration required

| Feature | Needs | Without it |
|---|---|---|
| AI reading of answer keys (handwriting, tables) | `AI_PROVIDER` plus `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` | Built-in parser and OCR; the teacher reviews everything either way |
| AI suggestions for open-ended answers and essays | Same as above | The teacher marks; key-idea coverage hints are still shown |
| AI-assisted activity generation | Same as above | Built-in generator working from the material's text |
| Teaching assistant | Same as above | The page says it is off and explains why |
| Guardian and announcement emails | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Emails are logged in Admin › Audit & system but not sent |
| OCR in languages other than English | Tesseract traineddata for `OCR_LANG` | English only |
| Secure cookies | HTTPS plus `COOKIE_SECURE=true` | Fine for localhost only |

## Outstanding

These are known gaps. None of them is presented as working in the app.

- **Live AI and SMTP calls are untested.** No keys were available in the build environment. See TESTING.md › "Not covered".
- **Guardian accounts.** Guardians are contacts that receive email; there is no guardian login portal.
- **Interface translations are partial.** English and 简体中文 are available. The shell, sign-in, welcome steps, Settings, page titles, statuses and empty states are translated; some longer in-page text is still English. French is not done.
- **Online payment.** Payments are recorded by hand; there is no card or PayNow processing.
- **Live updates.** The app polls (messages every 30 s, processing jobs every 2–4 s) rather than using websockets.
- **Scale.** One server process with PostgreSQL is right for one centre. Background jobs and timers run inside that process, so run one instance.
- **Real handwriting.** Built-in OCR reads clean writing; messy handwriting depends on teacher review. AI vision is used for answer keys but not yet for student uploads.
- **Not automated in E2E:** an accessibility audit (axe or a screen reader), playing every activity type in the browser, essay expiry, and offline essay mode. These are implemented but only partly tested.
- **Rights to the pet and home pictures are not confirmed.** They came from sheets supplied by the owner; see `docs/PET_ART.md`. Check them before opening the app to students.
