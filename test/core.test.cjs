'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const E = require('../src/core.js'),
  cfg = (v = {}) => ({ ...E.DEMO, ...v });
const titles = (n) => Array.from({ length: n }, (_, i) => 'Team ' + (i + 1));
function independentChecks(p) {
  const pairs = new Set(),
    visits = Array(p.n).fill(0),
    starts = new Set();
  for (let w = 0; w < p.waves.length; w++) {
    const used = new Set(),
      courts = new Set();
    const wave = p.waves[w];
    assert.ok(wave.length >= 1 && wave.length <= Math.min(p.cfg.courts, Math.floor(p.n / 2)));
    for (const g of wave) {
      assert.equal(g.wave, w + 1);
      assert.ok(g.a !== g.b && !used.has(g.a) && !used.has(g.b));
      used.add(g.a);
      used.add(g.b);
      assert.ok(g.court >= 1 && g.court <= p.cfg.courts && !courts.has(g.court));
      courts.add(g.court);
      const k = g.a < g.b ? g.a + '/' + g.b : g.b + '/' + g.a;
      assert.ok(!pairs.has(k));
      pairs.add(k);
      visits[g.a]++;
      visits[g.b]++;
      const e = p.byPair.get(E.key(g.a, g.b));
      assert.equal(e.end - e.begin, p.cfg.minutes);
      assert.equal(e.begin, p.base + w * (p.cfg.minutes + p.cfg.change));
      starts.add(e.begin);
    }
  }
  for (let a = 0; a < p.n; a++) for (let b = a + 1; b < p.n; b++) assert.ok(pairs.has(a + '/' + b));
  assert.equal(pairs.size, (p.n * (p.n - 1)) / 2);
  assert.equal(starts.size, p.waves.length);
  assert.ok(visits.every((count) => count === p.n - 1));
  assert.equal(p.entries.length, pairs.size);
  assert.ok(p.compactWaves <= p.roundWaves);
  assert.ok(p.waves.length >= p.lowerBound);
  assert.equal(
    p.finish,
    p.base + (p.waves.length - 1) * (p.cfg.minutes + p.cfg.change) + p.cfg.minutes
  );
}
test('club demo is a capacity-optimal ten-wave fixture', () => {
  const p = E.schedules(cfg());
  independentChecks(p);
  assert.equal(p.n, 8);
  assert.equal(p.entries.length, 28);
  assert.equal(p.roundWaves, 14);
  assert.equal(p.compactWaves, 10);
  assert.equal(p.lowerBound, 10);
  assert.equal(p.saving, 60);
  assert.equal(p.finish - p.base, 147);
  assert.deepEqual(E.stamp(p.finish), { date: '2027-04-17', time: '11:27' });
});
test('full rounds preserve the circle: no team appears twice in any round', () => {
  for (let n = 2; n <= 24; n++) {
    const rr = E.rounds(n);
    assert.equal(rr.length, n % 2 ? n : n - 1);
    for (const round of rr) {
      const teams = round.flatMap((e) => [e.a, e.b]);
      assert.equal(teams.length, 2 * Math.floor(n / 2));
      assert.equal(new Set(teams).size, teams.length);
    }
  }
});
test('every supported pool, including odds, fits on every permitted court count', () => {
  for (let n = 2; n <= 24; n++)
    for (let c = 1; c <= 12; c++) {
      const compact = E.schedules(cfg({ teams: titles(n), courts: c }));
      independentChecks(compact);
      const grouped = E.schedules(cfg({ teams: titles(n), courts: c, mode: 'rounds' }));
      independentChecks(grouped);
      assert.ok(grouped.waves.every((w) => w.every((m) => m.r === w[0].r)));
      assert.equal(grouped.roundWaves, (n % 2 ? n : n - 1) * Math.ceil(Math.floor(n / 2) / c));
    }
});
test('result deterministic, neither settings nor team input mutated', () => {
  const x = Object.freeze(cfg({ teams: Object.freeze(titles(11)) }));
  const a = E.schedules(x),
    b = E.schedules(x);
  assert.deepEqual(a.entries, b.entries);
  assert.notEqual(a.cfg.teams, x.teams);
});
test('extreme one-court and excess-court cases, zero switches, 2-team final', () => {
  for (const opts of [
    { teams: titles(2), courts: 12 },
    { teams: titles(23), courts: 1 },
    { teams: titles(3), courts: 12 },
  ]) {
    const p = E.schedules(cfg({ ...opts, change: 0, minutes: 1 }));
    independentChecks(p);
    assert.equal(p.finish - p.base, p.waves.length);
  }
});
test('over-midnight, leap day and year rollover use venue wall dates', () => {
  for (const [d, t, delta, expected] of [
    ['2028-02-28', '23:58', 3, '2028-02-29'],
    ['2027-12-31', '23:55', 11, '2028-01-01'],
    ['2027-02-28', '23:59', 1, '2027-03-01'],
  ]) {
    const p = E.schedules(cfg({ teams: titles(2), date: d, start: t, minutes: delta }));
    assert.equal(E.stamp(p.finish).date, expected);
    assert.equal(p.finish - p.base, delta);
  }
});
test('reproducible timing and team checks with 160 different clock/format inputs', () => {
  for (let i = 0; i < 160; i++) {
    const n = 2 + (i % 10),
      teams = titles(n),
      minutes = 1 + ((37 * i) % 180),
      change = (11 * i) % 61,
      courts = 1 + (i % 7);
    const date = i % 2 ? '2028-02-29' : '2099-12-31',
      start = String(i % 24).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0');
    const p = E.schedules(
      cfg({ teams, date, start, minutes, change, courts, mode: i % 3 ? 'rounds' : 'compact' })
    );
    independentChecks(p);
    assert.equal(
      E.stamp(p.finish).date,
      new Date(
        Date.parse(date + 'T' + start + ':00.000Z') +
          60000 * ((p.waves.length - 1) * (change + minutes) + minutes)
      )
        .toISOString()
        .slice(0, 10)
    );
    for (let t = 0; t < n; t++)
      assert.deepEqual(
        E.gamesFor(p, t),
        p.entries.filter((e) => e.a === t || e.b === t)
      );
  }
});
test('input errors report their field; lookalike width and NFC duplicates', () => {
  for (const [field, value] of [
    ['title', ''],
    ['title', 'a'.repeat(65)],
    ['teams', []],
    ['teams', titles(25)],
    ['teams', ['Cafe\u0301', 'Café']],
    ['teams', ['Ａ', 'a']],
    ['teams', ['A', 'a ']],
    ['teams', ['x', 'a\nb']],
    ['teams', ['x', 'a\u202eb']],
    ['date', '2027-02-29'],
    ['date', '2027-14-01'],
    ['date', '1970-01-01'],
    ['date', '20xx-01-01'],
    ['start', '9:00'],
    ['start', '25:05'],
    ['courts', 0],
    ['courts', 13],
    ['courts', '3'],
    ['minutes', 0],
    ['minutes', 1.5],
    ['change', -1],
    ['change', 61],
    ['mode', 'magic'],
  ]) {
    assert.throws(
      () => E.validate(cfg({ [field]: value })),
      (e) => e.field === field,
      field
    );
  }
  for (const value of [null, {}, [], 'text', { format: 'rallyweft/9' }])
    assert.throws(
      () => E.validate(value),
      (e) => e.field === 'file'
    );
  assert.equal(E.validate(cfg({ teams: [' <b>Ink</b>', 'Löwe 🐾 '] })).teams[1], 'Löwe 🐾');
});
function parseCSV(source) {
  const rows = [];
  for (const line of source.trimEnd().split('\r\n')) {
    const fields = [];
    let field = '',
      quoted = false;
    for (let i = 0; i < line.length; i++) {
      let c = line[i];
      if (c === '"') {
        if (quoted && line[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = !quoted;
      } else if (c === ',' && !quoted) {
        fields.push(field);
        field = '';
      } else field += c;
    }
    assert.equal(quoted, false);
    fields.push(field);
    rows.push(fields);
  }
  return rows;
}
test('CSV is chronological, quotes names, protects formulas, filter has exactly n-1 games', () => {
  const p = E.schedules(
      cfg({ teams: ['=2+2', 'Fox "red", B', '@lookup', '+7', '-run', 'Jalapeño'] })
    ),
    rows = parseCSV(E.csv(p));
  assert.equal(rows.length, 16);
  assert.equal(rows[0].length, 8);
  assert.equal(rows.at(-1)[5], E.stamp(p.finish).time);
  const cellNames = new Set(rows.slice(1).flatMap((r) => r.slice(-2)));
  for (const value of ["'=2+2", 'Fox "red", B', "'@lookup", "'+7", "'-run", 'Jalapeño'])
    assert.ok(cellNames.has(value));
  for (let t = 0; t < p.n; t++) {
    const subset = parseCSV(E.csv(p, t));
    assert.equal(subset.length, 6);
    assert.ok(subset.slice(1).every((r) => r.length === 8));
  }
});
test('baseline and selected plans are compared on equal duration including no trailing break', () => {
  const a = E.schedules(cfg()),
    b = E.schedules(cfg({ mode: 'rounds' }));
  assert.equal(b.finish - a.finish, a.saving);
  assert.deepEqual(E.stamp(b.finish), { date: '2027-04-17', time: '12:27' });
  assert.equal(E.duration(3), '3 min');
  assert.equal(E.duration(60), '1 h');
  assert.equal(E.duration(74), '1 h 14 min');
});
test('example JSON and checked-in CSV match the actual demo', () => {
  const dir = path.join(__dirname, '..', 'examples'),
    f = JSON.parse(fs.readFileSync(path.join(dir, 'saturday-club.rallyweft.json'), 'utf8')),
    p = E.schedules(f);
  assert.deepEqual(f, E.validate(E.DEMO));
  assert.equal(
    fs.readFileSync(path.join(dir, 'saturday-club-courts.csv'), 'utf8'),
    '\ufeff' + E.csv(p)
  );
});
test('print and launch shell are self-contained and the build matches source byte for byte', () => {
  const dir = path.join(__dirname, '..'),
    rd = (p) => fs.readFileSync(path.join(dir, p), 'utf8');
  let src = rd('src/shell.html');
  for (const [tag, file] of [
    ['STYLE', 'style.css'],
    ['CORE', 'core.js'],
    ['APP', 'app.js'],
  ])
    src = src.replace('/*__' + tag + '__*/', () => rd('src/' + file));
  assert.equal(rd('dist/Rallyweft.html'), src);
  assert.ok(!/<(?:script|img|link)[^>]*(?:src|href)=["']https?:/i.test(src));
  assert.ok(src.includes("connect-src 'none'"));
  assert.ok(src.includes('@media print'));
});
