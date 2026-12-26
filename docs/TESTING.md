# Testing report

Last full run: 26 December 2026, on Node 22.23, PostgreSQL 16 and Chromium (Playwright 1.63). The type-checks, build, unit tests, end-to-end run and layout check are from that date. The other rows are from earlier runs and say what was checked then.

| Suite | Command | Result |
|---|---|---|
| Server type-check | `npm --prefix server run typecheck` | Clean |
| Client type-check | `npm --prefix client run typecheck` | Clean |
| Production build | `npm run build` | Builds (Vite, about 4 s) |
| Unit tests (marking, answer keys, activities, schedules, lesson alerts, monthly fees, tutor payments, sample accounts, feedback, deleting accounts and courses, pet shop, job recovery) | `npm test` (with `DATABASE_URL` set) | **180 / 180 pass** |
| End-to-end, per role | `npm run test:e2e` (with `E2E_DATABASE_URL` set) | **80 pass, 2 failed once, 1 skipped** because it needs an AI key (about 4 min), run with the quest map and video changes merged in. Two tests failed on timing (payments, essay marking) and passed when run again |
| Every SQL statement checked against PostgreSQL | each of the 568 statements in the server prepared against the real schema | **All valid** (the 1 statement with a column name chosen at run time was checked by hand) |
| Old data survives the update | a database filled by the version now on `main`, then updated with this branch's migrations 008–013, comparing every table before and after | Unchanged, except that every pet starts fed and healthy and coins spent on retired pet items are given back once |
| Data survives a restart | signed in, posted an announcement, stopped the server, started it again on an empty data folder | Announcement **and** sign-in session were still there |
| No database configured | started with `NODE_ENV=production` and no `DATABASE_URL` | Refuses to start, with a message saying what to set |
| Full crawl after the move to PostgreSQL | every page reachable per role, desktop and phone (276 page visits) | **No server errors**; one bug found and fixed (below) |
| Route crawl, all roles | scripted Playwright crawl, described below | **50 / 50 pages clean** |
| Phone layout (iPhone 13 viewport) | scripted overflow check | **15 / 15 pages fit**, after the fixes listed below |
| Visual review after the redesign | full-page screenshots of every page per role, at desktop (1360 px) and phone width, plus night mode | Reviewed by eye. Fixed: clipped selection rings (now an inset style), the sidebar scene covering nav items on short screens, ragged tab rows on phones (now scroll sideways), the level chip overlapping the header on phones, and scenes not following night mode |
| Layout after the "Quiet Desk" redesign | every page per role at 1440 px, main pages at 820 px and 390 px, night mode and Chinese | No page errors and no sideways scrolling. Fixed: shop banner pictures over its title on tablets, class lesson buttons over their heading on phones |
| File reading | PNG (OCR), PDF and DOCX answer keys uploaded through the API | All 4 answers extracted correctly from each file. All three keys waited for teacher review. |

## Unit tests (`server/tests`)

**Marking engine and answer keys**

- Parses a typical answer key, including multiple answers on one line and gaps in the numbering.
- Flags units garbled by OCR, and readings with low confidence.
- Marks subjective answers for manual marking.
- Multiple choice: handles answer formats such as "B", "(b)" and "b) text".
- Numbers: units and tolerance.
- Algebraic equivalence, e.g. `x^2-4x+4+1` matches `(x-2)^2+1`.
- Short text: capitals, spelling slips, accepted alternatives and differences in wording.
- **Never auto-finalises unreadable or subjective answers.**
- Spacing and symbol variants are not marked wrong (`-1<x<4`, `−1 < x < 4`, `x≤3`).
- Rewritten inequalities, and answers with the right numbers written in words (e.g. "x between -1 and 4"), go to the teacher instead of being marked wrong.
- Reads labelled student answers from extracted text.

**Pet shop**

- Each room section sells at most 15 items, and free starter pieces aren't sold.
- Cat owners don't see and can't buy dog things, and the other way round. Both have food and a toy to buy.
- A pet's animal can't be changed, also when its old look is gone. Another breed of it can be bought and worn.
- Items taken off sale can't be bought, but students who own one can still wear it, feed it or place it.

**Activities**

