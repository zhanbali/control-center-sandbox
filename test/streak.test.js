import { test } from "node:test";
import assert from "node:assert/strict";
import { currentStreak, longestStreak, weeklyStreak, localDate } from "../src/streak.js";

test("counts consecutive days ending today", () => {
  assert.equal(currentStreak(["2026-11-20", "2026-11-21", "2026-11-22"], "2026-11-22"), 3);
});

test("a streak ending yesterday is still alive", () => {
  assert.equal(currentStreak(["2026-11-20", "2026-11-21"], "2026-11-22"), 2);
});

test("a gap of two days resets the streak", () => {
  assert.equal(currentStreak(["2026-11-18", "2026-11-19"], "2026-11-22"), 0);
});

test("duplicates and order do not matter", () => {
  assert.equal(currentStreak(["2026-11-22", "2026-11-21", "2026-11-22"], "2026-11-22"), 2);
});

test("crosses month boundaries", () => {
  assert.equal(currentStreak(["2026-10-31", "2026-11-01"], "2026-11-01"), 2);
});

test("longest streak finds the best run anywhere", () => {
  assert.equal(longestStreak(["2026-01-01", "2026-01-02", "2026-01-03", "2026-02-01", "2026-02-02"]), 3);
  assert.equal(longestStreak([]), 0);
});

// Strict YYYY-MM-DD validation: bad dates must throw RangeError naming the value.
const BAD_DATES = ["2026-02-30", "2025-02-29", "2026-1-5", "yesterday", ""];

for (const bad of BAD_DATES) {
  test(`currentStreak rejects bad check-in ${JSON.stringify(bad)}`, () => {
    assert.throws(
      () => currentStreak([bad], "2026-03-02"),
      (e) => e instanceof RangeError && e.message.includes(bad),
    );
  });

  test(`currentStreak rejects bad today ${JSON.stringify(bad)}`, () => {
    assert.throws(
      () => currentStreak(["2026-03-01"], bad),
      (e) => e instanceof RangeError && e.message.includes(bad),
    );
  });

  test(`weeklyStreak rejects bad check-in ${JSON.stringify(bad)}`, () => {
    assert.throws(
      () => weeklyStreak([bad], "2026-03-02"),
      (e) => e instanceof RangeError && e.message.includes(bad),
    );
  });

  test(`weeklyStreak rejects bad today ${JSON.stringify(bad)}`, () => {
    assert.throws(
      () => weeklyStreak(["2026-03-01"], bad),
      (e) => e instanceof RangeError && e.message.includes(bad),
    );
  });

  test(`longestStreak rejects bad date ${JSON.stringify(bad)}`, () => {
    assert.throws(
      () => longestStreak(["2026-03-01", bad]),
      (e) => e instanceof RangeError && e.message.includes(bad),
    );
  });
}

test("valid leap day 2024-02-29 is accepted", () => {
  assert.equal(currentStreak(["2024-02-28", "2024-02-29"], "2024-03-01"), 2);
  assert.equal(longestStreak(["2024-02-28", "2024-02-29", "2024-03-01"]), 3);
});

// Weekly streaks. 2026-11-23 is a Monday; 2026-12-28 is a Monday, 2027-01-03 a Sunday.
test("weeklyStreak counts consecutive met weeks (Monday start)", () => {
  const c = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-23", "2026-11-24", "2026-11-25"];
  assert.equal(weeklyStreak(c, "2026-11-25"), 3);
});

test("weeklyStreak: unmet current week keeps last week's streak", () => {
  const c = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-23"];
  assert.equal(weeklyStreak(c, "2026-11-24"), 2);
});

test("weeklyStreak: a gap week breaks the streak", () => {
  const c = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-09", "2026-11-10", "2026-11-16", "2026-11-17", "2026-11-18"];
  assert.equal(weeklyStreak(c, "2026-11-18"), 1);
});

test("weeklyStreak: duplicates do not count as extra days", () => {
  assert.equal(weeklyStreak(["2026-11-16", "2026-11-16", "2026-11-16", "2026-11-17"], "2026-11-18"), 0);
});

test("weeklyStreak: empty history is 0", () => {
  assert.equal(weeklyStreak([], "2026-11-18"), 0);
});

test("weeklyStreak: minDays option", () => {
  assert.equal(weeklyStreak(["2026-11-16", "2026-11-09"], "2026-11-18", { minDays: 1 }), 2);
  const all = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"];
  assert.equal(weeklyStreak(all, "2026-11-22", { minDays: 7 }), 1);
  assert.equal(weeklyStreak(all.slice(1), "2026-11-22", { minDays: 7 }), 0);
});

test("weeklyStreak rejects bad options", () => {
  for (const minDays of [0, 8, 1.5, "3"]) assert.throws(() => weeklyStreak([], "2026-11-18", { minDays }), RangeError);
  for (const weekStartsOn of [-1, 7, "1", 1.5]) assert.throws(() => weeklyStreak([], "2026-11-18", { weekStartsOn }), RangeError);
});

