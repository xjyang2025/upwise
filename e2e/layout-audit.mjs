// Layout audit: opens every page for every role at many window sizes and reports layout faults:
// sideways page overflow, a desktop page taller than the window, content cut off inside a box, panels squashed too small to use, text spilling
// out of buttons and chips, controls hidden behind the phone navigation bar, and console/page errors.
// It also opens every tab on each page, and the "new/add/upload" dialogs, and checks those too.
//
// Usage: start a seeded server, then
//   BASE=http://localhost:4400 PASSWORD=... node layout-audit.mjs [quick]
// Exits non-zero when it finds a problem. `quick` checks fewer window sizes.
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:4400";
const PASSWORD = process.env.PASSWORD ?? "Upwise2026!";
const QUICK = process.argv.includes("quick");
const VIEWPORTS = QUICK
  ? [[1440, 900], [1180, 600], [390, 844]]
  : [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1180, 600], [1024, 640], [1024, 540], [820, 1180], [768, 1024], [390, 844], [360, 640]];
const USERS = { student: "mei.chen@upwise.demo", teacher: "rachel.tan@upwise.demo", admin: "grace.ho@upwise.demo", newbie: "aisha.rahman@upwise.demo" };

async function login(ctx, email) {
  const r = await ctx.request.post(`${BASE}/api/auth/login`, { headers: { "x-upwise": "1" }, data: { email, password: PASSWORD } });
  if (!r.ok()) throw new Error(`login ${email}: ${r.status()}`);
}
async function get(ctx, path) {
  const r = await ctx.request.get(`${BASE}/api${path}`, { headers: { "x-upwise": "1" } });
  return r.ok() ? r.json() : null;
}
const first = (xs, f = () => true) => (Array.isArray(xs) ? xs.find(f) : undefined);

/** Every page a role can open, with real ids filled in from the API. */
async function routesFor(role, ctx) {
  if (role === "public") return ["/login", "/register", "/forgot-password", "/reset-password?token=x"];
  if (role === "newbie") return ["/welcome"];
  const asg = await get(ctx, "/assignments"), acts = await get(ctx, "/activities"), mats = await get(ctx, "/materials");
  const threads = await get(ctx, "/threads");
  const common = ["/calendar", "/messages", ...(threads?.[0] ? [`/messages/${threads[0].id}`] : []), "/announcements", "/settings", "/no-such-page"];
  if (role === "student") {
    const courses = await get(ctx, "/courses");
    const essay = first(asg, (a) => a.kind === "essay");
    return ["/", "/homework", ...(asg ?? []).slice(0, 3).map((a) => `/homework/${a.id}`), ...(essay ? [`/write/${essay.id}`] : []),
      "/activities", ...(acts ?? []).slice(0, 2).map((a) => `/play/${a.id}`), "/courses", ...(courses?.[0] ? [`/courses/${courses[0].id}`] : []),
      "/materials", ...(mats?.[0] ? [`/materials/${mats[0].id}`] : []), "/planner", "/mistakes", "/grades", "/journey", "/pet", "/pet/shop", ...common];
  }
  const classes = await get(ctx, "/classes"), keys = await get(ctx, "/answer-keys");
  const k = classes?.[0] ? await get(ctx, `/classes/${classes[0].id}`) : null;
  const lessons = await get(ctx, `/lessons?from=${encodeURIComponent(new Date(Date.now() - 30 * 864e5).toISOString())}`);
  let sub = null;
  for (const a of asg ?? []) { const d = await get(ctx, `/assignments/${a.id}`); sub = first(d?.students, (s) => s.submission?.submitted_at)?.submission?.id; if (sub) break; }
  const teach = ["/teach", "/teach/classes", ...(k ? [`/teach/classes/${k.id}`] : []), ...(lessons?.[0] ? [`/teach/lessons/${lessons[0].id}`] : []),
    "/teach/materials", ...(mats?.[0] ? [`/materials/${mats[0].id}`] : []), "/teach/answer-keys", ...(keys?.[0] ? [`/teach/answer-keys/${keys[0].id}`] : []),
    "/teach/assignments", "/teach/assignments/new", ...(asg?.[0] ? [`/teach/assignments/${asg[0].id}`, `/teach/assignments/${asg[0].id}/edit`] : []),
    ...(sub ? [`/teach/submissions/${sub}`] : []), "/teach/activities", ...(acts?.[0] ? [`/teach/activities/${acts[0].id}`] : []),
    "/teach/gradebook", ...(k?.roster?.[0] ? [`/teach/students/${k.roster[0].id}`] : []), "/teach/assistant"];
  if (role === "teacher") return [...teach, ...common];
  return ["/admin", "/admin/users", "/admin/courses", "/admin/timetable", "/admin/fees", "/admin/reports", "/admin/settings", "/admin/audit", ...teach, ...common];
}