- Concept analysis finds definitions, step sequences and headed lists.
- A document's title line is not treated as a definition.
- Quest map: a stage opens with its first lesson, a star opens the next stop, and the server refuses a locked activity. Played activities, homework and deadlines never lock. A boss level deals one question at a time without its answer, pays once, and costs nothing to lose. Other tutors can't change the map.
- Named maps keep their own rules, moving a topic changes no stars, and deleting a map returns its topics. This week's stop follows the timetable, also with no lesson, a cancelled lesson or a lesson without a topic. The tutor's preview matches what the student gets.
- Publishing several activities is all or none, keeps the order sent, and sends each student one alert for what is new to them.
- All 11 activity types generate and score. Perfect answers score full marks and empty answers score zero.
- Matching and ordering games do not reveal answers through item ids. Answers use per-attempt opaque tokens.
- When the material is too thin, generation gives a clear error instead of inventing content.

**When students see answers, and what the tutor sees (`tests/answers.test.ts`, `e2e/tests/answers.spec.ts`)**

- A failed game shows hints, not answers, in the game, on its results and in the mistake notebook. Opening the answers is refused until a pass or the third try, and while homework can still be done.
- A replay after opening the answers is practice that day and doesn't raise the stars; the next day it does.
- An open question isn't scored, and its model answer isn't sent to the student before the answers open.
- The tutor sees each option chosen per question and every answer of one attempt. A topic must belong to the course.
- French: `manger` and `mange` are wrong for `manges`; `oeufs` is right for `œufs` and the other way round.

**Class schedules and alerts**

- Repeat rules: does not repeat, every N days, weekly on chosen weekdays, every 2 weeks, monthly (months without that date are skipped).
- End repeat on a date, after N classes, or never (planned a year ahead, capped at 500 lessons).
- Alerts go to the teacher and actively enrolled students once each, only inside the alert window; withdrawn students, cancelled and past lessons, and classes with alerts off get nothing.

**Monthly fees (`tests/fees.test.ts`)**

- A per-lesson class charges only for lessons the student attended (present or late); absences are not charged.
- A per-month class charges its fee once, if the student was enrolled at any time that month. Per-term classes are left out.
- Past lessons with no register taken are counted, so the admin is warned that a bill may be short.
- Discounts, extra charges and payments add up to the amount still to pay.

**Finding and tidying activities and answer keys (`tests/library.test.ts`)**

- Archiving keeps classes, deadlines and scores, and restoring brings an activity back exactly. An activity in open or draft homework is left alone and named.
- Moving to another course is refused for anything students or homework already use. Other tutors and students can't change anything.
- Copies of a key are versions: the one confirmed last is current, homework keeps the version it has, and older copies are grouped by the migration without touching anything else.

**Background jobs after a restart (`tests/jobs.test.ts`)**

