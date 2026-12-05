import { test } from "node:test";
import assert from "node:assert/strict";
import { expand, describe, RepeatRule } from "../src/lib/recurrence.js";

const r = (x: any) => RepeatRule.parse(x);

test("does not repeat → one day", () => assert.deepEqual(expand(r({ freq: "none" }), "2027-01-04", "2027-03-01"), ["2027-01-04"]));
test("daily every 2 days until a date", () => assert.deepEqual(expand(r({ freq: "daily", interval: 2 }), "2027-01-04", "2027-01-10"), ["2027-01-04", "2027-01-06", "2027-01-08", "2027-01-10"]));
test("weekly on Mon+Wed, after 5", () => assert.deepEqual(expand(r({ freq: "weekly", days: [0, 2], ends: "after", count: 5 }), "2027-01-04", null), ["2027-01-04", "2027-01-06", "2027-01-11", "2027-01-13", "2027-01-18"]));
test("weekly skips days before the start in the first week", () => assert.deepEqual(expand(r({ freq: "weekly", days: [0, 4], ends: "after", count: 3 }), "2027-01-06", null), ["2027-01-08", "2027-01-11", "2027-01-15"]));
test("every 2 weeks defaults to the start weekday", () => assert.deepEqual(expand(r({ freq: "weekly", interval: 2 }), "2027-01-05", "2027-02-05"), ["2027-01-05", "2027-01-19", "2027-02-02"]));
test("monthly on the 31st skips short months", () => assert.deepEqual(expand(r({ freq: "monthly" }), "2027-01-31", "2027-06-30"), ["2027-01-31", "2027-03-31", "2027-05-31"]));
test("never ends is capped at a year", () => { const d = expand(r({ freq: "weekly", ends: "never" }), "2027-01-04", null); assert.equal(d.length, 53); assert.ok(d.at(-1)! <= "2028-01-04"); });
test("ends on a date before the start → nothing", () => assert.deepEqual(expand(r({ freq: "daily" }), "2027-01-04", "2027-01-01"), []));
test("describe", () => { assert.equal(describe(r({ freq: "weekly", interval: 2, days: [2, 0] }), "2027-01-04"), "Every 2 weeks on Mon, Wed"); assert.equal(describe(r({ freq: "monthly" }), "2027-01-15"), "Every month on day 15"); });
