/* Rallyweft's scheduling engine. Arithmetic uses venue-local civil minutes. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.defineProperty(root, 'Rallyweft', { value: api });
})(globalThis, function () {
  'use strict';
  const FORMAT = 'rallyweft/1';
  const DEMO = {
    format: FORMAT,
    title: 'Saturday court club',
    teams: ['Northline', 'Foxglove', 'Mariner', 'Copper', 'Kestrel', 'Clover', 'Rook', 'Juniper'],
    courts: 3,
    date: '2027-04-17',
    start: '09:00',
    minutes: 12,
    change: 3,
    mode: 'compact',
  };
  const key = (a, b) => Math.min(a, b) + ':' + Math.max(a, b);
  function fail(field, message) {
    const error = new Error(message);
    error.field = field;
    throw error;
  }
  function cleanText(value, field, limit) {
    if (
      typeof value !== 'string' ||
      /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)
    ) {
      fail(field, 'Use a single line of plain text without control characters.');
    }
    value = value.trim().normalize('NFC');
    if (!value || Array.from(value).length > limit)
      fail(field, 'Use between 1 and ' + limit + ' characters.');
    return value;
  }
  function integer(value, lo, hi, field) {
    if (!Number.isInteger(value) || value < lo || value > hi)
      fail(field, 'Enter a whole number from ' + lo + ' to ' + hi + '.');
    return value;
  }
  function validate(input) {
    if (!input || typeof input !== 'object' || input.format !== FORMAT)
      fail('file', 'Choose a Rallyweft v1 setup JSON file.');
    const title = cleanText(input.title, 'title', 64);
    if (!Array.isArray(input.teams) || input.teams.length < 2 || input.teams.length > 24)
      fail('teams', 'Enter 2–24 teams, one name per line.');
    const teams = input.teams.map((x) => cleanText(x, 'teams', 40));
    const seen = new Set();
    for (const team of teams) {
      const id = team.normalize('NFKC').toLowerCase();
      if (seen.has(id))
        fail('teams', 'Duplicate team: ' + team + '. Give each team a distinct name.');
      seen.add(id);
    }
    const courts = integer(input.courts, 1, 12, 'courts');
    const minutes = integer(input.minutes, 1, 180, 'minutes');
    const change = integer(input.change, 0, 60, 'change');
    if (typeof input.date !== 'string' || !/^20\d\d-\d{2}-\d{2}$/.test(input.date))
      fail('date', 'Choose a date between 2000 and 2099.');
    const date = new Date(input.date + 'T00:00:00Z');
    if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== input.date)
      fail('date', 'Choose a valid calendar date.');
    if (typeof input.start !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.start))
      fail('start', 'Enter a 24-hour start time, e.g. 09:30.');
    if (!['compact', 'rounds'].includes(input.mode)) fail('mode', 'Choose Compact or Full rounds.');
    return {
      format: FORMAT,
      title,
      teams,
      courts,
      date: input.date,
      start: input.start,
      minutes,
      change,
      mode: input.mode,
    };
  }
  function rounds(n) {
    const ring = Array.from({ length: n }, (_, i) => i);
    if (n % 2) ring.push(-1);
    const result = [];
    for (let r = 0; r < ring.length - 1; r++) {
      const edges = [];
      for (let i = 0; i < ring.length / 2; i++) {
        let a = ring[i],
          b = ring[ring.length - 1 - i];
        if (a >= 0 && b >= 0) edges.push({ a: Math.min(a, b), b: Math.max(a, b), r: r + 1 });
      }
      result.push(edges);
      ring.splice(1, 0, ring.pop());
    }
    return result;
  }
  function roundWaves(rr, courts) {
    const result = [];
    for (const group of rr)
      for (let i = 0; i < group.length; i += courts) result.push(group.slice(i, i + courts));
    return result;
  }
  function restScore(waves, n) {
    const last = Array(n).fill(-1);
    let consecutive = 0,
      longestIdle = 0;
    waves.forEach((games, i) =>
      games.forEach((e) =>
        [e.a, e.b].forEach((t) => {
          if (last[t] >= 0) {
            const gap = i - last[t] - 1;
            if (gap === 0) consecutive++;
            longestIdle = Math.max(longestIdle, gap);
          }
          last[t] = i;
        })
      )
    );
    return [waves.length, consecutive, longestIdle];
  }
  function better(a, b) {
    return a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])));
  }
  function packed(rr, courts, n) {
    const baseline = roundWaves(rr, courts);
    let best = baseline,
      bestScore = restScore(best, n);
    const capacity = Math.min(courts, Math.floor(n / 2));
    if (capacity >= Math.floor(n / 2)) return best;
    const edges = rr.flat();
    for (let attempt = 0; attempt < 12; attempt++) {
      let random = 9281 + attempt * 97117;
      const rand = () => {
        random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
        return random / 4294967296;
      };
      const left = Array(n).fill(n - 1),
        last = Array(n).fill(-4);
      let pending = edges.map((e) => ({ e, tie: rand() }));
      const plan = [];
      while (pending.length) {
        const w = plan.length,
          used = new Set(),
          games = [];
        const scored = pending
          .map((item) => {
            const { a, b } = item.e;
            const gapA = Math.min(4, w - last[a]),
              gapB = Math.min(4, w - last[b]);
            return {
              item,
              score:
                (left[a] + left[b]) * (attempt % 3 === 0 ? 5 : 3) +
                (gapA + gapB) * (attempt % 2 === 0 ? 1 : 2) +
                item.tie * 3,
            };
          })
          .sort((a, b) => b.score - a.score);
        const chosen = new Set();
        for (const cand of scored) {
          const { e } = cand.item;
          if (used.has(e.a) || used.has(e.b)) continue;
          used.add(e.a);
          used.add(e.b);
          chosen.add(cand.item);
          games.push(e);
          if (games.length === capacity) break;
        }
        for (const t of used) {
          left[t]--;
          last[t] = w;
        }
        pending = pending.filter((x) => !chosen.has(x));
        plan.push(games);
        if (plan.length >= bestScore[0] && pending.length) break;
      }
      if (!pending.length) {
        const score = restScore(plan, n);
        if (better(score, bestScore)) {
          best = plan;
          bestScore = score;
        }
      }
    }
    return best;
  }
  function place(waves, n, courts) {
    // Share court appearances where possible. This does not promise equal court use.
    const visits = Array.from({ length: n }, () => Array(courts).fill(0));
    return waves.map((games, w) => {
      const occupied = new Set();
      return games
        .map((e) => {
          let pick = -1,
            cost = Infinity;
          for (let j = 0; j < courts; j++) {
            const c = (w + j) % courts;
            if (occupied.has(c)) continue;
            const price = visits[e.a][c] + visits[e.b][c];
            if (price < cost) {
              cost = price;
              pick = c;
            }
          }
          occupied.add(pick);
          visits[e.a][pick]++;
          visits[e.b][pick]++;
          return { ...e, wave: w + 1, court: pick + 1 };
        })
        .sort((a, b) => a.court - b.court);
    });
  }
  function schedules(input) {
    const cfg = validate(input),
      n = cfg.teams.length,
      rr = rounds(n);
    const standard = roundWaves(rr, cfg.courts),
      compact = packed(rr, cfg.courts, n);
    const waves = place(cfg.mode === 'compact' ? compact : standard, n, cfg.courts);
    const base = Date.parse(cfg.date + 'T' + cfg.start + ':00Z') / 60000;
    const step = cfg.minutes + cfg.change;
    const entries = waves
      .flat()
      .map((g) => ({
        ...g,
        begin: base + (g.wave - 1) * step,
        end: base + (g.wave - 1) * step + cfg.minutes,
      }));
    const byPair = new Map(entries.map((e) => [key(e.a, e.b), e]));
    const finish = base + (waves.length - 1) * step + cfg.minutes;
    const scores = restScore(waves, n);
    return {
      cfg,
      n,
      waves,
      entries,
      byPair,
      base,
      finish,
      step,
      roundCount: rr.length,
      compactWaves: compact.length,
      roundWaves: standard.length,
      saving: (standard.length - compact.length) * step,
      consecutive: scores[1],
      longestIdle: scores[2],
      lowerBound: Math.max(
        n - 1,
        Math.ceil(entries.length / Math.min(cfg.courts, Math.floor(n / 2)))
      ),
    };
  }
  function stamp(min) {
    const iso = new Date(min * 60000).toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  }
  function gamesFor(p, t) {
    return p.entries.filter((e) => t === null || t === e.a || t === e.b);
  }
  function csv(p, t = null) {
    const checked = (v) => {
      let s = String(v);
      // Spreadsheet-import guard for user-supplied names that resemble formulas.
      if (/^[\s]*[=+@-]/u.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    };
    const rows = [
      ['Wave', 'Court', 'Start date', 'Start time', 'End date', 'End time', 'Team A', 'Team B'],
    ];
    for (const e of gamesFor(p, t)) {
      const b = stamp(e.begin),
        f = stamp(e.end);
      rows.push([
        e.wave,
        e.court,
        b.date,
        b.time,
        f.date,
        f.time,
        p.cfg.teams[e.a],
        p.cfg.teams[e.b],
      ]);
    }
    return rows.map((row) => row.map(checked).join(',')).join('\r\n') + '\r\n';
  }
  function duration(min) {
    if (min < 60) return min + ' min';
    return Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : '');
  }
  return {
    FORMAT,
    DEMO,
    validate,
    key,
    rounds,
    schedules,
    stamp,
    csv,
    gamesFor,
    duration,
    restScore,
  };
});