- A job that was cut off on its last attempt (for example, a scan too big for the server's memory) is marked failed and its uploader is told, instead of being run again and stopping the server again.
- Other interrupted jobs wait a minute before running again, so the site is back first.

**Setting homework (teacher feedback, `tests/homeworkSetup.test.ts`)**

- Pasted questions with a space after a bracket or full stop (`2(x + 5) twice`, `x = 4. Find y`) are not split into extra questions; several short answers on one line still are.
- A question that carries on to the next line keeps its text up to `=>`.
- Algebra such as `4n` or `x = 4` is never stored as a Number, including from AI reading.
- Duplicate multiple-choice options are named ("options A and C are the same"); options that differ only in capitals are allowed.
- An answer key becomes a practice activity (and says what it left out), and an activity becomes an answer key with the right answer types.

## End-to-end tests (`e2e/tests`)

Each run seeds a fresh database in `server/.e2e-data` and starts a separate server on port 4300. The sample password and teacher code are generated per run, and a local SMTP sink (`e2e/mail-sink.ts`) receives emails so tests can read them.


**Videos (`tests/videos.spec.ts`)**

No real video site is reached: a short file stands in for a video link, and a small page that speaks YouTube's player messages stands in for YouTube.

- A tutor makes a video activity, places a question at a moment, is told about a time past the end, and a link that can't play is refused. A video its site refuses, or a file that doesn't open, brings a warning while pasting.
- A student watches (a video file, then YouTube): the video stops at a question, stays there until it is answered, can't be skipped past it, and carries on where it was after a reload. A question with no time comes at the end.
- The instructions stay open beside the video, and *Hear it again* goes back, plays and stops where the video was paused.
- The first time, jumping ahead with Upwise's bar or the player's own controls goes back to the furthest point watched. After watching to the end, and in a tutor's preview, it is allowed.
- A Bilibili video, which can't be paused, shows its questions once the student says they have watched it.
- A tutor puts a video on a lesson; its student plays it from the course page and the calendar. A video link in Materials plays on its page.

By hand on 25 December 2026, a real YouTube video loaded, played, paused, jumped and changed speed with the same messages. A real Vimeo video loaded and reported its length, but was not seen playing in the test browser. Google Drive was not tried.

**Timed, mixed and typed-only homework (`tests/timed-mixed.spec.ts`)**
- A tutor sets one timed homework with four types; a student starts it, does each part and hands in once; each part is marked.
- Paste, drop, cut and copy do nothing in answer boxes, and Chinese input still works.
- When the time ends the last words typed are handed in, also with the page closed (the test moves the clock forward).

**Setting homework (`tests/homework-setup.spec.ts`)**

- A pasted key becomes an activity from the key page; new levels have no difficulty; questions split evenly and move to a level in bulk; two questions are deleted at once; renaming the key renames the linked activity.
- Photo uploads are on for new question homework; Publish stays off until the key is confirmed; publishing without a notification; with a future "Opens" time the notice waits until then.

**Student (Mei)**

- The dashboard shows homework and upcoming classes; today's missions are on the Learning journey.
- `/teach` redirects away, and teacher and admin APIs answer 403 or 404.
- Hands in typed homework:
  - The draft autosaves to the server.
  - Rewards are given.
  - A second hand-in is refused, so there is no double reward.
- Timed essay:
  - Text typed in the editor autosaves and is still there after a reload.
  - A save with a stale version number is refused with a 409 conflict, so a newer draft is never overwritten.
- Shop:
  - Repeating a purchase with the same request id is ignored.
  - Buying an item already owned is refused.
  - An item that costs more than the student has is refused, and the coin balance never goes below zero.
- Finishing an activity faster than the minimum time gives **no** XP and shows "Take your time".
- The pet page renders and the care action works.

**Teacher (Mr Koh)**

- The work queue and classes load, and admin APIs are refused.
- Answer keys:
  - A pasted answer key is extracted into at least 4 items and is **not** confirmed automatically.
  - The review page renders.
  - The key can be confirmed once flagged items are resolved.
- Marking:
  - Release is blocked (400) while an answer is undecided, and the Release button is disabled.
  - The teacher marks each pending answer in the UI, releases, and the status becomes `released`.
- Activities:
  - An activity generated from a material is always a **draft**, and every item carries its source sentence.
  - Publishing it through the UI makes it published.
- Attendance is recorded for a past lesson.
- A teacher cannot open another teacher's class or gradebook (403 or 404).

**Admin (Grace)**

- Overview, timetable, reports, fees, audit and courses load without errors.
- Deleting: an account or a course goes only after its name is typed (the server checks it too), with its work, files and payments; other people's work stays; a tutor's classes pass to the person chosen; nobody can delete themselves; payments picked by mistake are removed together only if the total still matches, and balances return.
- Monthly fees: "Mark paid" settles a student's bill for the month, and a discount added afterwards shows as credit.
- Creating a student:
  - A temporary password is shown, and the new student can sign in with it.
  - They are **forced to choose a new password**: the API refuses changes until they do.
  - Afterwards they get the welcome steps, then the adopt-a-pet step. The action is in the audit log.
- Settings:
  - A reckless auto-mark threshold (0.1) is rejected.
  - Renaming the centre shows up on the public sign-in data.
- Bulk import with one bad row creates **nothing**.

**Class scheduling (`schedule.spec.ts`)**

- An admin creates a class with a custom repeat (weekly on Mon and Wed, ending after 4), a location, a meeting link and the default 30-minute alert. The preview shows 4 classes and exactly those 4 lessons are created with the location and link.
- A link that isn't http(s) is refused in the form and by the API.
- The timetable's month view shows the lessons and marks empty days "No class".
- Changing the repeat to "never" removes the untouched later lessons.
- A lesson starting in 20 minutes sends the teacher an in-app alert, and the lesson page shows the join link.
- One week of a weekly class is cancelled and another is moved from Wednesday to Tuesday; re-applying the class schedule does not bring either back. The moved lesson says where it came from, and the cancelled one can be restored.
- From the timetable's month view, clicking a lesson opens it and "Cancel this lesson" cancels only that date, with a reason.

**Whole-app crawl (manual script, every role, desktop and phone)**

- Every page reachable from the menus was opened as a student, a teacher and an administrator, on a 1360-px screen and an iPhone 13 (276 page visits). No script errors, failed API calls, error boxes, "undefined"/"NaN" text or sideways scrolling were found. CSV exports download correctly.

**Forgotten password (`password-reset.spec.ts`)**

- From the sign-in page, a student requests a link; the email arrives in the SMTP sink.
- A weak password is refused. A strong one is saved and the student is signed in.
- The link then reports it was used, the old password stops working, and the new one works.
- The outgoing-email log never contains the reset link.
- An unknown email gets the same answer, and no email is sent.
- A made-up token is refused, by both the API and the page.
- Checked by hand:
  - On a fresh site, teacher sign-up is refused until an admin sets a code.
  - `npm run seed` refuses to run with `NODE_ENV=production`.

**First run (`onboarding.spec.ts`)**

- `e2e/tests/welcome.spec.ts`: visitors at `/` see the welcome page, its role tabs and pets respond, and it leads to sign-up. Tutor sign-up says so when no sign-up code has been set. Protected links still go to sign-in and come back.
- The sign-in page shows no demo accounts, and switching to 简体中文 and back changes the button text.
- A new teacher registers and goes through the welcome steps in Chinese, then lands on `/teach`:
  - The server has `onboarded: true`, `prefs.lang = "zh"` and the chosen subjects.
  - `/welcome` is not shown a second time.
- Installable site: the manifest is `standalone`, every icon is served, and the service worker is served and skips `/api/`.
- Checked by hand in Chromium:
  - The service worker registers and controls the page.
  - Chrome reports **no installability errors**.
  - Sofia (new student) goes language → year → join a class with its code → tour → `/adopt`.

## Route crawl

A Playwright script signs in as each role and opens every page in the menu. It then follows the first link to each kind of detail page: homework, play, course, material, class, assignment marking, answer key, activity, lesson, submission and student profile. It fails a page on any of these:

- a console error
- an uncaught exception
- an API response of 400 or above
- an error alert on the page
- the "Page not found" page

Result: student 19, teacher 21, admin 10, all clean.

## Bugs found by testing and fixed

| Found by | Problem | Fix |
|---|---|---|
| User report | All data disappeared on every Render deploy or restart: the database was a file on the container's disk, which Render wipes | All data, including uploaded files, now lives in PostgreSQL (`DATABASE_URL`). The server refuses to start without it, and the sample-data script refuses to touch a database holding real accounts |
| Crawl after the move | Admin overview showed "[object Object]%" for attendance | The value is now awaited before the page gets it |
| SQL check after the move | 16 statements written for SQLite were invalid in PostgreSQL (stricter grouping, ambiguous column names, untyped parameters) | Rewritten and re-checked |
| Code review of the move | Double-clicks or two tabs could race (essay saves and submits, pet care, adopting, buying, finishing an activity) | Each of these now takes a short per-item lock inside its transaction |
| User report | On a laptop the calendar pages scrolled, and the lesson dialog was cut off inside the calendar card | Calendar pages now fit the window on laptops (long lists scroll inside their panel); dialogs open above the whole page. Test checks there is no page scroll at 1360 × 900. |
| User report | Archived classes could not be found again | Courses & classes has an "Archived" section with Restore. Test archives and restores a class. |
| Code review | The Courses page showed a blank "When" column and could save a custom repeat as plain weekly | The course list now includes each class's schedule and repeat rule |
| Full E2E run | The suite hit the sign-in limit (30 per 15 min) | Test servers may raise it with `AUTH_RATE_LIMIT`; production always keeps 30 |
| Full E2E run (intermittent) | In any dialog, a background refresh of the page behind it moved the cursor back to the first field, so typing could land in the wrong box | The dialog focuses its first field once when it opens, and never again while open |
| Code review of the class editor | Re-opening a class with a custom repeat (e.g. Mon + Wed) showed and saved it as plain weekly | Class lists now include the saved repeat rule |
| Scheduling test | Re-applying a class schedule re-created a lesson that had been moved or cancelled for one week | Each lesson remembers which occurrence it belongs to; that occurrence is never re-created |
| Visual check of the timetable | Month view left gaps, cut names short and showed "Online link" on two lines | New month grid: every day of the visible weeks, two-line entries, small link icon |
| User report | The old logo stayed after an update (browser and home-screen icon caches) | Icon and manifest URLs are versioned; the page itself is never cached |
| Visual check | Lesson change notices showed raw times like `2027-01-27T08:00:00.000Z` | Times are written as "Wed 27 Jan, 16:00" in the centre's time zone |
| Visual check of the marking screen | "x between -1 and 4" for `-1 < x < 4` was **auto-marked wrong at 80% confidence** | Answers with the expected numbers written in words now go to review. Longer answers that don't match stay below the auto-final threshold. Regression test added. |
| Earlier test pass | `-1<x<4` vs `-1 < x < 4` was marked wrong | Matching now ignores spacing and symbol forms. Rewritten inequalities go to review. |
| Test review | Matching and ordering games leaked answers through item ids | Per-attempt opaque tokens, decoded on the server. Test added. |
| Test review | Submitting an essay with a stale version silently dropped the latest edits | Now a 409 conflict, and the student chooses which version to keep |
| Generator output | A material's title line ("Vocabulaire — La routine quotidienne") became a flashcard | The first heading line is skipped. Test added. |
| Code review | Regenerating a pasted-text activity left it stuck at "generating" | The input is validated before the status changes |
| Admin E2E | A temporary password was not enforced | Server blocks changes until the password is changed. The client redirects to Settings. |
| Admin E2E | A new student with a temporary password looped between Settings and Adopt | The gates are now checked in order |
| Phone check | Long titles and wide tables pushed three pages wider than the screen | Grid children can now shrink. Section content scrolls horizontally when needed. |
| User report | After creating a student and trying their sign-in, the admin window showed "That didn't load / Not found." One sign-in is shared by every window of a browser, so signing in as the student replaced the admin everywhere. | Other open windows now notice the change and switch to the signed-in person's own pages (student or teacher). The server refuses requests from a window still showing someone else. New E2E tests cover a teacher and a student. Tip: to stay signed in as admin while trying another account, use a private/incognito window. |
| User report | Empty spaces beside longer columns and too much scrolling | Cards now pack into the shortest column (`components/Flow.tsx`), side panes stay in view (`.side-pane`), and the pet room is sized by the window height. A new E2E test checks a 1264 x 664 laptop. |

## Not covered by automated tests

These parts are implemented but were **not** exercised end to end in this environment.

- **Live AI providers.** No API key is configured here. The AI layer's "not configured" paths are tested and the UI states them honestly. Calls to Anthropic or OpenAI-compatible endpoints were not made.
- **SMTP delivery.** No mail server here. Emails are logged with the status `not_configured`.
- **Offline essay writing.** The local backup and resync code is in place, but going offline was not simulated in E2E. Autosave, reload recovery and the version conflict are covered.
- **Time running out on an essay.** The server sweeper and the auto-submit on expiry were not run to completion in E2E, because that would mean waiting for the timer.
- **Each activity player in the browser.** All 11 types are covered by unit tests for generation and scoring, and one published activity was opened in the crawl. Playing each type through the UI was not automated.
- **Handwriting OCR on real handwriting.** OCR was verified on a clean rendered image. Real handwriting is read less reliably, which is why low-confidence readings go to teacher review.
- **Accessibility.** The app uses labelled form controls, a skip link, focus styles, keyboard-operable controls and reduced-motion support. No automated axe audit or screen-reader pass was done.
- **Load and concurrency** beyond a single centre.

## How to rerun

```bash
npm run typecheck
```

Both test suites need a PostgreSQL server. They work in their own throwaway schemas (`upwise_test_*` and `upwise_e2e`), so they never touch the data in your main schema. Use a development database anyway, never your live one.

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/upwise npm test
```

```bash
E2E_DATABASE_URL=postgres://postgres:postgres@localhost:5432/upwise npm run test:e2e
```
