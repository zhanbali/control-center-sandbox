# control-center-sandbox

A small, disposable project used to test the Multi-AI Control Center end to end: Claude cloud sessions change it, CI checks it, Codex reviews it, and the owner merges or discards the result.

Nothing here is production code, and nothing here holds secrets. Feel free to break it.

- `src/streak.js`: habit streak calculations (`currentStreak`, `longestStreak`, `weeklyStreak`: consecutive weeks with at least N check-in days, default 3, weeks start on Monday)
- `localDate(instant, timeZone)` (also in `src/streak.js`): the `YYYY-MM-DD` calendar date of an instant in an IANA time zone, e.g. `localDate(new Date(), "Europe/Paris")`. Both arguments are required; the instant is a `Date` or epoch milliseconds. It throws `RangeError` for an invalid instant, an unknown time zone (fixed offsets like `+05:30` are not accepted) or a date outside years 0001-9999.
- `src/format.js`: labels for streaks (`streakLabel`, `bestStreakLabel`, `weeklyStreakLabel`)
- `npm test`: runs the tests with Node's built-in test runner (no dependencies)

## Check-in dates

A check-in date is the user's **local date at the moment of check-in**, frozen when it is recorded: build it with `localDate(Date.now(), userTimeZone)` and store the string. Never use `toISOString().slice(0, 10)`, which gives the UTC date and puts late-evening check-ins on the wrong day for most of the world. Later time zone changes (travel, DST rules) do not rewrite stored dates. The streak functions read no clock or time zone: they only compare the date strings you pass, and `today` should be `localDate(now, userTimeZone)` too.

## Usage

```js
import { streakLabel, bestStreakLabel, weeklyStreakLabel } from "./src/format.js";

streakLabel(3);       // "3-day streak"
bestStreakLabel(12);  // "Best streak: 12 days"
weeklyStreakLabel(4); // "4-week streak"
```
