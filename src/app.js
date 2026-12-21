(function () {
  'use strict';
  const E = window.Rallyweft,
    $ = (id) => document.getElementById(id);
  const fieldIds = ['title', 'teams', 'date', 'start', 'courts', 'minutes', 'change', 'mode'];
  let plan,
    selected,
    filter = null,
    dirty = false,
    announced = 0,
    focusKey;
  const node = (tag, cls, txt) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = String(txt);
    return e;
  };
  const put = (id, txt) => {
    $(id).textContent = txt;
  };
  const letter = (i) => String.fromCharCode(65 + i);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
  const dateLabel = (s) =>
    new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(s + 'T00:00:00Z'));
  function say(s) {
    clearTimeout(announced);
    put('announce', '');
    announced = setTimeout(() => put('announce', s), 40);
  }
  function cleanError() {
    $('error').hidden = true;
    put('error', '');
    $('field-error').hidden = true;
    put('field-error', '');
    fieldIds.forEach((id) => $(id).removeAttribute('aria-invalid'));
  }
  function showError(err) {
    const message = err.message || 'The setup could not be read.';
    if (fieldIds.includes(err.field)) {
      put('field-error', message);
      $('field-error').hidden = false;
      $(err.field).setAttribute('aria-invalid', 'true');
      $(err.field).setAttribute(
        'aria-describedby',
        [
          err.field === 'teams' ? 'teams-help' : err.field === 'title' ? 'title-help' : '',
          'field-error',
        ]
          .filter(Boolean)
          .join(' ')
      );
      $(err.field).focus();
    } else {
      put('error', message);
      $('error').hidden = false;
      $('error').tabIndex = -1;
      $('error').focus();
    }
  }
  function clearDescriptions() {
    fieldIds.forEach((id) => {
      if (id === 'teams' || id === 'title') $(id).setAttribute('aria-describedby', id + '-help');
      else $(id).removeAttribute('aria-describedby');
    });
  }
  function markDirty(v) {
    dirty = v;
    $('stale').hidden = !v;
    put(
      'stale',
      v ? 'Edits are not applied. Build the schedule before saving, printing or exporting.' : ''
    );
    ['csv', 'print', 'save'].forEach((id) => ($(id).disabled = v));
  }
  function getFields() {
    return {
      format: E.FORMAT,
      title: $('title').value,
      teams: $('teams')
        .value.split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
      date: $('date').value,
      start: $('start').value,
      courts: $('courts').valueAsNumber,
      minutes: $('minutes').valueAsNumber,
      change: $('change').valueAsNumber,
      mode: $('mode').value,
    };
  }
  function fillForm(c) {
    fieldIds.forEach((id) => ($(id).value = id === 'teams' ? c.teams.join('\n') : String(c[id])));
  }
  function fmtWhen(min) {
    const x = E.stamp(min);
    return x.time + (x.date !== plan.cfg.date ? ' · ' + x.date : '');
  }
  function tableHead(headers, caption) {
    const cap = node('caption', 'sr', caption),
      head = node('thead'),
      tr = node('tr');
    headers.forEach((s) => {
      const th = node('th', null, s);
      th.scope = 'col';
      tr.append(th);
    });
    head.append(tr);
    return [cap, head];
  }
  function buildAtlas() {
    const table = $('matrix'),
      n = plan.n;
    const [cap, head] = tableHead(
      ['Team', ...plan.cfg.teams.map((_, i) => letter(i))],
      'Each button gives the wave for one pair. Upper-triangle tiles only. Arrow keys move between neighboring pairings.'
    );
    plan.cfg.teams.forEach((name, i) => (head.rows[0].cells[i + 1].title = name));
    const body = node('tbody');
    for (let a = 0; a < n; a++) {
      const row = node('tr'),
        th = node('th');
      th.scope = 'row';
      th.title = plan.cfg.teams[a];
      th.append(node('span', 'row-key', letter(a)), node('span', 'team-name', plan.cfg.teams[a]));
      row.append(th);
      for (let b = 0; b < n; b++) {
        const cell = node('td');
        if (b > a) {
          const k = E.key(a, b),
            g = plan.byPair.get(k),
            tone = Math.min(4, Math.floor(((g.wave - 1) * 5) / plan.waves.length));
          const btn = node('button', 'tone' + tone, g.wave);
          btn.type = 'button';
          btn.dataset.pair = k;
          btn.tabIndex = k === focusKey ? 0 : -1;
          btn.setAttribute('aria-pressed', String(k === selected));
          const label =
            plan.cfg.teams[a] +
            ' vs ' +
            plan.cfg.teams[b] +
            ', wave ' +
            g.wave +
            ', court ' +
            g.court;
          btn.setAttribute('aria-label', label);
          btn.title = label;
          btn.classList.toggle('active', k === selected);
          cell.append(btn);
        } else {
          cell.className = b === a ? 'diag' : 'mirror';
          if (a === b) cell.textContent = '·';
          cell.setAttribute('aria-hidden', 'true');
        }
        row.append(cell);
      }
      body.append(row);
    }
    table.replaceChildren(cap, head, body);
  }
  function renderSpot() {
    const g = plan.byPair.get(selected);
    if (!g) return;
    const spot = $('spot'),
      duel = node('div', 'duel'),
      meta = node('div', 'ticket-meta');
    duel.append(
      node('p', 'match-team', plan.cfg.teams[g.a]),
      node('div', 'versus', 'VS'),
      node('p', 'match-team', plan.cfg.teams[g.b])
    );
    const line = node('span');
    line.append(
      node('strong', null, 'Wave ' + String(g.wave).padStart(2, '0')),
      ' · Court ' + g.court
    );
    meta.append(line, node('span', null, fmtWhen(g.begin) + ' – ' + fmtWhen(g.end)));
    spot.replaceChildren(duel, meta);
  }
  function choosePair(k) {
    if (!plan.byPair.has(k)) return;
    const prev = $('matrix').querySelector('button.active');
    if (prev) {
      prev.classList.remove('active');
      prev.setAttribute('aria-pressed', 'false');
    }
    selected = k;
    setFocusKey(k);
    const btn = $('matrix').querySelector('[data-pair="' + k + '"]');
    btn.classList.add('active');
    btn.setAttribute('aria-pressed', 'true');
    renderSpot();
    const g = plan.byPair.get(k);
    say(
      plan.cfg.teams[g.a] +
        ' vs ' +
        plan.cfg.teams[g.b] +
        ': wave ' +
        g.wave +
        ', court ' +
        g.court +
        ', ' +
        fmtWhen(g.begin) +
        '.'
    );
  }
  function setFocusKey(k) {
    const old = $('matrix').querySelector('button[tabindex="0"]');
    if (old) old.tabIndex = -1;
    const b = $('matrix').querySelector('[data-pair="' + k + '"]');
    if (b) {
      b.tabIndex = 0;
      focusKey = k;
    }
  }
  function compare() {
    const p = plan;
    const rail = (name, w, reference) => {
      const row = node('div', 'rail'),
        label = node('div', 'rlabel'),
        track = node('div', 'track'),
        fill = node('div', 'fill');
      label.append(node('span', null, name), node('b', null, plural(w, 'wave')));
      fill.style.width = (100 * w) / reference + '%';
      track.append(fill);
      row.append(label, track);
      return row;
    };
    $('rails').replaceChildren(
      rail('Compact waves', p.compactWaves, p.roundWaves),
      rail('Full rounds', p.roundWaves, p.roundWaves)
    );
    put(
      'compare-note',
      p.saving
        ? 'Compact finishes ' + E.duration(p.saving) + ' sooner.'
        : 'Both plans finish at the same time.'
    );
    put(
      'fairness',
      plural(p.consecutive, 'consecutive team appearance') +
        ' in the selected plan; longest wait between games: ' +
        plural(p.longestIdle, 'idle wave') +
        '. The basic capacity lower bound is ' +
        plural(p.lowerBound, 'wave') +
        '.'
    );
  }
  function courtSheet() {
    const p = plan,
      c = p.cfg,
      table = $('run-table'),
      body = node('tbody'),
      games = E.gamesFor(p, filter);
    const teamView = filter !== null;
    $('csv').textContent = teamView ? 'Download team CSV' : 'Download CSV';
    $('print').textContent = teamView ? 'Print team sheet' : 'Print sheet';
    put(
      'sheet-meta',
      teamView
        ? plural(games.length, 'match', 'matches') + ' for ' + c.teams[filter]
        : plural(p.entries.length, 'match', 'matches') + ' · All courts · Venue-local time'
    );
    const headers = teamView
      ? ['Wave / start', 'Opponent', 'Court', 'Wait since last game']
      : ['Wave / start', ...Array.from({ length: c.courts }, (_, i) => 'Court ' + (i + 1))];
    table.classList.toggle('personal', teamView);
    const [cap, head] = tableHead(
      headers,
      teamView ? c.teams[filter] + ' team schedule' : 'Court assignments by wave'
    );
    function waveCell(w, start) {
      const th = node('th');
      th.scope = 'row';
      th.append(
        node('span', 'time-tag', E.stamp(start).time),
        node(
          'span',
          'subtime',
          'Wave ' +
            String(w).padStart(2, '0') +
            (E.stamp(start).date !== c.date ? ' · ' + E.stamp(start).date : '')
        )
      );
      return th;
    }
    if (teamView) {
      let previousEnd = null;
      games.forEach((g) => {
        const row = node('tr');
        row.dataset.wave = g.wave;
        row.tabIndex = -1;
        row.append(
          waveCell(g.wave, g.begin),
          node('td', 'cell-match', c.teams[g.a === filter ? g.b : g.a]),
          node('td', null, 'Court ' + g.court),
          node('td', null, previousEnd === null ? 'First game' : E.duration(g.begin - previousEnd))
        );
        previousEnd = g.end;
        body.append(row);
      });
    } else {
      p.waves.forEach((wave, i) => {
        const row = node('tr');
        row.dataset.wave = i + 1;
        row.tabIndex = -1;
        row.append(waveCell(i + 1, p.base + i * p.step));
        const byCourt = new Map(wave.map((g) => [g.court, g]));
        for (let j = 1; j <= c.courts; j++) {
          const td = node('td'),
            g = byCourt.get(j);
          if (g) {
            td.dataset.match = E.key(g.a, g.b);
            td.append(
              node('span', 'cell-match', c.teams[g.a]),
              node('span', 'vs', ' vs '),
              node('span', 'cell-match', c.teams[g.b])
            );
          } else td.append(node('span', 'idle', 'Open court'));
          row.append(td);
        }
        body.append(row);
      });
    }
    table.replaceChildren(cap, head, body);
    printSheet(games);
  }
  function printSheet(games) {
    const c = plan.cfg;
    put('print-title', c.title + (filter === null ? ' · Court sheet' : ' · ' + c.teams[filter]));
    put(
      'print-info',
      dateLabel(c.date) +
        ' · Venue-local times · ' +
        plural(games.length, 'match', 'matches') +
        ' · ' +
        c.minutes +
        ' min games / ' +
        c.change +
        ' min switches'
    );
    const [cap, head] = tableHead(
      ['Wave', 'Court', 'Start', 'End', 'Team A', 'Team B'],
      'Printable chronological fixture list'
    );
    const body = node('tbody');
    games.forEach((g) => {
      const tr = node('tr');
      [g.wave, g.court, fmtWhen(g.begin), fmtWhen(g.end), c.teams[g.a], c.teams[g.b]].forEach((x) =>
        tr.append(node('td', null, x))
      );
      body.append(tr);
    });
    $('print-table').replaceChildren(cap, head, body);
  }
  function apply(c, announce = true) {
    const updated = E.schedules(c);
    plan = updated;
    selected = E.key(0, 1);
    focusKey = selected;
    filter = null;
    fillForm(plan.cfg);
    clearDescriptions();
    cleanError();
    markDirty(false);
    document.title = plan.cfg.title + ' · Rallyweft';
    put('event-title', plan.cfg.title);
    put(
      'date-line',
      dateLabel(plan.cfg.date) +
        ' · ' +
        plan.cfg.start +
        ' venue time · ' +
        (plan.cfg.mode === 'compact' ? 'Compact waves' : 'Full rounds first')
    );
    put('s-pool', plan.n + ' teams');
    put('s-per', plural(plan.n - 1, 'game') + ' per team');
    put('s-matches', plan.entries.length);
    put('s-waves', plan.waves.length);
    put('s-courts', plural(plan.cfg.courts, 'court') + ' available');
    put('s-end', E.stamp(plan.finish).time);
    put(
      's-span',
      E.duration(plan.finish - plan.base) +
        ' total' +
        (E.stamp(plan.finish).date !== plan.cfg.date ? ' · ' + E.stamp(plan.finish).date : '')
    );
    const options = [
      new Option('All teams & courts', ''),
      ...plan.cfg.teams.map((s, i) => new Option(s, String(i))),
    ];
    $('filter').replaceChildren(...options);
    buildAtlas();
    renderSpot();
    compare();
    courtSheet();
    if (announce)
      say(
        'Schedule built. ' +
          plan.entries.length +
          ' matches in ' +
          plan.waves.length +
          ' waves. Final whistle ' +
          fmtWhen(plan.finish) +
          '.'
      );
  }
  function download(value, mime, name) {
    if (dirty) return;
    const url = URL.createObjectURL(new Blob([value], { type: mime }));
    const a = node('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function slug(s) {
    return (
      s
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50) || 'rallyweft'
    );
  }
  $('setup-form').addEventListener('input', () => {
    markDirty(true);
    clearDescriptions();
    cleanError();
  });
  $('setup-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    try {
      apply(getFields());
    } catch (e) {
      showError(e);
    }
  });
  $('matrix').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-pair]');
    if (b) choosePair(b.dataset.pair);
  });
  $('matrix').addEventListener('keydown', (ev) => {
    const btn = ev.target.closest('button[data-pair]');
    if (!btn) return;
    let [a, b] = btn.dataset.pair.split(':').map(Number);
    if (ev.key === 'ArrowRight') b = Math.min(plan.n - 1, b + 1);
    else if (ev.key === 'ArrowLeft') b = Math.max(a + 1, b - 1);
    else if (ev.key === 'ArrowUp') a = Math.max(0, a - 1);
    else if (ev.key === 'ArrowDown') a = Math.min(b - 1, a + 1);
    else if (ev.key === 'Home') b = a + 1;
    else if (ev.key === 'End') b = plan.n - 1;
    else return;
    ev.preventDefault();
    const k = E.key(a, b);
    setFocusKey(k);
    $('matrix')
      .querySelector('[data-pair="' + k + '"]')
      .focus();
  });
  $('find-wave').addEventListener('click', () => {
    const g = plan.byPair.get(selected);
    filter = null;
    $('filter').value = '';
    courtSheet();
    const row = $('run-table').querySelector('[data-wave="' + g.wave + '"]');
    row.classList.add('hilite');
    row.querySelector('[data-match="' + selected + '"]').classList.add('sel');
    row.focus();
    row.scrollIntoView({ block: 'center' });
  });
  $('filter').addEventListener('change', () => {
    filter = $('filter').value === '' ? null : Number($('filter').value);
    courtSheet();
    say($('sheet-meta').textContent);
  });
  $('csv').addEventListener('click', () => {
    download(
      '\ufeff' + E.csv(plan, filter),
      'text/csv;charset=utf-8',
      slug(plan.cfg.title) +
        (filter === null ? '-courts' : '-' + slug(plan.cfg.teams[filter])) +
        '.csv'
    );
    say('CSV prepared for download.');
  });
  $('save').addEventListener('click', () => {
    download(
      JSON.stringify(plan.cfg, null, 2) + '\n',
      'application/json',
      slug(plan.cfg.title) + '.rallyweft.json'
    );
    say('Setup prepared for download.');
  });
  $('print').addEventListener('click', () => {
    if (!dirty) window.print();
  });
  const askReplace = () =>
    !(dirty || JSON.stringify(plan.cfg) !== JSON.stringify(E.validate(E.DEMO))) ||
    window.confirm('Replace the current setup? Save a copy first if you want to keep it.');
  $('demo').addEventListener('click', () => {
    if (askReplace()) {
      apply(E.DEMO);
      say('Club demo restored.');
    }
  });
  $('open').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', async () => {
    const f = $('file').files[0];
    $('file').value = '';
    if (!f) return;
    try {
      if (f.size > 32768)
        throw new Error('Setup file is too large. Choose a Rallyweft JSON file under 32 KB.');
      let raw;
      try {
        raw = JSON.parse(await f.text());
      } catch {
        throw new Error('That file is not valid JSON. Your current schedule was kept.');
      }
      let cfg;
      try {
        cfg = E.validate(raw);
      } catch (err) {
        throw new Error('Invalid setup: ' + err.message + ' Your current schedule was kept.');
      }
      if (askReplace()) apply(cfg);
    } catch (e) {
      showError(e);
    }
  });
  apply(E.DEMO, false);
})();
