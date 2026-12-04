# Upwise — Prototype inspection & product plan

## 1. What the prototype is

A single 575 KB HTML file (`Upwise — interactive prototype`) with a role switcher bar (Student / Teacher ×2 / Admin / Sign-in / New student), device-size emulation and a night toggle. All state lives in JavaScript objects that reset on reload ("sample data, nothing is saved").

### Screens found
| Role | Screens |
|---|---|
| Sign-in | Animated pixel scene with **Sage the owl** (eyes follow the cursor, covers eyes on password, lights switch on), sign-in / create account with centre code & class join codes, demo accounts, rotating "live at the centre" insights |
| Student | Home (pet room, up next, homework due, course cards with topic strips, daily missions), Courses → course (overview, lessons, materials, homework), homework detail (single-choice + long answer + file), practice quiz, Calendar (month + list), My pet (needs, bond, tricks, wardrobe tabs), Shop (breeds, clothes, room decor, treats), profile/insights, onboarding (adopt pet: animal, breed, name, language) |
| Teacher | Dashboard (KPIs, up next, to-do list, my courses), courses with lessons / materials / homework / students tabs, lesson modal with attendance (present/absent/leave), marking view with a rubric-keyword "AI suggestion", upload material form, assign homework form, register (monthly attendance grid), Fees |
| Admin | Dashboard, courses (create, assign teacher), fees, settings (allow breed switch, lock animal, currency), brand kit |

### Visual identity (kept)
- Palette as CSS RGB tokens: canvas `246 245 251`, ink `35 33 64`, primary periwinkle `94 99 214`, lilac, success green, warn butter, info blue, coin gold, streak orange.
- Fonts: **Nunito** (body) + **Silkscreen** (pixel display).
- Procedural pixel art: a 40×40 SVG **pet renderer** (breeds, palettes, outfits, hats, accessories, expressions), a pixel **room renderer** with slotted decor, item icons, a 10×10 **pixel icon set**, the owl logo mark.
- Chunky "px-card" frames with 3 px plum borders and drop shadows.

### Data model found (in-memory)
Teachers, students, courses (= classes, with weekly slot, room, fee, topics with lesson plans, enrolment date ranges), generated lessons with cancellation, attendance (present/absent/leave), materials, homework (questions: single-choice / long; or file), submissions with statuses (todo → in_progress → submitted/late → marked → returned, missing), rubric, XP/level curve, coins, streak + shields, missions, pet needs with floors ("pets don't get ill or leave"), bond levels, inventory, room slots, fees/payments, notifications, i18n (zh/fr).

## 2. Assessment

| Keep | Improve | Redesign / replace | Missing |
|---|---|---|---|
| Visual language, owl mascot, pixel pet & room art, forgiving pet-needs model with floors, bond levels, missions, streak shields, join codes, centre code, catch-up detection, fees, attendance register, night mode | Marking (only keyword-matching rubric hint) → full hybrid marking engine; homework model → answer keys, attempts, late rules; quiz (single hard-coded) → 11 activity types; calendar → day/week/month + conflicts; dashboards → prioritised work queue | Course = class conflation → separate **Course** (syllabus) and **Class** (cohort, teacher, timetable); in-memory state → real backend; 5 animals + novelty skins → exactly **cat, dog, rabbit** with breeds, colours, patterns, personalities | Persistence, real auth, answer-key upload + OCR, timed essays with autosave, material → activity generation, AI provider layer, planner, mistake notebook, learning journey, gradebook with weights, messaging, announcements, audit log, admin user management, reports |

## 3. Architecture (chosen)

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 18 + TypeScript + Vite + Tailwind 3 + TanStack Query + React Router; TipTap editor | Typed, fast, component reuse; TipTap gives robust rich text/undo |
| Backend | Node 22 + Express + TypeScript (tsx) | Same language as client, shares pet/pixel code |
| Database | SQLite (better-sqlite3, WAL, foreign keys, CHECK constraints, versioned SQL migrations) | Zero-config single-centre deployment, transactional, one-file backups. Data access is isolated in SQL modules so a Postgres port is mechanical. |
| Auth | Email + bcrypt, server-side sessions (httpOnly, SameSite=Lax cookie, hashed token), role checks on every route, per-resource scoping (teacher ↔ own classes, student ↔ self) | No external dependency; revocable sessions |
| Files | Content-addressed storage on disk (`data/files`), magic-byte validation, size limits, served only through authorised endpoint | Private by default |
| Extraction | `unpdf` (PDF text), `@napi-rs/canvas` render + **Tesseract.js** OCR (offline `eng` data) for scans & images, `mammoth` (DOCX), `word-extractor` (DOC), `jszip` (PPTX), plain text | Works with no API keys; confidence recorded per page |
| AI | Provider interface (Anthropic, OpenAI-compatible, none) on the server only, with retries/backoff, rate-limit handling, JSON validation, outcome logging | Never hard-coded; integrations report "not configured" honestly |
| Local intelligence | Deterministic engines that run without keys: answer-key parser, marking engine (normalisation, MCQ, numeric tolerance & units, algebraic equivalence via mathjs, fuzzy spelling), concept extractor, activity generator (incl. real crossword & word-search layout) | Core flows work offline; AI improves them when configured |
| Jobs | DB-backed job queue with worker loop, attempts, dedupe keys, status polling | Long extraction/generation runs off the request path; survives restarts |

## 4. Information architecture

**Student**: Home · Learn (courses → topic → lesson/material/activity) · Homework · Planner · Journey · Pet (room, wardrobe, shop) · plus Grades, Attendance, Mistake notebook, Calendar, Messages, Notifications.

**Teacher**: Today (dashboard) · Work queue · Classes (roster, lessons, attendance, homework, analytics, announcements) · Content (materials, answer keys, activities studio) · Marking · Gradebook · Calendar · Assistant · Messages.

**Admin**: Overview · People · Courses & classes · Timetable · Attendance · Reports · Fees · Rewards & shop · Settings · Audit log.

## 5. Key workflows (end-to-end)
1. Answer key → OCR/extract → review & confirm → homework → student submits typed/file → auto-mark confident objective answers → uncertain/subjective → work queue → teacher review → release → student feedback + mistake notebook + rewards + pet reaction.
2. Material upload → extraction → concept analysis → generate activities (11 types) → teacher edits/approves → publish to classes → students play → analytics + mistake notebook + rewards.
3. Timed essay → server-stamped start & deadline → autosave with versioning + offline local backup → warning → expiry auto-submit (server sweeper) → essay marking with rubric, annotations and optional AI suggestion.

## 6. New ideas beyond the brief (implemented)
- **Work queue** that unifies all teacher to-dos with one-click "next item".
- **Catch-up radar**: students who missed a lesson get the topic flagged with the lesson's materials.
- **Mistake notebook with spaced repetition** fed automatically from released homework and activities.
- **Study planner auto-suggest** that schedules revision blocks before deadlines.
- **Learning journey map** per course rendered as a pixel trail.
- **Pet reacts to real events** (celebrates releases, sleeps at night, never gets ill — floors on needs).
- **Teacher "explain my marks"**: every auto-mark carries a human-readable reason & confidence.
- **Reusable answer-key library** and activity reuse across classes.
- **Timetable conflict detection** for teacher and room.