test("weeklyStreak: weekStartsOn 0 starts weeks on Sunday", () => {
  const c = ["2026-11-15", "2026-11-16", "2026-11-17"]; // Sun, Mon, Tue
  assert.equal(weeklyStreak(c, "2026-11-18", { weekStartsOn: 0 }), 1);
  assert.equal(weeklyStreak(c, "2026-11-18"), 0); // Sunday belongs to the previous Monday week
});

test("weeklyStreak: year boundary, Monday start", () => {
  const prev = ["2026-12-21", "2026-12-22", "2026-12-23"];
  const split = ["2026-12-30", "2026-12-31", "2027-01-01"]; // week 2026-12-28..2027-01-03
  assert.equal(weeklyStreak([...prev, ...split], "2027-01-02"), 2);
  // A week split across the boundary counts as one week.
  assert.equal(weeklyStreak(["2026-12-31", "2027-01-01", "2027-01-02"], "2027-01-02"), 1);
});

test("weeklyStreak: year boundary, Sunday start", () => {
  const prev = ["2026-12-20", "2026-12-21", "2026-12-22"]; // week 2026-12-20..2026-12-26
  const split = ["2026-12-27", "2026-12-31", "2027-01-01"]; // week 2026-12-27..2027-01-02
  // today is Sunday 2027-01-03: the new week is unmet, the streak lives on from last week.
  assert.equal(weeklyStreak([...prev, ...split], "2027-01-03", { weekStartsOn: 0 }), 2);
});

test("weeklyStreak: leap week counts", () => {
  assert.equal(weeklyStreak(["2024-02-27", "2024-02-28", "2024-02-29"], "2024-03-01"), 1);
});

test("weeklyStreak: future check-ins do not count", () => {
  assert.equal(weeklyStreak(["2026-11-23", "2026-11-25", "2026-11-27"], "2026-11-23"), 0);
});

test("weeklyStreak: dates before 1970 use the correct weekday", () => {
  // 1969-12-29 is a Monday; 1969-12-28 a Sunday.
  assert.equal(weeklyStreak(["1969-12-29", "1969-12-30", "1969-12-31"], "1970-01-02"), 1);
  const c = ["1969-12-28", "1969-12-29", "1969-12-30"];
  assert.equal(weeklyStreak(c, "1969-12-31"), 0);
  assert.equal(weeklyStreak(c, "1969-12-31", { weekStartsOn: 0 }), 1);
});

// localDate: expected dates are worked out by hand from the zone's UTC offset
// at that moment (not from localDate itself).
const utc = (y, mo, d, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s);

