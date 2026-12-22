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

  let srcPref = 'live';

  async function render(root) {
    const D = IA.data.starmap;
    const chapters = D.chapters;
    const shapeOf = (c) => D.shapes[chapters[c].shape];
    const empty = () => ({ stars: [], beacons: [], power: '' });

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
    let plan = s; // черновик планировщика
    let source = 'plan', game = null, liveState = null, loadError = '';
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
      plan = s;
      setJSON(SKEY, s);
      renderAll();
      if (msg) toast(msg);
      return true;
    }

    /* ---------- билд из игры: только чтение /api/constellations ---------- */
    function fromGame(d) {
      const st = { ...initial(), level: d.level, plan: chapters.map(empty) };
      st.pack = d.map.pack ? 1 : 0;
      st.c = Math.min(chapters.length - 1, d.map.current || 0);
      for (const row of d.map.chapters) {
        const p = st.plan[row.c];
        if (!p) continue;
        const hex = String(row.stars || '0');
        // маска звёзд: hex-строка, младший бит — ячейка 0
        for (let i = 0; i < hex.length * 4; i++) if ((parseInt(hex[hex.length - 1 - (i >> 2)], 16) >> (i % 4)) & 1) p.stars.push(i);
        p.beacons = [...(row.beacons || [])];
        p.power = row.power || '';
        if (p.power.startsWith('steady.')) st.face = p.power.slice(7);
      }
      return st;
    }

    /* ================= UI: как в игре ================= */
    const ru = IA.lang === 'ru';
    const tx = (a, b) => (ru ? a : b);
    const NS = 'http://www.w3.org/2000/svg';
    const img = (path) => (IA.live && IA.live.img(path)) || '';
    const statIcon = (key) => img('images/icons/stats/' + (D.art[key] || 'attack') + '.webp');
    const powerArt = (id) => img('images/constellations/' + D.powers[id].art + '.webp');
    const POWER_RU = {
      'steady.attack': 'Верный клинок', 'steady.pet': 'Родство', 'steady.retaliation': 'Железный бастион', 'steady.harmony': 'Боевая связь',
      glory: 'Слава', zeal: 'Рвение', reckless_fury: 'Безрассудная ярость', scorched: 'Выжженная земля', blood_oath: 'Клятва крови',
      heavy_hand: 'Тяжёлая рука', cold_blood: 'Хладнокровие', barren_oath: 'Бесплодная клятва', crowd_call: 'Зов толпы', marked_prey: 'Меченая добыча',
      lone_trail: 'Одинокая тропа', sweeping_blows: 'Размашистые удары', trophy_sense: 'Чутьё на трофеи', big_game: 'Крупная дичь',
      lucky_star: 'Счастливая звезда', scholar: 'Учёный', second_heart: 'Второе сердце', treasure: 'Сокровище', ruby_vein: 'Рубиновая жила',
      plunderers_oath: 'Клятва мародёра', brood_call: 'Зов выводка', scholars_oath: 'Клятва учёного', ruby_oath: 'Рубиновая клятва',
    };
    const powerName = (id) => (ru && (POWER_RU[id] || POWER_RU[id.split('.')[0]])) || D.powers[id].name;
    const EFFECT_RU = {
      pt_attack: 'Урон атаки', pt_pet: 'Урон питомца', pt_retaliation: 'Возмездие', pt_crit_damage: 'Крит. урон', pt_double: 'Двойные удары',
      pt_gold: 'Золото', pt_xp: 'Опыт', pt_drops: 'Выпадение добычи', pt_rubies: 'Выпадение рубинов', pt_eggs: 'Выпадение яиц', pt_max_hp: 'Макс. здоровье',
      pt_life: 'Лечение', pt_focus: 'Фокусный урон', pt_area: 'Урон по области', pt_pack_extra: 'Монстров в группе', pt_pack_rarity: 'Магические и редкие монстры',
    };
    const STAR_RU = {
      attack_damage_flat: 'Урон атаки', attack_damage_percent: 'Урон атаки', pet_damage_flat: 'Урон питомца', pet_damage_percent: 'Урон питомца',
      defense: 'Защита', defense_percent: 'Защита', crit_chance: 'Шанс крита', crit_damage: 'Крит. урон', double_hit_chance: 'Шанс доп. удара',
      double_damage_chance: 'Шанс двойного урона', max_hp_flat: 'Макс. здоровье', max_hp_percent: 'Макс. здоровье', life_on_hit: 'Здоровье за удар',
      life_on_kill: 'Здоровье за убийство', gold_gain: 'Золото', exp_gain: 'Опыт', item_drop_chance: 'Выпадение предметов',
      material_drop_chance: 'Выпадение материалов', strength: 'Сила', dexterity: 'Ловкость', intelligence: 'Интеллект', area_damage_pct: 'Урон по области',
    };
    const statLabel = (key) => (ru && (STAR_RU[key] || EFFECT_RU[key])) || IA.statName(key.replace(/^pt_/, ''));
    const PLAN_RU = { warrior_blade: 'Клинок', warrior_thorns: 'Шипы', archer_beast: 'Повелитель зверей', mage_arcane: 'Чародей', mage_fortune: 'Искатель удачи', rogue_shadow: 'Тень', rogue_thief: 'Вор', druid_pack: 'Вожак стаи', druid_warden: 'Страж', harmony: 'Гармония' };
    const HEX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>';
    const hexIcon = (cls) => el('span', { class: 'sm-hex ' + (cls || ''), html: HEX });
    const pic = (src, cls) => el('img', { class: cls || null, src, alt: '', onerror: (e) => { e.target.style.visibility = 'hidden'; } });
    const btn = (cls, onclick, ...kids) => el('button', { class: cls, type: 'button', onclick }, ...kids);
    const sheet = (title, ...kids) => IA.ui.modal(title, ...kids.flat().filter(Boolean));
    const closeSheet = () => document.querySelectorAll('.gmodal').forEach((m) => m.remove());

    const card = el('div', { class: 'sm-card' });
    const full = el('div', { class: 'sm-full', hidden: true });
    root.append(card, full);

    function setSource(next) {
      if (next === 'live' && !liveState) return;
      source = next; srcPref = next; sel = null; hist.length = 0;
      s = next === 'live' ? JSON.parse(JSON.stringify(liveState)) : plan;
      renderAll();
    }
    function gotoChapter(c) {
      if (c < 0 || c >= chapters.length) return;
      sel = null;
      s = { ...s, c, cell: startCell(c) };
      if (source === 'plan') { plan = s; setJSON(SKEY, s); }
      renderAll();
    }
    const openMap = (c) => { full.hidden = false; if (c != null) gotoChapter(c); else renderAll(); };
    const closeMap = () => { full.hidden = true; sel = null; renderAll(); };

    function renderAll() {
      drawCard();
      if (!full.hidden) drawMap();
    }

    /* ---------------- сводная карточка ---------------- */
    function buildChips() {
      const stats = bucket(s), groups = new Map();
      const famOf = (k) => k.replace(/_(flat|percent)$/, '');
      s.plan.forEach((p, c) => p.stars.forEach((i) => {
        if (beacon(p, c, i)) return;
        const f = famOf(D.keys[chapters[c].stars[s.pack][i]]);
        groups.set(f, (groups.get(f) || 0) + (doubled(p, c, i) ? 2 : 1));
      }));
      return [...groups].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0])).slice(0, 4).map(([f]) => {
        const keys = Object.keys(stats).filter((k) => famOf(k) === f).sort((a) => (a.endsWith('_percent') ? -1 : 1));
        if (!keys.length) return null;
        const val = keys.map((k) => signed(stats[k]).replace('.', ru ? ',' : '.') + (D.flat_stats.includes(k) ? '' : '%')).join(' · ');
        return el('span', { class: 'sm-stat' }, pic(statIcon(keys[0])), statLabel(keys[0]), el('b', { text: val }));
      }).filter(Boolean);
    }
    function powerGroups() {
      const map = new Map();
      s.plan.forEach((p, c) => { if (p.power) map.set(p.power, [...(map.get(p.power) || []), c]); });
      return [...map];
    }
    const effects = (id, share) => Object.entries(D.powers[id].effects).map(([k, v]) => {
      const val = v * share * D.power_scale;
      return el('div', { class: 'sm-fx' + (val < 0 ? ' neg' : '') }, pic(statIcon(k)), el('span', {}, el('b', { text: signed(val) + (D.point_keys.includes(k) ? '' : '%') }), el('small', { text: statLabel(k) })));
    });
    function powerSheet(id, list) {
      sheet(powerName(id),
        el('div', { class: 'row' }, pic(powerArt(id), 'sm-bigart'),
          el('div', {}, el('span', { class: 'gtag gold', text: '×' + list.length }), el('div', { class: 'small', text: '♛ ' + tx('Выбрана в главах ', 'Chosen in chapters ') + list.map((c) => c + 1).join(', ') }))),
        effects(id, list.reduce((a, c) => a + chapters[c].share, 0)),
        btn('sm-gold', () => { closeSheet(); openMap(list[0]); }, tx('⚘ Показать на карте', 'Show on map')));
    }
    function drawCard() {
      clear(card);
      const c = s.c, p = s.plan[c];
      const free = Math.max(0, s.level - spent(s));
      const ready = Math.max(0, earned(s.level, c) - count(p, c));
      const plname = game && game.plan && game.plan.plan && game.plan.plan.recommended;
      card.append(...[
        el('div', { class: 'sm-head' },
          el('span', { class: 'sm-ico', text: '⚘' }),
          el('div', {}, el('h3', { text: tx('Звёздная карта', 'Star Map') }),
            el('small', { text: tx(`Глава ${c + 1} · Уровни с ${c * D.chapter_levels + 1} по ${(c + 1) * D.chapter_levels}`, `Chapter ${c + 1} · Levels ${c * D.chapter_levels + 1}–${(c + 1) * D.chapter_levels}`) })),
          el('span', { class: 'sm-slot', text: source === 'live' ? '🔖 ' + (game.slot || 1) : tx('План', 'Plan') })),
        liveState ? el('div', { class: 'sm-src' },
          btn(source === 'live' ? 'on' : '', () => setSource('live'), tx('Мой билд в игре', 'My game build')),
          btn(source === 'plan' ? 'on' : '', () => setSource('plan'), tx('Планировщик', 'Planner'))) : null,
        loadError ? el('div', { class: 'note bad', text: loadError }) : null,
        el('div', { class: 'sm-boxes' },
          el('div', {}, el('b', { text: '✪ ' + free }), el('small', { text: free ? tx('Свободные очки', 'Free points') : tx('Сейчас очков нет', 'No points right now') })),
          el('div', {}, el('b', { text: '⬡ ' + ready }), el('small', { text: tx(`${ready} готовы · Маяков поставлено: ${count(p, c)} из ${D.beacons_per_chapter}`, `${ready} ready · Beacons placed: ${count(p, c)} of ${D.beacons_per_chapter}`) }))),
      ].filter(Boolean));
      const chips = buildChips();
      if (chips.length) card.append(el('div', { class: 'sm-label', text: tx('Твой билд', 'Your build') }), el('div', { class: 'sm-chips' }, chips));
      const powers = powerGroups();
      if (powers.length) card.append(el('div', { class: 'sm-label', text: tx('Силы', 'Powers') }), el('div', { class: 'sm-chips' }, powers.map(([id, list]) =>
        btn('sm-power', () => powerSheet(id, list), pic(powerArt(id)), el('span', { text: powerName(id) }), list.length > 1 ? el('b', { text: '×' + list.length }) : null, el('i', { text: '›' })))));
      card.append(btn('sm-gold', () => openMap(), '⚘ ' + tx('Открыть звёздную карту', 'Open the Star Map')));
      if (source === 'live' && plname) card.append(el('div', { class: 'sm-auto' },
        el('div', {}, el('b', { text: tx('Автораспределение · ', 'Auto-spend · ') + ((ru && PLAN_RU[plname]) || IA.titleCase(plname)) }),
          el('small', { text: tx('Переключается только в игре.', 'Switch it in the game.') })),
        el('span', { class: 'sm-switch' + (game.plan.auto_spend ? ' on' : '') })));
    }

    /* ---------------- полноэкранная карта ---------------- */
    const COLORS = { attack: '#efa962', pet: '#a6e6ab', defense: '#97b8f5', life: '#f59ac0', crit: '#ffa08c', double: '#ffa08c', attr: '#92dcff', area: '#92dcff', gold: '#ffdd7a', exp: '#ffdd7a', drop: '#ffdd7a', default: '#cfcbe0' };
    const X = (col) => 32 + col * 35;
    const Y = (row) => 548 - (row - 1) * 46.3;
    const sv = (tag, attrs, ...kids) => {
      const n = document.createElementNS(NS, tag);
      for (const k in attrs) if (attrs[k] != null) { if (k === 'onclick') n.addEventListener('click', attrs[k]); else n.setAttribute(k, attrs[k]); }
      n.append(...kids.filter(Boolean));
      return n;
    };
    const svImg = (href, x, y, size, attrs) => sv('image', { href, x: x - size / 2, y: y - size / 2, width: size, height: size, ...attrs });
    const svText = (x, y, text, attrs) => { const n = sv('text', { x, y, ...attrs }); n.textContent = text; return n; };
    const hexShape = (x, y, r, color) => sv('g', { fill: 'none', stroke: color, 'stroke-width': 2.4, 'pointer-events': 'none' },
      sv('path', { d: `M${x} ${y - r}l${r * 0.87} ${r / 2}v${r}l${-r * 0.87} ${r / 2}l${-r * 0.87} ${-r / 2}v${-r}z` }),
      sv('circle', { cx: x, cy: y, r: r * 0.3, fill: color }));

    function drawBoard(c) {
      const p = s.plan[c], g = shapeOf(c);
      const at = (i) => [X(g.cells[i][1]), Y(g.cells[i][0])];
      const svg = sv('svg', { viewBox: '0 0 414 622', preserveAspectRatio: 'xMidYMin meet', class: 'sm-svg' });
      svg.append(sv('defs', {}, sv('radialGradient', { id: 'smGlow' }, sv('stop', { offset: '0', 'stop-color': '#fdf0c4', 'stop-opacity': '.34' }), sv('stop', { offset: '1', 'stop-color': '#fdf0c4', 'stop-opacity': '0' }))));
      for (const i of p.beacons.concat(c === 0 ? [D.starter] : [])) { const [x, y] = at(i); svg.append(sv('circle', { cx: x, cy: y, r: 52, fill: 'url(#smGlow)' })); }
      const line = (x1, y1, x2, y2, lit) => svg.append(sv('line', { x1, y1, x2, y2, class: lit ? 'sm-e on' : 'sm-e' }));
      const edges = [];
      g.cells.forEach((_, a) => g.neighbours[a].forEach((b) => { if (a < b) edges.push([a, b, on(p, c, a) && on(p, c, b)]); }));
      edges.sort((a, b) => a[2] - b[2]).forEach(([a, b, lit]) => line(...at(a), ...at(b), lit));

      /* вершина главы: силы колоды, корона, уровень открытия */
      g.end.forEach((i) => line(...at(i), 207, 38, !!p.power && on(p, c, i)));
      const pick = () => crownSheet(c);
      const opts = offered(c, s.pack, s.face);
      opts.forEach((id, n) => {
        const x = 110 + n * 28;
        svg.append(sv('g', { class: 'sm-tap', onclick: pick },
          sv('circle', { cx: x, cy: 38, r: 12, fill: '#17141f', stroke: p.power === id ? '#ffd873' : '#454055', 'stroke-width': 1.5 }),
          svImg(powerArt(id), x, 38, 22, { opacity: p.power === id ? 1 : 0.55 })));
      });
      svg.append(svText(86, 43, '➶', { class: 'sm-dim' }));
      svg.append(sv('g', { class: 'sm-tap', onclick: pick },
        sv('circle', { cx: 207, cy: 38, r: 22, fill: '#17141f', stroke: p.power ? '#ffd873' : '#5a546c', 'stroke-width': 1.5 }),
        p.power ? svImg(powerArt(p.power), 207, 38, 40) : svText(207, 47, '♛', { class: 'sm-crown' })));
      const gate = chapters[c].gate;
      const badge = p.power ? powerName(p.power) : s.level < gate ? tx('Уровень ', 'Level ') + gate : tx('Выбери силу', 'Pick a power');
      const bw = Math.min(170, badge.length * 6.8 + 16);
      svg.append(sv('rect', { x: 236, y: 28, width: bw, height: 20, rx: 6, class: 'sm-badge' }), svText(236 + bw / 2, 42, badge, { class: 'sm-badge-t' }));

      /* низ: сила прошлой главы — вход в эту */
      if (c > 0) {
        const prev = s.plan[c - 1].power;
        g.start.forEach((i) => line(207, 596, ...at(i), on(p, c, i)));
        svg.append(sv('g', { class: 'sm-tap', onclick: () => gotoChapter(c - 1) },
          sv('circle', { cx: 207, cy: 596, r: 19, fill: '#17141f', stroke: '#e8a13c', 'stroke-width': 2 }),
          prev ? svImg(powerArt(prev), 207, 596, 36) : svText(207, 602, '♛', { class: 'sm-dim' })));
      }

      g.cells.forEach((_, i) => {
        const [x, y] = at(i);
        const lit = on(p, c, i), isB = beacon(p, c, i);
        const key = D.keys[chapters[c].stars[s.pack][i]];
        const node = sv('g', { class: 'sm-tap sm-node' + (lit ? ' lit' : '') + (isB ? ' beacon' : ''), 'data-i': i, onclick: () => { sel = { c, i }; drawMap(); } });
        if (isB) node.append(sv('circle', { cx: x, cy: y, r: 19, fill: '#fdf0c4', stroke: '#fff7dc', 'stroke-width': 1.5 }), hexShape(x, y, 8, '#3b3020'));
        else {
          node.append(sv('circle', { cx: x, cy: y, r: 16, fill: lit ? COLORS[nodeType(key)] : '#16131f', stroke: lit ? '#ffffff66' : '#4a4560', 'stroke-width': 1.4 }),
            svImg(statIcon(key), x, y, lit ? 20 : 17, { opacity: lit ? 1 : 0.55 }));
          if (lit && doubled(p, c, i)) node.append(sv('circle', { cx: x, cy: y, r: 19, fill: 'none', stroke: '#fbeccb', 'stroke-width': 1.8 }));
        }
        if (sel && sel.c === c && sel.i === i) node.append(sv('circle', { cx: x, cy: y, r: 23, fill: 'none', stroke: '#fff', 'stroke-width': 1.6, 'stroke-dasharray': '5 4' }));
        svg.append(node);
      });

      /* маяки главы и уровень следующего */
      const have = count(p, c), can = earned(s.level, c);
      svg.append(sv('rect', { x: 8, y: 578, width: 104, height: 36, rx: 18, class: 'sm-pill' }));
      for (let n = 0; n < D.beacons_per_chapter; n++) {
        const x = 26 + n * 34;
        svg.append(sv('circle', { cx: x, cy: 596, r: 15, fill: n < have ? '#fdf0c4' : '#17141f', stroke: n < can ? '#fdf0c4' : '#4a4560', 'stroke-width': 1.4 }),
          n < can ? hexShape(x, 596, 7, n < have ? '#3b3020' : '#fdf0c4') : svText(x, 601, '🔒', { class: 'sm-lock' }));
      }
      const next = nextBeacon(c);
      if (next) svg.append(sv('rect', { x: 275, y: 584, width: 134, height: 24, rx: 9, class: 'sm-pill' }), svText(342, 600, '🔒 ' + tx('Далее: уровень ', 'Next: level ') + next, { class: 'sm-next' }));
      return svg;
    }
    const nextBeacon = (c) => {
      const n = earned(s.level, c);
      if (n >= D.beacons_per_chapter) return 0;
      return c * D.chapter_levels + Math.max(1, n * D.beacon_every);
    };

    function crownSheet(c) {
      const p = s.plan[c];
      sheet(tx(`Силы главы ${c + 1}`, `Chapter ${c + 1} powers`),
        source === 'live' ? el('p', { class: 'small muted', text: tx('Это ваш билд из игры: выбор меняется только в самой игре.', 'This is your game build: change it in the game.') }) : null,
        offered(c, s.pack, s.face).map((id) => el('div', { class: 'sm-pick' + (p.power === id ? ' on' : ''), onclick: () => {
          if (source === 'live') return;
          const ns = JSON.parse(JSON.stringify(s));
          ns.plan[c].power = p.power === id ? '' : id;
          if (commit(ns)) closeSheet();
        } }, pic(powerArt(id), 'sm-bigart'), el('div', {}, el('b', { text: powerName(id) + (p.power === id ? ' ✓' : '') }), effects(id, chapters[c].share)))),
        s.level < chapters[c].gate ? el('p', { class: 'small muted', text: tx('Открывается с уровня ', 'Unlocks at level ') + chapters[c].gate }) : null);
    }

    function toggleStar(c, i, asBeacon) {
      const ns = JSON.parse(JSON.stringify(s)), np = ns.plan[c];
      if (asBeacon) np.beacons = np.beacons.includes(i) ? np.beacons.filter((x) => x !== i) : [...np.beacons, i];
      else if (np.stars.includes(i)) { np.stars = np.stars.filter((x) => x !== i); np.beacons = np.beacons.filter((x) => x !== i); }
      else np.stars.push(i);
      commit(ns);
    }
    // держит ли звезда другие (без неё путь к старту рвётся)
    const holds = (p, c, i) => !linked({ ...p, stars: p.stars.filter((x) => x !== i) }, c);

    function infoCard() {
      const box = el('div', { class: 'sm-info' });
      const c = s.c, p = s.plan[c];
      const free = Math.max(0, s.level - spent(s));
      if (!sel || sel.c !== c) {
        box.append(el('span', { class: 'sm-pts', text: '✪ ' + free }), el('div', {},
          el('b', { text: free ? tx('Свободные очки: ', 'Free points: ') + free : tx('Сейчас очков нет', 'No points right now') }),
          el('small', { text: free ? tx('Нажми на звезду', 'Tap a star') : tx('Следующее очко на уровне ', 'Next point at level ') + (s.level + 1) })));
        return box;
      }
      const i = sel.i, lit = on(p, c, i), isB = beacon(p, c, i), fixed = c === 0 && i === D.starter;
      const key = D.keys[chapters[c].stars[s.pack][i]];
      const near = !lit && open(s, c) && touches(p, c, i);
      const status = lit
        ? (isB ? tx('⬡ Маяк: соседние звёзды ×2', '⬡ Beacon: neighbours ×2') : holds(p, c, i) ? tx('🔒 Держит другие звёзды', '🔒 Holds other stars') : tx('✓ Взята', '✓ Taken') + (doubled(p, c, i) ? tx(' · ×2 от маяка', ' · ×2 from a beacon') : ''))
        : !near ? tx('🔒 Нет пути от взятых звёзд', '🔒 No path from your stars')
          : free ? tx('Можно взять', 'Available') : '🔒 ' + tx('Уровень ', 'Level ') + (s.level + 1);
      const next = nextBeacon(c);
      box.classList.add('node');
      box.append(el('span', { class: 'sm-big' + (lit ? ' lit' : ''), style: lit ? '--c:' + (isB ? '#fdf0c4' : COLORS[nodeType(key)]) : null }, isB ? hexIcon() : pic(statIcon(key))),
        el('div', {},
          el('b', { text: isB ? tx('Маяк', 'Beacon') : showStat(key, starVal(c, i, p).value).replace('.', ru ? ',' : '.') + ' ' + statLabel(key) }),
          el('span', { class: 'sm-status', text: status }),
          next ? el('small', { text: tx('Следующий маяк: уровень ', 'Next beacon: level ') + next }) : null,
          source === 'plan' && !fixed && (lit || near) ? el('div', { class: 'row' },
            btn('btn small primary', () => toggleStar(c, i), lit ? tx('Убрать', 'Remove') : tx('Взять', 'Take')),
            lit ? btn('btn small', () => toggleStar(c, i, true), isB ? tx('Снять маяк', 'Remove beacon') : tx('⬡ Маяк', '⬡ Beacon')) : null) : null));
      return box;
    }

    function drawMap() {
      clear(full);
      const c = s.c, p = s.plan[c], need = D.chapter_min_points;
      const bar = el('span', { class: 'sm-bar' }, Array.from({ length: 5 }, (_, n) => el('i', { class: cost(p) >= (n + 1) * need / 5 ? 'on' : null })));
      const backdrop = img('images/constellations/starmap-backdrop.webp');
      full.append(
        el('div', { class: 'sm-top' },
          btn('sm-nav', closeMap, '←'),
          btn('sm-nav', () => gotoChapter(c - 1), '⌄'),
          el('div', { class: 'sm-title' }, el('b', { text: tx('Глава ', 'Chapter ') + (c + 1) }), el('span', {}, '✪ ', bar, el('b', { text: ' ' + cost(p) }), '/' + need)),
          btn('sm-nav', () => gotoChapter(c + 1), '⌃'),
          el('span', { class: 'spacer' }),
          btn('sm-nav wide', () => (liveState ? setSource(source === 'live' ? 'plan' : 'live') : null), source === 'live' ? '🔖 ' + (game.slot || 1) : tx('План', 'Plan')),
          btn('sm-nav wide', buildSheet, tx('▤ Билд', '▤ Build'))),
        el('div', { class: 'sm-sky', style: backdrop ? `background-image:url("${backdrop}")` : null }, drawBoard(c)),
        infoCard());
    }

    /* ---------------- «Билд»: итоги и инструменты ---------------- */
    function totals() {
      const stats = bucket(s), factors = layer(s), out = [];
      const groups = [
        [tx('Урон', 'Damage'), ['attack_damage_flat', 'attack_damage_percent', 'pt_attack', 'pet_damage_flat', 'pet_damage_percent', 'pt_pet', 'pt_retaliation', 'crit_chance', 'crit_damage', 'pt_crit_damage', 'double_hit_chance', 'double_damage_chance', 'pt_double']],
        [tx('Защита и лечение', 'Defense & healing'), ['defense', 'defense_percent', 'max_hp_flat', 'max_hp_percent', 'pt_max_hp', 'life_on_hit', 'life_on_kill', 'pt_life']],
        [tx('Атрибуты', 'Attributes'), ['strength', 'dexterity', 'intelligence']],
        [tx('Охота', 'Hunt'), ['area_damage_pct', 'pt_area', 'focus_damage_pct', 'pt_focus', 'pt_pack_extra', 'pt_pack_rarity']],
        [tx('Награды', 'Rewards'), ['gold_gain', 'pt_gold', 'exp_gain', 'pt_xp', 'item_drop_chance', 'material_drop_chance', 'pt_drops', 'pt_rubies', 'pt_eggs']],
      ];
      for (const [title, keys] of groups) {
        const rows = keys.map((k) => {
          const isLayer = k.startsWith('pt_');
          if (!Object.hasOwn(isLayer ? factors : stats, k)) return null;
          const v = isLayer ? pct(factors, k) : stats[k];
          const unit = D.point_keys.includes(k) || (!isLayer && D.flat_stats.includes(k)) ? '' : '%';
          return el('div', { class: 'trow' }, el('span', { text: statLabel(k) + (isLayer ? tx(' (сила)', ' (power)') : '') }), el('b', { class: v < 0 ? 'neg' : 'pos', text: signed(v) + unit }));
        }).filter(Boolean);
        if (rows.length) out.push(el('h4', { text: title }), ...rows);
      }
      return el('div', { class: 'totals' }, out);
    }
    function buildSheet() {
      let tools = null;
      if (source === 'plan') {
        const again = () => buildSheet();
        const level = el('input', { type: 'number', min: 1, max: D.max_level || 9843, value: s.level, style: 'width:110px', onchange: (e) => { commit({ ...s, level: Math.max(1, +e.target.value || 1) }); again(); } });
        const face = el('select', { onchange: (e) => { commit({ ...s, face: e.target.value }); again(); } }, D.faces.map((f) => el('option', { value: f, selected: f === s.face }, (ru && { attack: 'Атака', pet: 'Питомец', retaliation: 'Возмездие', harmony: 'Гармония' }[f]) || IA.titleCase(f))));
        const link = el('input', { type: 'text', placeholder: 'm2~…', style: 'flex:1;min-width:0' });
        tools = el('div', {},
          el('div', { class: 'row' }, el('label', { class: 'field' }, t('sm.level'), level), el('label', { class: 'field' }, t('sm.face'), face)),
          el('div', { class: 'row', style: 'margin-top:8px' },
            btn('btn small primary', () => { fillTo(s, s.c); again(); }, '⚡ ' + t('sm.auto')),
            btn('btn small', () => { let last = 0; while (last + 1 < chapters.length && open(s, last + 1)) last++; fillTo(s, Math.min(last, Math.floor((s.level - 1) / D.chapter_levels))); again(); }, tx('⚡ до уровня', '⚡ to level')),
            btn('btn small', () => { if (hist.length) { s = plan = hist.pop(); setJSON(SKEY, s); renderAll(); again(); } }, t('common.undo')),
            btn('btn small', () => { commit({ ...s, plan: chapters.map(empty) }, tx('Сборка сброшена', 'Build cleared')); again(); }, t('common.reset'))),
          el('div', { class: 'row', style: 'margin-top:8px' }, link,
            btn('btn small', () => { try { const ns = decode(link.value.trim()); if (commit(ns, tx('Сборка импортирована', 'Build imported'))) again(); } catch (e) { toast(tx('Ссылка не подошла: ', 'Bad link: ') + e.message, 4200); } }, '↓'),
            btn('btn small', async () => { link.value = encode(s); try { await navigator.clipboard.writeText(link.value); toast(tx('Ссылка скопирована', 'Link copied')); } catch {} }, t('common.copy'))));
      }
      sheet(tx('Билд', 'Build'),
        tools,
        liveState && source === 'live' ? btn('sm-gold', () => { plan = JSON.parse(JSON.stringify(liveState)); setJSON(SKEY, plan); setSource('plan'); closeSheet(); toast(tx('Билд из игры скопирован в планировщик', 'Game build copied to the planner')); }, tx('Изменить копию в планировщике', 'Edit a copy in the planner')) : null,
        totals());
    }

    renderAll();
    if (IA.live && IA.live.hasToken()) {
      try {
        game = await IA.live.get('/api/constellations?stats=0', 30000);
        liveState = fromGame(game);
        if (srcPref !== 'plan') setSource('live'); else renderAll();
      } catch (e) {
        loadError = tx('Билд из игры не загрузился: ', 'Could not load the game build: ') + e.message;
        renderAll();
      }
    }
  }

  IA.registerView('starmap', render);
  IA.registerView('talents', render); // «Навыки → Звёздная карта», как в игре
})();
