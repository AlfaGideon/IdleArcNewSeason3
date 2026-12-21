/* Карта звёзд — перенос официальных правил /planners/star-map (data v18).
   Источник логики: инлайн-скрипт официального планировщика (validate/fill/star/layer). */
(function () {
  'use strict';
  const { el, clear, t, toast, getJSON, setJSON } = IA;

  const SKEY = 'ia3:starmap:v1';
  const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  /* ================= FNV-1a ссылок (как официальный) ================= */
  function buildLink(fields) {
    const body = fields.join('/');
    let hash = 2166136261;
    for (const ch of body) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    return body + '~' + (hash >>> 0).toString(36).padStart(7, '0');
  }
  function readLink(link) {
    const fields = link.slice(0, -8).split('/');
    if (buildLink(fields) !== link) throw new Error('checksum');
    return fields;
  }

  async function render(root) {
    const D = IA.data.starmap;
    const chapters = D.chapters;
    const shapeOf = (c) => D.shapes[chapters[c].shape];
    const empty = () => ({ stars: [], beacons: [], power: '' });

    const SVG_ICONS = {
      attack: '<g transform="rotate(45 8 8)"><rect x="7" y="1" width="2" height="10.5" rx="1"/><rect x="4.2" y="10.8" width="7.6" height="1.8" rx="1"/><rect x="6.6" y="12.6" width="2.8" height="2.6" rx="1"/></g>',
      pet: '<circle cx="4.4" cy="5.6" r="1.75"/><circle cx="8" cy="4.3" r="1.75"/><circle cx="11.6" cy="5.6" r="1.75"/><ellipse cx="8" cy="10.6" rx="4.1" ry="3.3"/>',
      defense: '<path d="M81.5l5.52v4.4c03.2-2.25.4-5.56.2C4.78.42.55.5 1.5V3.5z"/>',
      life: '<path d="M813.6l-5.1-5C1.310.10.943.4 8 3.4s6.73.65.15.2z"/>',
      crit: '<path d="M81l2.23.94.66 1.54 1.66.16-1.241.1.381.6-1.44.86L812l-1.621.2.38-1.6-1.24-1.11.66-1.54z"/>',
      double: '<polygon points="9.6,1 4,9 7.6,9 6.4,15 12,6.8 8.4,6.8"/>',
      attr: '<polygon points="8,1.4 14.6,6 8,14.6 1.4,6"/>',
      gold: '<path fill-rule="evenodd" d="M82a66 0 10.01 12-1a66 0 10-.01-12zM85a33 0 10.01 6-1a33 0 10-.01-6z"/>',
      exp: '<path d="M84.6C6.43.43.43 4.4 8 4.6v7.8C6.411.44 4 11 8 10.6c1.6.43.611 1.61.4 7.8C812.4 9.611.4 9.64 4.6z"/>',
      drop: '<rect x="2.5" y="6.2" width="11" height="7.3" rx="1.2"/><rect x="1.6" y="4" width="12.8" height="3" rx="1"/><rect x="7" y="4" width="2" height="9.5"/>',
      area: '<circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="8" cy="8" r="2.5"/>',
      default: '<path d="M81.5l1.93.51.31.62.62.1.2.66.42.52-.05.64.3.58-.4.47-.2.61-.6.26-.53.4-.16.63-.63.06-.55.36-.38.52-.66-.13-.52.4-.62-.27-.35-.54-.63-.06-.44-.48-.13-.64-.53-.4-.06-.64-.42-.5.05-.64-.3-.58.4-.47.2-.61.6-.26.53-.4.16-.63.63-.06.55-.36.38-.52.66.13.52-.4z"/>',
    };
    function nodeType(key) {
      if (/^attack/.test(key)) return 'attack';
      if (/pet/.test(key)) return 'pet';
      if (/defense/.test(key)) return 'defense';
      if (/max_hp|life/.test(key)) return 'life';
      if (/crit/.test(key)) return 'crit';
      if (/double/.test(key)) return 'double';
      if (/strength|dexterity|intelligence/.test(key)) return 'attr';
      if (/gold/.test(key)) return 'gold';
      if (/exp/.test(key)) return 'exp';
      if (/drop/.test(key)) return 'drop';
      if (/area|focus/.test(key)) return 'area';
      return 'default';
    }
    const startCell = (c) => shapeOf(c).start[0];
    const initial = () => ({
      level: D.chapter_levels, pack: 1, c: 0, face: D.faces[0],
      cell: startCell(0), plan: chapters.map(empty),
    });

    /* ---------- состояние ---------- */
    let s = getJSON(SKEY, null);
    if (!s || !Array.isArray(s.plan) || s.plan.length !== chapters.length) s = initial();
    s.pack = 1; // S3: pack fights включены (как в официальном миграционном коде)
    const hist = [];
    let mode = 'star'; // star | beacon
    let sel = null; // {c,i} выбранная ячейка

    /* ---------- правила (официальные) ---------- */
    const cost = (p) => p.stars.length + Number(!!p.power);
    const spent = (st) => st.plan.reduce((sum, p) => sum + cost(p), 0);
    const on = (p, c, i) => (c === 0 && i === D.starter) || p.stars.includes(i);
    const beacon = (p, c, i) => (c === 0 && i === D.starter) || p.beacons.includes(i);
    const doubled = (p, c, i) => shapeOf(c).neighbours[i].some((j) => beacon(p, c, j));
    const count = (p, c) => p.beacons.length + Number(c === 0);
    const earned = (level, c) => {
      const n = level - c * D.chapter_levels;
      return n <= 0 ? 0 : Math.min(D.beacons_per_chapter, 1 + Math.floor(n / D.beacon_every));
    };
    const open = (st, c) => c === 0 || (st.plan[c - 1].power && cost(st.plan[c - 1]) >= D.chapter_min_points);
    const reaches = (p, c) => shapeOf(c).end.some((i) => on(p, c, i));
    const touches = (p, c, i) => shapeOf(c).start.includes(i) || shapeOf(c).neighbours[i].some((j) => on(p, c, j));
    const offered = (c, pack, face) => chapters[c].deck[pack].map((card) => (D.powers[card] ? card : card + '.' + face));

    function linked(p, c) {
      const g = shapeOf(c);
      const seen = new Set(g.start.filter((i) => on(p, c, i)));
      if (!c) seen.add(D.starter);
      // Живая итерация по Set: добавленные во время обхода вершины тоже обходятся (как в официальном коде).
      for (const i of seen) for (const j of g.neighbours[i]) if (on(p, c, j)) seen.add(j);
      return p.stars.every((i) => seen.has(i));
    }
    function validate(st) {
      for (let c = 0; c < st.plan.length; c++) {
        const p = st.plan[c], g = shapeOf(c);
        if (!cost(p) && !p.beacons.length) continue;
        if (!open(st, c)) return IA.lang === 'ru'
          ? `Сначала возьми силу и ≥${D.chapter_min_points} очков в главе ${c}.`
          : `Take a power and at least ${D.chapter_min_points} points in chapter ${c} first.`;
        if (p.stars.some((i) => !g.cells[i] || (!c && i === D.starter)) || new Set(p.stars).size !== p.stars.length)
          return IA.lang === 'ru' ? 'Недопустимая звезда.' : 'Invalid star.';
        if (!linked(p, c)) return IA.lang === 'ru' ? 'Держи связный путь от старта.' : 'Keep a path to the start for every lit star.';
        if (p.power) {
          if (!Object.hasOwn(D.powers, p.power) || !chapters[c].deck.flat().includes(p.power.split('.')[0]))
            return IA.lang === 'ru' ? 'Эта сила недоступна.' : 'That power is unavailable.';
          if (st.level < chapters[c].gate)
            return (IA.lang === 'ru' ? `Глава ${c + 1}: нужен уровень ` : `Chapter ${c + 1} needs level `) + chapters[c].gate;
          if (!reaches(p, c)) return IA.lang === 'ru' ? 'Держи освещённую звезду у пересечения.' : 'Keep a lit star next to the crossing.';
        }
        if (count(p, c) > earned(st.level, c))
          return (IA.lang === 'ru' ? `Слишком много маяков в главе ${c + 1}.` : `Remove a Beacon in chapter ${c + 1}.`);
        if (p.beacons.some((i) => !p.stars.includes(i) || doubled(p, c, i)) || new Set(p.beacons).size !== p.beacons.length)
          return IA.lang === 'ru' ? 'Маяки: на освещённых звёздах, не соседствующие.' : 'Place Beacons on lit stars. No two Beacons may touch.';
      }
      if (spent(st) > st.level) return IA.lang === 'ru' ? 'Очков больше, чем уровней.' : 'You need more points. Raise your level or take back a star.';
      return '';
    }

    /* ---------- значения звёзд и слои ---------- */
    const round = (v, d) => { const sc = 10 ** d; return Math.sign(v) * Math.floor(Math.abs(v) * sc + 0.5 + D.epsilon) / sc; };
    function starVal(c, i, p) {
      const key = D.keys[chapters[c].stars[s.pack][i]];
      const list = D.star_value[key];
      return { key, value: list[Math.min(c, list.length - 1)] * (doubled(p, c, i) ? 2 : 1) };
    }
    function bucket(st) {
      const stats = {};
      st.plan.forEach((p, c) => {
        for (const i of p.stars) {
          if (beacon(p, c, i)) continue;
          const { key, value } = starVal(c, i, p);
          stats[key] = (stats[key] ?? 0) + value;
        }
      });
      for (const k in stats) stats[k] = round(stats[k], D.flat_stats.includes(k) ? 0 : 3);
      return stats;
    }
    function layer(st) {
      const sums = {};
      st.plan.forEach((p, c) => {
        if (!p.power) return;
        for (const [key, effect] of Object.entries(D.powers[p.power].effects)) {
          sums[key] = (sums[key] ?? 0) + effect * chapters[c].share * D.power_scale;
        }
      });
      for (const key in sums) {
        const [low, high] = D.bounds[key] ?? [D.layer_floor, Infinity];
        sums[key] = Math.min(high, Math.max(low, 1 + sums[key] / 100));
      }
      return sums;
    }
    const pct = (f, k) => round(((f[k] ?? 1) - 1) * 100, 4);
    const signed = (v) => (v > 0 ? '+' : '') + String(+v.toFixed(2)).replace('-', '−');
    const showStat = (key, v) => signed(v) + (D.flat_stats.includes(key) ? '' : '%');

    /* ---------- поиск пути (BFS, официальный) ---------- */
    function path(p, c, targets) {
      const g = shapeOf(c), paths = new Map();
      g.cells.forEach((_, i) => { if (!on(p, c, i) && touches(p, c, i)) paths.set(i, [i]); });
      for (const [i, list] of paths) {
        if (targets.includes(i)) return list;
        for (const j of g.neighbours[i]) if (!on(p, c, j) && !paths.has(j)) paths.set(j, [...list, j]);
      }
      return [];
    }

    /* ---------- авто-маршрут (официальный fill) ---------- */
    function fillTo(st, last) {
      const next = JSON.parse(JSON.stringify(st));
      let left = st.level - spent(st);
      for (let c = 0; c <= last && left > 0; c++) {
        if (!open(next, c)) break;
        const p = next.plan[c];
        if (!reaches(p, c)) {
          const route = path(p, c, shapeOf(c).end).slice(0, left);
          p.stars.push(...route); left -= route.length;
        }
        if (!p.power && left && reaches(p, c) && st.level >= chapters[c].gate) {
          p.power = offered(c, st.pack, st.face).find((id) => D.powers[id].auto) || '';
          if (p.power) left--;
        }
        const target = st.level < chapters[c].gate ? D.chapter_min_points - 1 : D.chapter_min_points;
        while (left && cost(p) < target) {
          const cand = shapeOf(c).cells.findIndex((_, i) => !on(p, c, i) && touches(p, c, i));
          if (cand < 0) break;
          p.stars.push(cand); left--;
        }
        next.c = c;
      }
      const used = spent(next) - spent(st);
      if (!used) { toast(IA.lang === 'ru' ? 'Нечего расставлять — подними уровень.' : 'No points to place. Raise your level.'); return; }
      commit(next, (IA.lang === 'ru' ? `Расставлено ${used} очков до главы ${next.c + 1}.` : `Placed ${used} points through chapter ${next.c + 1}.`));
    }

    /* ---------- encode/decode m2 (официальный) ---------- */
    const cards = ['', ...Object.keys(D.powers).sort()];
    function encode(st, rev = D.revision) {
      const rows = [];
      for (const p of st.plan) {
        if (!cost(p)) break;
        const mask = [];
        for (const i of p.stars) mask[Math.floor(i / 6)] |= 1 << (i % 6);
        const stars = Array.from(mask, (n) => CHARS[n || 0]).join('');
        rows.push(stars + '.' + CHARS[cards.indexOf(p.power)] + [...p.beacons].sort((a, b) => a - b).map((i) => CHARS[i]).join(''));
      }
      return buildLink(['m2', rev, D.layout, st.level, st.pack, st.c, st.cell, st.face, Number(!!st.quick), ...rows]);
    }
    function decode(link) {
      const [format, rev, layout, level, pack, c, cell, face, quick, ...rows] = readLink(link);
      if (format !== 'm2' || layout !== D.layout || !/^[a-f0-9]{12}$/.test(rev)) throw new Error('format');
      const st = { ...initial(), level: +level, pack: +pack, c: +c, cell: +cell, face, quick: quick === '1' };
      if (!Number.isInteger(st.c) || !chapters[st.c] || !D.faces.includes(face)) throw new Error('chapter');
      rows.forEach((row, ci) => {
        const [mask, extras] = row.split('.');
        const p = st.plan[ci];
        p.power = cards[CHARS.indexOf(extras[0])];
        p.beacons = [...extras.slice(1)].map((ch) => CHARS.indexOf(ch));
        [...mask].forEach((ch, j) => {
          const n = CHARS.indexOf(ch);
          for (let b = 0; b < 6; b++) if ((n >> b) & 1) p.stars.push(6 * j + b);
        });
      });
      if (encode(st, rev) !== link) throw new Error('re-encode');
      return st;
    }

    /* ---------- commit / render ---------- */
    function commit(next, msg) {
      const err = validate(next);
      if (err) { toast(err, 4200); return false; }
      hist.push(JSON.parse(JSON.stringify(s)));
      if (hist.length > 40) hist.shift();
      s = next;
      setJSON(SKEY, s);
      renderAll();
      if (msg) toast(msg);
      return true;
    }

    /* ================= UI ================= */
    const inpLevel = el('input', { type: 'number', min: 1, max: D.max_level || 9843, value: s.level, style: 'width:110px', onchange: (e) => { const v = Math.max(1, +e.target.value || 1); commit({ ...s, level: v }); } });
    const chapterLabel = el('span', { class: 'chip violet' });
    const prevBtn = el('button', { class: 'btn small', onclick: () => gotoChapter(s.c - 1) }, '◀');
    const nextBtn = el('button', { class: 'btn small', onclick: () => gotoChapter(s.c + 1) }, '▶');
    const selFace = el('select', { onchange: (e) => commit({ ...s, face: e.target.value }) },
      D.faces.map((f) => el('option', { value: f, selected: f === s.face }, IA.titleCase(f))));
    const modeStar = el('button', { class: 'btn small' }, '⭐ ' + (IA.lang === 'ru' ? 'звёзды' : 'stars'));
    const modeBeacon = el('button', { class: 'btn small' }, '🔶 ' + (IA.lang === 'ru' ? 'маяки' : 'beacons'));
    modeStar.addEventListener('click', () => { mode = 'star'; syncMode(); });
    modeBeacon.addEventListener('click', () => { mode = 'beacon'; syncMode(); });
    function syncMode() {
      modeStar.classList.toggle('good', mode === 'star');
      modeBeacon.classList.toggle('good', mode === 'beacon');
    }
    const autoBtn = el('button', { class: 'btn primary small', onclick: () => fillTo(s, s.c) }, '⚡ ' + t('sm.auto'));
    const autoAllBtn = el('button', { class: 'btn small', onclick: () => { let last = 0; while (last + 1 < chapters.length && open(s, last + 1)) last++; fillTo(s, Math.min(last, Math.floor((s.level - 1) / D.chapter_levels))); } }, IA.lang === 'ru' ? '⚡ до уровня' : '⚡ to level');
    const undoBtn = el('button', { class: 'btn small', disabled: true, onclick: () => { if (hist.length) { s = hist.pop(); setJSON(SKEY, s); renderAll(); } } }, t('common.undo'));
    const resetBtn = el('button', { class: 'btn small', onclick: () => commit({ ...s, plan: chapters.map(empty) }, IA.lang === 'ru' ? 'Сборка сброшена' : 'Build cleared') }, t('common.reset'));
    const linkInput = el('input', { type: 'text', placeholder: 'm2~…', style: 'flex:1;min-width:240px' });
    const importBtn = el('button', { class: 'btn small', onclick: () => { try { const ns = decode(linkInput.value.trim()); const err = validate(ns); if (err) throw new Error(err); commit(ns, IA.lang === 'ru' ? 'Сборка импортирована' : 'Build imported'); } catch (e) { toast((IA.lang === 'ru' ? 'Ссылка не подошла: ' : 'Bad link: ') + e.message, 4200); } } }, '↓');
    const copyBtn = el('button', { class: 'btn small', onclick: async () => { const link = encode(s); linkInput.value = link; try { await navigator.clipboard.writeText(link); toast(IA.lang === 'ru' ? 'Ссылка скопирована' : 'Link copied'); } catch {} } }, t('common.copy'));

    const budgetChip = el('span', { class: 'chip gold' });
    const board = el('div', { class: 'sm-board' });
    const inspector = el('div', {});
    const totalsBox = el('div', {});

    root.append(
      el('div', { class: 'card' },
        el('div', { class: 'row' },
          el('label', { class: 'field' }, t('sm.level'), inpLevel),
          el('div', { class: 'row' }, prevBtn, chapterLabel, nextBtn),
          el('label', { class: 'field' }, t('sm.face'), selFace),
          modeStar, modeBeacon, budgetChip,
          el('span', { class: 'spacer' }),
          autoBtn, autoAllBtn, undoBtn, resetBtn)),
      el('div', { class: 'grid', style: 'grid-template-columns: minmax(0,2fr) minmax(260px,1fr); margin-top:12px' },
        el('div', {}, board, el('div', { class: 'row', style: 'margin-top:10px' }, linkInput, importBtn, copyBtn)),
        el('div', {}, inspector, totalsBox)));

    syncMode();
    renderAll();

    function gotoChapter(c) {
      if (c < 0 || c >= chapters.length) return;
      commit({ ...s, c, cell: startCell(c) });
    }

    function renderAll() {
      undoBtn.disabled = !hist.length;
      inpLevel.value = s.level;
      selFace.value = s.face;
      const c = s.c, p = s.plan[c];
      chapterLabel.textContent = `${t('sm.chapter')} ${c + 1}/80 · ${chapters[c].kind} · gate ${chapters[c].gate}`;
      budgetChip.textContent = `${spent(s)}/${s.level} ${t('common.points')}`;
      drawBoard();
      drawInspector();
      drawTotals();
    }

    /* ---------------- доска (визуал как в игре) ---------------- */
    function drawBoard() {
      clear(board);
      const c = s.c, p = s.plan[c], g = shapeOf(c);
      const isOpen = open(s, c);
      const ru = IA.lang === 'ru';

      /* строка главы — как верхний бар карты в игре */
      const cp = cost(p), need = D.chapter_min_points;
      const pctW = Math.min(100, Math.round((cp / need) * 100));
      board.append(el('div', { class: 'chapter-bar' },
        el('button', { class: 'nav-btn', title: ru ? 'Назад' : 'Back', onclick: () => gotoChapter(c - 1) }, '‹'),
        el('span', { class: 'ch-name' }, (ru ? 'Глава ' : 'Chapter ') + (c + 1)),
        el('span', { class: 'ch-prog' },
          el('span', { class: 'bar' }, el('i', { style: `width:${pctW}%` })),
          `${cp}/${need}`),
        el('button', { class: 'nav-btn', title: ru ? 'Вперёд' : 'Forward', onclick: () => gotoChapter(c + 1) }, '›'),
        el('span', { class: 'spacer' }),
        el('span', { class: 'chip gold', text: chapters[c].kind }),
        el('span', { class: 'chip plain', text: '⚡ ' + s.level })));

      /* размеры сетки по данным */
      const maxRow = Math.max(...g.cells.map((rc) => rc[0]));
      const maxCol = Math.max(...g.cells.map((rc) => rc[1]));
      const W = 24 + maxCol * 34 + 17 + 30 + 6;
      const H = 22 + (maxRow - 1) * 30 + 30 + 6;
      const grid = el('div', { class: 'sm-grid', style: `width:${W}px;height:${H}px` });
      if (!isOpen) grid.append(el('div', { class: 'note', style: 'position:absolute;inset:20px;display:grid;place-items:center;text-align:center;z-index:5', text: t('sm.need_power') }));

      /* связи: золотой путь по освещённым рёбрам, тусклые — остальные */
      const pos = (i) => {
        const [row, col] = g.cells[i];
        return [24 + col * 34 + (row % 2 ? 17 : 0) + 15, 22 + (row - 1) * 30 + 15];
      };
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'sm-edges');
      svg.setAttribute('width', W); svg.setAttribute('height', H);
      const seenEdge = new Set();
      Object.keys(g.neighbours).forEach((a) => {
        for (const b of g.neighbours[a]) {
          const k = Math.min(a, b) + '-' + Math.max(a, b);
          if (seenEdge.has(k)) continue;
          seenEdge.add(k);
          const [x1, y1] = pos(+a), [x2, y2] = pos(b);
          const ln = document.createElementNS(NS, 'line');
          ln.setAttribute('x1', x1); ln.setAttribute('y1', y1);
          ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
          if (on(p, c, +a) && on(p, c, b)) ln.setAttribute('class', 'on');
          svg.append(ln);
        }
      });
      grid.append(svg);

      const earnedN = earned(s.level, c);
      g.cells.forEach((rc, i) => {
        const [row, col] = rc;
        const x = 24 + col * 34 + (row % 2 ? 17 : 0);
        const y = 22 + (row - 1) * 30;
        const lit = on(p, c, i), isB = beacon(p, c, i);
        const isStart = g.start.includes(i), isEnd = g.end.includes(i);
        const key = D.keys[chapters[c].stars[s.pack][i]];
        const type = nodeType(key);
        const cls = ['sm-cell', 't-' + type];
        if (lit) cls.push('lit');
        if (isB) cls.push('beacon');
        if (lit && !isB && doubled(p, c, i)) cls.push('doubled');
        if (isStart) cls.push('start');
        if (isEnd) cls.push('end');
        if (sel && sel.c === c && sel.i === i) cls.push('sel');
        const cellEl = el('div', {
          class: cls.join(' '), style: `left:${x}px;top:${y}px`,
          title: `${IA.statName(key)} · ${key}${lit ? ' · ' + showStat(key, starVal(c, i, p).value) : ''}`,
          onclick: () => clickCell(i),
        });
        cellEl.innerHTML = `<span class="key"><svg viewBox="0 0 16 16" aria-hidden="true">${SVG_ICONS[type] || SVG_ICONS.default}</svg></span>`;
        grid.append(cellEl);
      });
      board.append(grid,
        el('div', { class: 'sm-legend' },
          el('span', { html: '<i style="background:radial-gradient(circle at 35% 30%,#fff,#5ad07a)"></i>' + (ru ? 'освещено' : 'lit') }),
          el('span', { html: '<i style="background:#ffd873"></i>' + (ru ? 'маяк (×2)' : 'beacon (×2)') }),
          el('span', { html: '<i style="background:#14121d;border:1.5px solid #2b2840"></i>' + (ru ? 'пусто' : 'empty') }),
          el('span', { html: '◆ ' + (ru ? 'старт/пересечение' : 'start/crossing') }),
          el('span', { class: 'muted' }, `${t('sm.beacons')}: ${count(p, c)}/${earnedN}`)));
    }

    function clickCell(i) {
      const c = s.c;
      const p = s.plan[c];
      const g = shapeOf(c);
      if (!open(s, c)) { toast(t('sm.need_power')); return; }
      sel = { c, i };
      if (mode === 'star') {
        if (c === 0 && i === D.starter) { renderAll(); return; } // стартовая звезда включена всегда
        const ns = JSON.parse(JSON.stringify(s));
        const np = ns.plan[c];
        if (np.stars.includes(i)) {
          if (i === D.starter && c === 0) { renderAll(); return; }
          np.stars = np.stars.filter((x) => x !== i);
          np.beacons = np.beacons.filter((x) => x !== i);
        } else {
          if (!g.cells[i]) return;
          np.stars.push(i);
        }
        commit(ns);
      } else {
        // маяк: только на освещённой звезде, не соседствующий с другим маяком
        if (!p.stars.includes(i)) { toast(IA.lang === 'ru' ? 'Сначала освети звезду.' : 'Light the star first.'); renderAll(); return; }
        const ns = JSON.parse(JSON.stringify(s));
        const np = ns.plan[c];
        if (np.beacons.includes(i)) np.beacons = np.beacons.filter((x) => x !== i);
        else np.beacons.push(i);
        commit(ns);
      }
    }

    /* ---------------- инспектор ---------------- */
    function drawInspector() {
      clear(inspector);
      const c = s.c, p = s.plan[c];
      const card = el('div', { class: 'card' });
      card.append(el('h3', {}, `${t('sm.plan')} ${c + 1}`,
        el('span', { class: 'chip plain', text: chapters[c].kind })));
      card.append(el('div', { class: 'row small' },
        el('span', { class: 'chip ' + (open(s, c) ? 'good' : 'bad'), text: open(s, c) ? t('sm.open') : t('sm.locked') }),
        el('span', { class: 'chip plain', text: `${cost(p)}/${D.chapter_min_points}+ ${t('common.points')}` }),
        el('span', { class: 'chip plain', text: `${count(p, c)}/${earned(s.level, c)} ${t('sm.beacons')}` })));

      /* силы пересечений */
      card.append(el('h4', { text: t('sm.powers') }));
      const opts = offered(c, s.pack, s.face);
      for (const id of opts) {
        const pw = D.powers[id];
        const fx = Object.entries(pw.effects).map(([k, v]) => (D.point_keys.includes(k) ? signed(v) + 'п.' : signed(v) + '%') + ' ' + k.replace(/^pt_/, '')).join(', ');
        const reached = reaches(p, c);
        const canTake = open(s, c) && reached && s.level >= chapters[c].gate;
        const row = el('div', { class: 'power-card' + (p.power === id ? ' on' : ''), onclick: () => {
          const ns = JSON.parse(JSON.stringify(s));
          ns.plan[c].power = ns.plan[c].power === id ? '' : id;
          commit(ns);
        } },
          el('div', { class: 'row between' }, el('b', { text: pw.name }), p.power === id ? el('span', { class: 'chip good', text: '✓' }) : null),
          el('div', { class: 'fx', text: fx }),
          !canTake ? el('div', { class: 'fx', style: 'color:var(--warn)', text: !reached ? (IA.lang === 'ru' ? 'нужен путь к пересечению' : 'reach the crossing') : (s.level < chapters[c].gate ? (IA.lang === 'ru' ? 'нужен уровень ' : 'needs level ') + chapters[c].gate : '') }) : null);
        card.append(row);
      }

      /* детали выбранной ячейки */
      if (sel && sel.c === c) {
        const i = sel.i;
        const key = D.keys[chapters[c].stars[s.pack][i]];
        const v = starVal(c, i, p);
        card.append(el('h4', { text: IA.lang === 'ru' ? 'Ячейка' : 'Cell' }));
        card.append(el('div', { class: 'kv' },
          el('span', { class: 'k', text: IA.lang === 'ru' ? 'Стат' : 'Stat' }), el('span', { html: `<b>${IA.statName(key)}</b> <span class="muted small">${key}</span>` }),
          el('span', { class: 'k', text: IA.lang === 'ru' ? 'Значение' : 'Value' }), el('span', { text: showStat(key, v.value) + (doubled(p, c, i) ? ' (×2 маяк)' : '') }),
          el('span', { class: 'k', text: IA.lang === 'ru' ? 'Тип' : 'Type' }), el('span', { text: D.flat_stats.includes(key) ? (IA.lang === 'ru' ? 'плоское' : 'flat') : (key.endsWith('_percent') ? (IA.lang === 'ru' ? 'множитель' : 'multiplier') : (IA.lang === 'ru' ? 'процентные очки' : 'percentage points')) })));
      }
      inspector.append(card);
    }

    /* ---------------- итоги ---------------- */
    function drawTotals() {
      clear(totalsBox);
      const stats = bucket(s), factors = layer(s);
      const card = el('div', { class: 'card totals' }, el('h3', {}, t('sm.totals')));
      const groups = [
        [IA.lang === 'ru' ? 'Урон' : 'Damage', [['attack_damage_flat', 'attack_damage_percent', 'pt_attack'], ['pet_damage_flat', 'pet_damage_percent', 'pt_pet'], [null, null, 'pt_retaliation'], [null, 'crit_chance'], [null, 'crit_damage', 'pt_crit_damage'], [null, 'double_hit_chance', 'pt_double'], [null, 'double_damage_chance', 'pt_double']]],
        [IA.lang === 'ru' ? 'Защита и лечение' : 'Defense & healing', [['defense', 'defense_percent'], ['max_hp_flat', 'max_hp_percent', 'pt_max_hp'], ['life_on_hit', null, 'pt_life'], ['life_on_kill', null, 'pt_life']]],
        [IA.lang === 'ru' ? 'Атрибуты' : 'Attributes', [['strength'], ['dexterity'], ['intelligence']]],
        [IA.lang === 'ru' ? 'Охота' : 'Hunt', [[null, 'area_damage_pct', 'pt_area'], [null, 'focus_damage_pct', 'pt_focus'], [null, null, 'pt_pack_extra'], [null, null, 'pt_pack_rarity']]],
        [IA.lang === 'ru' ? 'Награды' : 'Rewards', [[null, 'gold_gain', 'pt_gold'], [null, 'exp_gain', 'pt_xp'], [null, 'item_drop_chance', 'pt_drops'], [null, 'material_drop_chance', 'pt_drops'], [null, null, 'pt_rubies'], [null, null, 'pt_eggs']]],
      ];
      for (const [title, rows] of groups) {
        card.append(el('h4', { text: title }));
        for (const [flat, starKey, ptKey] of rows) {
          const sv = starKey ? (stats[starKey] ?? 0) : 0;
          const fv = flat ? (stats[flat] ?? 0) : 0;
          const pf = ptKey ? (factors[ptKey] ?? 1) : 1;
          const hasStar = starKey && Object.hasOwn(stats, starKey);
          const hasFlat = flat && Object.hasOwn(stats, flat);
          const hasP = ptKey && Object.hasOwn(factors, ptKey);
          if (!hasStar && !hasFlat && !hasP) continue;
          const label = IA.statName(starKey || flat || ptKey);
          const starTxt = hasStar ? (starKey.endsWith('_percent') ? signed(sv) + '%' : signed(sv)) : '';
          const flatTxt = hasFlat ? signed(fv) : '';
          const pfPct = pct(factors, ptKey);
          const ptTxt = hasP ? (D.point_keys.includes(ptKey) ? signed(pfPct) + ' п.' : signed(pfPct) + '%') : '';
          card.append(el('div', { class: 'trow' },
            el('span', { text: label }),
            el('b', { class: pfPct < 0 && hasP ? 'neg' : (hasStar || hasFlat ? 'pos' : ''), text: [flatTxt, starTxt, ptTxt].filter(Boolean).join('  ') })));
        }
      }
      card.append(el('p', { class: 'small muted' }, IA.lang === 'ru'
        ? 'Итог = сумма звёзд (маяки дают ×2 соседям) × множители пересечений (в границах bounds).'
        : 'Total = star sums (beacons double neighbours) × crossing multipliers (clamped to bounds).'));
      totalsBox.append(card);
    }
  }

  IA.registerView('starmap', render);
})();