const LOCAL_DATE_CASES = [
  // near midnight: one second either side, in zones east and west of UTC
  ["UTC just before midnight", utc(2026, 11, 22, 23, 59, 59), "UTC", "2026-11-22"],
  ["UTC at midnight", utc(2026, 11, 23, 0, 0, 0), "UTC", "2026-11-23"],
  ["Paris (UTC+1) 23:00Z is already next day", utc(2026, 12, 31, 23, 0, 0), "Europe/Paris", "2027-01-01"],
  ["Paris (UTC+1) 22:59:59Z is still same day", utc(2026, 12, 31, 22, 59, 59), "Europe/Paris", "2026-12-31"],
  ["Los Angeles (UTC-8) 07:59:59Z is previous day", utc(2026, 12, 1, 7, 59, 59), "America/Los_Angeles", "2026-11-30"],
  ["Los Angeles (UTC-8) 08:00Z is local midnight", utc(2026, 12, 1, 8, 0, 0), "America/Los_Angeles", "2026-12-01"],
  ["Kolkata (UTC+5:30) 18:29:59Z", utc(2026, 5, 10, 18, 29, 59), "Asia/Kolkata", "2026-05-10"],
  ["Kolkata (UTC+5:30) 18:30Z", utc(2026, 5, 10, 18, 30, 0), "Asia/Kolkata", "2026-05-11"],
  ["leap day in New York", utc(2024, 2, 29, 4, 59, 59), "America/New_York", "2024-02-28"],
  ["leap day starts in New York", utc(2024, 2, 29, 5, 0, 0), "America/New_York", "2024-02-29"],
  ["UTC and epoch", 0, "UTC", "1970-01-01"],
  ["before 1970 in New York (UTC-5)", utc(1969, 7, 1, 3, 0, 0), "America/New_York", "1969-06-30"],
  // DST: spring forward (New York, 2026-03-08 07:00Z) and fall back (2026-11-01 06:00Z)
  ["New York before spring forward (UTC-5)", utc(2026, 3, 8, 4, 59, 59), "America/New_York", "2026-03-07"],
  ["New York local midnight before spring forward", utc(2026, 3, 8, 5, 0, 0), "America/New_York", "2026-03-08"],
  ["New York after spring forward (UTC-4): 03:59:59Z is still Mar 8", utc(2026, 3, 9, 3, 59, 59), "America/New_York", "2026-03-08"],
  ["New York after spring forward (UTC-4): 04:00Z is Mar 9", utc(2026, 3, 9, 4, 0, 0), "America/New_York", "2026-03-09"],
  ["New York summer midnight (UTC-4) 03:59:59Z", utc(2026, 11, 1, 3, 59, 59), "America/New_York", "2026-10-31"],
  ["New York 04:00Z is Nov 1 00:00 (UTC-4)", utc(2026, 11, 1, 4, 0, 0), "America/New_York", "2026-11-01"],
  ["New York after fall back (UTC-5): 04:59:59Z is 23:59:59 on Nov 1", utc(2026, 11, 2, 4, 59, 59), "America/New_York", "2026-11-01"],
  ["New York after fall back (UTC-5): 05:00Z is Nov 2", utc(2026, 11, 2, 5, 0, 0), "America/New_York", "2026-11-02"],
  // DST that skips local midnight itself (Sao Paulo, 2018-11-04: 00:00 -> 01:00)
  ["Sao Paulo 02:59:59Z, last second before the skipped hour (UTC-3)", utc(2018, 11, 4, 2, 59, 59), "America/Sao_Paulo", "2018-11-03"],
  ["Sao Paulo 03:00Z is 01:00 Nov 4 (UTC-2)", utc(2018, 11, 4, 3, 0, 0), "America/Sao_Paulo", "2018-11-04"],
  // date line
  ["Kiritimati (UTC+14) is a day ahead of UTC", utc(2026, 6, 15, 10, 0, 0), "Pacific/Kiritimati", "2026-06-16"],
  ["Kiritimati (UTC+14) 09:59:59Z", utc(2026, 6, 15, 9, 59, 59), "Pacific/Kiritimati", "2026-06-15"],
  ["Pago Pago (UTC-11) is a day behind UTC", utc(2026, 6, 15, 10, 59, 59), "Pacific/Pago_Pago", "2026-06-14"],
  ["Pago Pago (UTC-11) 11:00Z is local midnight", utc(2026, 6, 15, 11, 0, 0), "Pacific/Pago_Pago", "2026-06-15"],
  ["same instant, both sides of the date line", utc(2026, 6, 15, 10, 30, 0), "Pacific/Pago_Pago", "2026-06-14"],
  ["same instant, other side (Kiritimati)", utc(2026, 6, 15, 10, 30, 0), "Pacific/Kiritimati", "2026-06-16"],
  // Samoa moved across the date line: 2011-12-30 never happened there (UTC-10 -> UTC+14)
  ["Apia before the date line jump (UTC-10)", utc(2011, 12, 30, 9, 59, 59), "Pacific/Apia", "2011-12-29"],
  ["Apia after the date line jump (UTC+14): 2011-12-30 is skipped", utc(2011, 12, 30, 10, 0, 0), "Pacific/Apia", "2011-12-31"],
];

for (const [name, instant, zone, expected] of LOCAL_DATE_CASES) {
  test(`localDate: ${name}`, () => {
    assert.equal(localDate(instant, zone), expected);
    assert.equal(localDate(new Date(instant), zone), expected); // Date and number agree
  });
}

test("localDate: output feeds the streak functions", () => {
  const checkIns = [utc(2026, 11, 21, 23, 30), utc(2026, 11, 22, 23, 30)].map((i) => localDate(i, "America/New_York"));
  assert.deepEqual(checkIns, ["2026-11-21", "2026-11-22"]);
  assert.equal(currentStreak(checkIns, "2026-11-22"), 2);
});

test("localDate: pads years below 1000 and accepts the ends of years 1 to 9999", () => {
  assert.equal(localDate(utc(2026, 1, 1), "UTC").length, 10);
  assert.equal(localDate(-62135596800000, "UTC"), "0001-01-01");
  assert.equal(localDate(253402300799999, "UTC"), "9999-12-31");
});

test("localDate: invalid instants throw RangeError", () => {
  for (const bad of [new Date(NaN), NaN, Infinity, -Infinity, undefined, null, "2026-11-22", "2026-11-22T10:00:00Z", {}, 8.64e15, 253402300800000, -62135596800001]) {
    assert.throws(() => localDate(bad, "UTC"), RangeError, `instant ${String(bad)}`);
  }
});

test("localDate: invalid or missing time zones throw RangeError", () => {
  for (const bad of ["Nope/Zone", "Europe/Atlantis", "", " ", "+05:30", "-08:00", undefined, null, 5, {}]) {
    assert.throws(() => localDate(0, bad), RangeError, `time zone ${String(bad)}`);
  }
  assert.throws(() => localDate(0), RangeError); // both arguments are required
  assert.throws(() => localDate(), RangeError);
});

test("localDate: milliseconds count (Date and number, 1 ms before and at midnight)", () => {
  assert.equal(localDate(new Date(utc(2026, 11, 22, 23, 59, 59) + 999), "UTC"), "2026-11-22");
  assert.equal(localDate(new Date(utc(2026, 11, 23)), "UTC"), "2026-11-23");
  assert.equal(localDate(new Date(utc(2026, 11, 23) - 1), "UTC"), "2026-11-22");
});