/** Runs in the page: returns a list of layout problems in what is on screen now. */
function inspect() {
  const out = [], W = window.innerWidth, H = window.innerHeight;
  const desc = (el) => {
    let s = el.tagName.toLowerCase();
    const c = typeof el.className === "string" ? el.className.split(/\s+/).filter((x) => x && !x.includes(":")).slice(0, 3).join(".") : "";
    if (c) s += "." + c;
    const tour = el.closest("[data-tour]")?.getAttribute("data-tour");
    const title = el.closest(".window, [role=dialog]")?.querySelector(".window-bar h2, h2")?.textContent?.trim();
    const text = (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${s}${tour ? ` @${tour}` : ""}${title ? ` in “${title}”` : ""}${text ? ` “${text}”` : ""}`;
  };
  const visible = (el, cs) => cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05;
  const scrollable = (cs, ax) => /auto|scroll/.test(ax === "x" ? cs.overflowX : cs.overflowY);
  const de = document.documentElement;
  if (de.scrollWidth > W + 1) out.push(`page scrolls sideways (${de.scrollWidth}px wide in a ${W}px window)`);
  // Desktop pages fit the window: long content scrolls inside its panel, never the whole page.
  if (W >= 1024 && H >= 500 && de.scrollHeight > H + 1) out.push(`page is taller than the window (${de.scrollHeight}px in a ${H}px window)`);
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest("[aria-hidden=true], svg, .ProseMirror, .lq-room, .sr-only")) continue;
    const cs = getComputedStyle(el);
    if (!visible(el, cs)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    // Content cut off by a box that hides overflow and can't be scrolled.
    const clipY = /hidden|clip/.test(cs.overflowY), clipX = /hidden|clip/.test(cs.overflowX);
    if ((clipY || clipX) && !/truncate|line-clamp|text-ellipsis/.test(el.className) && cs.textOverflow !== "ellipsis" && !cs.webkitLineClamp?.match(/\d/)) {
      for (const k of el.querySelectorAll("a, button, input, select, textarea, h1, h2, h3, p, li, td, label")) {
        const kcs = getComputedStyle(k); if (!visible(k, kcs) || k.closest(".sr-only, [aria-hidden=true]")) continue;
        const kr = k.getBoundingClientRect(); if (kr.width < 2 || kr.height < 2) continue;
        // Only count it if no scrollable box between the clipper and the child would let the user reach it.
        let p = k.parentElement, scroll = false;
        while (p && p !== el) { const pcs = getComputedStyle(p); if (scrollable(pcs, "y") || scrollable(pcs, "x")) { scroll = true; break; } p = p.parentElement; }
        if (scroll) continue;
        if ((clipY && kr.top >= r.bottom - 1 && kr.top < H) || (clipY && kr.bottom > r.bottom + 4 && kr.top < r.bottom && kr.height > 12) || (clipX && kr.left >= r.right - 1)) {
          out.push(`cut off: ${desc(k)} is hidden by ${desc(el)}`); break;
        }
      }
    }
    // A scrolling panel squeezed so small it is unusable.
    if (scrollable(cs, "y") && el.scrollHeight > el.clientHeight + 8 && el.clientHeight < 90 && r.width > 120 && !/^(textarea|select)$/i.test(el.tagName))
      out.push(`squashed panel (${Math.round(el.clientHeight)}px tall, needs ${el.scrollHeight}px): ${desc(el)}`);
    // Something sticking out past the right edge of the window.
    if (r.right > W + 2 && cs.position !== "fixed") {
      let p = el.parentElement, inScroll = false;
      while (p) { if (scrollable(getComputedStyle(p), "x")) { inScroll = true; break; } p = p.parentElement; }
      if (!inScroll) out.push(`off the right edge by ${Math.round(r.right - W)}px: ${desc(el)}`);
    }
    // Text spilling out of a button, chip or tab (measured from the text itself, not decorations).
    if (el.matches("button, a.btn, .chip, [role=tab]") && !/hidden|clip|auto|scroll/.test(cs.overflowX)) {
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.closest(".sr-only")) continue;
        // Text deliberately cut short with an ellipsis inside the control is fine.
        let cut = false; for (let p = n.parentElement; p && p !== el; p = p.parentElement) { const pcs = getComputedStyle(p); if (/hidden|clip/.test(pcs.overflowX) || pcs.textOverflow === "ellipsis") { cut = true; break; } }
        if (cut) continue;
        const rg = document.createRange(); rg.selectNodeContents(n); const tr = rg.getBoundingClientRect();
        if (tr.width && (tr.right > r.right + 1 || tr.left < r.left - 1)) { out.push(`text spills out of ${desc(el)}`); break; }
      }
    }
    // A control covered by something else (e.g. the phone navigation bar) that scrolling can't move it out from under.
    if (el.matches("a[href], button, input:not([type=hidden]), textarea, select, [role=tab]") && r.top >= 0 && r.bottom <= H && r.left >= 0 && r.right <= W) {
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let inView = true;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const pcs = getComputedStyle(p);
        if (/auto|scroll|hidden|clip/.test(pcs.overflowY + pcs.overflowX)) { const pr = p.getBoundingClientRect(); if (cx < pr.left || cx > pr.right || cy < pr.top || cy > pr.bottom) { inView = false; break; } }
      }
      const dialog = document.querySelector("[role=dialog]");
      const top = inView && document.elementFromPoint(cx, cy);
      if (top && !el.contains(top) && !top.contains(el) && !(dialog && !dialog.contains(el)) && !top.closest("[role=tooltip], .tour-pop")) {
        let fixed = null;
        for (let p = top; p; p = p.parentElement) { const pp = getComputedStyle(p).position; if (pp === "fixed" || pp === "sticky") { fixed = p; break; } }
        let ok = false;
        if (fixed && !fixed.contains(el)) {
          const fr = fixed.getBoundingClientRect();
          ok = fr.top > H / 2 ? de.scrollHeight - (window.scrollY + H) >= r.bottom - fr.top : window.scrollY >= fr.bottom - r.top;
          // Scrolled content passing under a sticky header or the nav is normal; only flag when it can't get clear.
          if (!ok) { let sc = el.parentElement; while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement; if (sc && sc !== document.scrollingElement) ok = true; }
        }
        if (!ok) out.push(`covered by ${desc(fixed ?? top)}: ${desc(el)}`);
      }
    }
  }
  // Text overlapping other text (e.g. a footer drawn over content).
  const blocks = document.querySelector("[role=dialog]") ? [] : [...document.querySelectorAll("footer, header")].filter((e) => e.getBoundingClientRect().height > 0);
  for (const b of blocks) {
    const br = b.getBoundingClientRect();
    for (const t of document.querySelectorAll("main h1, main h2, main p, main li, main a, main button")) {
      if (b.contains(t) || t.contains(b) || t.closest("[aria-hidden=true]")) continue;
      const tr = t.getBoundingClientRect();
      if (tr.width && tr.height && tr.left < br.right && tr.right > br.left && tr.top < br.bottom - 2 && tr.bottom > br.top + 2 && getComputedStyle(b).position !== "fixed" && getComputedStyle(b).position !== "sticky") {
        out.push(`overlaps the ${b.tagName.toLowerCase()}: ${desc(t)}`); break;
      }
    }
  }
  return [...new Set(out)];
}

const problems = new Map(); // message -> [where]
const note = (where, msg) => { if (!problems.has(msg)) problems.set(msg, []); problems.get(msg).push(where); };

async function audit(role) {
  const browser = await chromium.launch();
  for (const [w, h] of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript(() => localStorage.setItem("upwise:tours", "off"));
    if (USERS[role]) await login(ctx, USERS[role]);
    const routes = await routesFor(role, ctx);
    const page = await ctx.newPage();
    let errs = [];
    page.on("pageerror", (e) => errs.push(`page error: ${String(e).slice(0, 160)}`));
    page.on("console", (m) => { if (m.type() === "error" && !/status of (401|404)/.test(m.text())) errs.push(`console: ${m.text().slice(0, 160)}`); });
    for (const path of routes) {
      const where = `${role} ${w}×${h} ${path}`;
      errs = [];
      await page.goto(BASE + path, { waitUntil: "networkidle" }).catch((e) => note(where, `failed to load: ${e.message.slice(0, 80)}`));
      await page.waitForTimeout(250);
      const check = async (label) => { for (const m of await page.evaluate(inspect)) note(`${where}${label}`, m); };
      await check("");
      // Every tab on the page.
      const tabs = await page.locator("[role=tab]:visible").all();
      for (let i = 0; i < Math.min(tabs.length, 12); i++) {
        const name = (await tabs[i].innerText().catch(() => "")).trim().slice(0, 24);
        if (await tabs[i].getAttribute("aria-selected") === "true") continue;
        await tabs[i].click({ timeout: 2000 }).catch(() => {});
        await page.waitForTimeout(250);
        await check(` [tab ${name}]`);
      }
      // Dialogs opened by the page's "new / add / upload" buttons (opening them changes nothing).
      if (w === 1440 || w === 390 || w === 1180) {
        const openers = await page.locator("main button:visible").filter({ hasText: /^\s*(New|Add|Upload|Import|Record|Make|Join|Plan|Generate)\b/i }).all();
        for (const b of openers.slice(0, 4)) {
          const name = (await b.innerText().catch(() => "")).trim().slice(0, 24);
          await b.click({ timeout: 2000 }).catch(() => {});
          await page.waitForTimeout(300);
          if (await page.locator("[role=dialog]").count()) { await check(` [dialog ${name}]`); await page.keyboard.press("Escape"); await page.waitForTimeout(200); }
        }
      }
      for (const e of errs) note(where, e);
    }
    await ctx.close();
  }
  await browser.close();
}

const roles = (process.env.ROLES ?? "public,newbie,student,teacher,admin").split(",");
await Promise.all(roles.map((r) => audit(r).catch((e) => note(r, `audit crashed: ${e.message}`))));
const list = [...problems.entries()].sort((a, b) => b[1].length - a[1].length);
for (const [msg, where] of list) console.log(`\n✘ ${msg}\n   ${where.length} place(s): ${where.slice(0, 6).join(" | ")}${where.length > 6 ? " | …" : ""}`);
console.log(`\n${list.length ? `${list.length} distinct problem(s)` : "No layout problems found."}`);
process.exit(list.length ? 1 : 0);
