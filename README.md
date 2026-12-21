# Rallyweft

An offline round robin scheduler for coaches and club organizers running one tournament pool across several courts. Enter the teams, court count and match length; the pairing atlas tells you where every matchup lands. Take the court sheet to the venue on paper or as a CSV.

**[Get the single-file app](dist/Rallyweft.html)** · [Example court sheet (CSV)](examples/saturday-club-courts.csv) · [Phone view](docs/mobile.webp)

![Rallyweft showing an eight-team tournament, a clickable pairing atlas and Northline vs Kestrel on court 3 in the final wave.](docs/preview.webp)

## Quick start

1. Open **[Rallyweft.html](dist/Rallyweft.html)** in this repository, then use GitHub's **Download raw file** button. Open the downloaded file in your browser. There is no installation, sign-up, server or internet requirement.
2. The **Saturday court club** demo is ready to explore. Under **The setup**, replace the names (one team or player per line) and set the date, start time, courts, minutes per game and minutes to change courts. Select **Build schedule**.
3. **Pick a tile** to see the opponents, court, wave and start/end time. **Show wave** takes you to that game on the court sheet. In the atlas, use the arrow keys to move, Home/End for the first/last opponent on that row, and Enter or Space to select.
4. Leave **View** on *All teams & courts* for the organizer's sheet, or choose a team for its opponents and the wait between games. **Download CSV** and **Print sheet** follow that view. Use **Save setup** to keep editable inputs; **Open setup** restores them.

## What the demo solves

Eight teams, three courts, twelve-minute games and three-minute changeovers, starting at 09:00:

| Plan | Matchups | Waves | Last whistle |
|---|---:|---:|---:|
| Full rounds first | 28 | 14 | 12:27 |
| Compact waves | 28 | 10 | 11:27 |

Both schedules give each team seven different opponents. In this example the compact plan uses the fewest possible waves: 28 games on three courts cannot fit into nine. Select **Northline × Kestrel** to find their 11:15–11:27 game on court 3. The [demo setup JSON](examples/saturday-club.rallyweft.json) and [real CSV output](examples/saturday-club-courts.csv) are included.

## Choosing a schedule

- **Full rounds first** completes every fixture from a circle-method round before starting the next. If the number of teams is odd, one sits out each round. A round can span multiple court waves.
- **Compact waves** can mix rounds to fill open courts. It considers several deterministic arrangements and compares wave count, consecutive appearances and idle waves in that order. It never chooses a longer plan than *Full rounds first*. The algorithm does not guarantee a globally optimal plan or a minimum rest interval.
- **Limits:** 2–24 distinct teams, 1–12 courts, equal match lengths (1–180 minutes) and 0–60 minutes between waves. No last changeover is added. This is a one-pool fixture planner, not a scorekeeper, playoff bracket or player-availability solver.
- Times use the chosen venue's **wall clock**. Midnight rollovers are dated in the table and exports; time-zone or daylight-saving changes are not modeled. Review the schedule if a clock change falls inside your event.

## Files and privacy

Everything runs inside the downloaded HTML. There are no external scripts, uploads, analytics, cookies or auto-save. Use **Save setup** before closing the tab. A setup file contains the event name, team names, date and settings; share it only with the intended recipients. Changing a field pauses export until the schedule is rebuilt.

The CSV has one row per match with the wave, court, start/end dates and times, and both team names. It is UTF-8 with a BOM, quoted fields and CRLF line endings. Formula-like names receive a leading apostrophe in the CSV so spreadsheets treat them as text; the editable JSON preserves the original names. The print view intentionally drops the planner controls and matrix.

## Development

The shipped app needs only a browser. Building uses Node.js and its standard library; no package installation is required.

```sh
node scripts/build.cjs
node --test test/core.test.cjs
```

The core scheduler is [src/core.js](src/core.js); the UI source and CSS are in [src](src). See the [verification report](docs/QA.md) for scheduling invariants, browser checks, PDF checks, accessibility coverage and limits applicable to this release.
