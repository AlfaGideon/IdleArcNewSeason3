/* Навыки класса — перенос официальных правил /planners/class-skills. */
(function () {
  'use strict';
  const { el, clear, t, clsName, toast, getJSON, setJSON } = IA;

  /* ================= приоритеты навыков по цели (для «Советов») ================= */
  const KEYWORDS = {
    attack: ['attack damage', 'crit', 'double damage', 'double hit', 'extra hit', 'boss damage', 'area damage', 'focus damage', 'first attack', 'heavy swing', 'triple'],
    pet: ['pet damage', 'your pet', 'pet deals', 'pet egg', 'pet mastery', 'pet xp', 'bite'],
    retaliation: ['retaliation', 'block', 'defense', 'miss you', 'dodge'],
    economy: ['gold', 'material drop', 'item drop', 'ruby drop', 'rune drop', 'experience'],
    sustain: ['life on hit', 'life on kill', 'max life', 'less damage', 'heal', 'defense', 'survive'],
    hybrid: ['attack damage', 'pet damage', 'defense', 'life'],
  };
  function skillScore(sk, goal) {
    const text = (sk.line || '').toLowerCase() + ' ' + (sk.name || '').toLowerCase();
    let score = 0;
    for (const kw of KEYWORDS[goal] || KEYWORDS.attack) if (text.includes(kw)) score++;
    if (sk.ultimate) score += 0.5; // ульты всегда в расчете
    if (sk.tier <= 3) score += 0.3; // ранние ранги доступнее
    return score;
  }
  function skillPriorities(cls, goal) {
    const cl = IA.data.classes;
    const clsKey = { 1: 'warrior', 2: 'archer', 3: 'mage', 4: 'rogue', 5: 'druid' }[cls] || 'warrior';
    const data = cl.classes[clsKey];
    if (!data) return [];
    return data.trees.map((tree) => {
      const scored = tree.skills.map((sk) => ({ sk, s: skillScore(sk, goal) }))
        .sort((a, b) => b.s - a.s);
      const top = scored.slice(0, 4).filter((x) => x.s > 0).map(({ sk }) => ({
        name: sk.name + (sk.ultimate ? ' (Ult)' : ''),
        why: (sk.line || '').replace(/\{[a-z]\}/g, '…').slice(0, 90),
        id: sk.id,
      }));
      const ids = new Set(tree.skills.map((s) => s.id));
      return { name: tree.name, top, ids };
    });
  }
  IA.skillPriorities = skillPriorities;

  /* ================= состояние ================= */
  const SKEY = 'ia3:skills:v1';
  function loadState() {
    return getJSON(SKEY, null) || { cls: IA.profile().cls || 1, level: 100, bonus: 0, ranks: {} };
  }
  function saveState(s) { setJSON(SKEY, s); }

  /* ================= FNV-1a как в официальном планировщике ================= */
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

  /* ================= правила ================= */
  function engine(cl) {
    const budget = (s) => 1 + Math.floor((s.level - 1) / cl.levels_per_point);
    const trees = (s) => cl.classes[s.clsKey].trees;
    const allSkills = (s) => trees(s).flatMap((tr) => tr.skills);
    const rank = (s, id) => s.ranks[id] ?? 0;
    const spent = (s) => Object.values(s.ranks).reduce((a, b) => a + b, 0);
    const pointsIn = (s, tree, gate) => tree.skills.reduce((sum, k) => sum + (k.gate < gate ? rank(s, k.id) : 0), 0);
    const byId = (s, id) => allSkills(s).find((k) => k.id === id);

    function requirement(s, tree, k) {
      if (s.level < k.level) return (IA.lang === 'ru' ? 'Нужен уровень ' : 'Reach level ') + k.level;
      const gap = k.gate - pointsIn(s, tree, k.gate);
      if (gap > 0) return (IA.lang === 'ru' ? 'Вложи ещё ' : 'Spend ') + gap + (IA.lang === 'ru' ? ' в нижние тиры дерева ' : ' more in lower tiers of ') + tree.name;
      const missing = (k.needs || []).find((id) => !rank(s, id));
      if (missing) return (IA.lang === 'ru' ? 'Сначала ' : 'Learn ') + byId(s, missing).name;
      if (k.ultimate && tree.skills.filter((o) => o.ultimate && o !== k && rank(s, o.id)).length >= cl.ultimate.per_tree) {
        return IA.lang === 'ru' ? 'Сначала убери другой Ультимейт в ' + tree.name : 'Remove the other Ultimate in ' + tree.name;
      }
      return '';
    }
    function validate(s) {
      if (spent(s) > budget(s)) return IA.lang === 'ru' ? 'Не хватает очков. Повысь уровень или сними ранг.' : 'Too few skill points. Raise your level or refund a rank.';
      for (const [id, r] of Object.entries(s.ranks)) {
        const k = byId(s, id);
        if (!k || !Number.isInteger(r) || r < 1 || r > k.max) return IA.lang === 'ru' ? 'Неверный навык или ранг.' : 'Invalid skill or rank.';
        const reason = requirement(s, trees(s).find((tr) => tr.skills.includes(k)), k);
        if (reason) return k.name + ': ' + reason;
      }
      return '';
    }
    function requirementOf(s, tree, k) { return requirement(s, tree, k); }
    return { budget, trees, allSkills, rank, spent, validate, requirement: requirementOf, byId };
  }

  /* ================= лимиты ================= */
  function limitRows(cl, s) {
    const rows = [];
    for (const [key, lim] of Object.entries(cl.limits || {})) {
      let sum = lim.base || 0;
      const parts = [];
      for (const part of lim.parts || []) {
        const r = s.ranks[part.id] || 0;
        if (r) { sum += r * part.per_rank; parts.push(`${part.per_rank}×${r}`); }
      }
      const gateOk = !lim.gate || (s.ranks[lim.gate] || 0) > 0;
      if (sum > 0 || lim.gate) rows.push({ key, cap: lim.cap, sum: Math.round(sum * 100) / 100, gateOk, parts });
    }
    return rows.sort((a, b) => (b.sum / b.cap) - (a.sum / a.cap));
  }

  /* ================= рендер ================= */
  function encode(s, rev) {
    const ranks = Object.entries(s.ranks).sort().map(([id, r]) => id + '.' + r);
    return buildLink(['c2', rev, s.level, s.clsKey, s.bonus, '', ...ranks]);
  }
  function decode(link, cl) {
    const [fmt, rev, level, clsKey, bonus, , ...ranks] = readLink(link);
    if (fmt !== 'c2' || !cl.classes[clsKey]) throw new Error('format');
    const s = { clsKey, level: +level, bonus: +bonus || 0, ranks: {} };
    for (const r of ranks) { const [id, n] = r.split('.'); s.ranks[id] = +n; }
    return s;
  }

  async function render(root) {
    const cl = IA.data.classes;
    let s = loadState();
    if (!cl.classes[s.clsKey]) s = { ...s, clsKey: 'warrior', ranks: {} };
    const eng = engine(cl);
    const hist = [];

    const selCls = el('select', { onchange: (e) => { s = { ...s, clsKey: e.target.value, ranks: {} }; commit(); } },
      Object.keys(cl.classes).map((k) => el('option', { value: k, selected: k === s.clsKey }, cl.classes[k].name + ' · ' + clsName({ warrior: 1, archer: 2, mage: 3, rogue: 4, druid: 5 }[k]))));
    const inpLevel = el('input', { type: 'number', min: 1, max: cl.max_level || 9843, value: s.level, style: 'width:110px', onchange: (e) => { const v = Math.max(1, Math.min(cl.max_level || 9843, +e.target.value || 1)); s = { ...s, level: v }; commit(); } });
    const inpBonus = el('input', { type: 'number', min: 0, max: 20, value: s.bonus || 0, style: 'width:70px', title: t('sk.bonus_hint'), onchange: (e) => { s = { ...s, bonus: Math.max(0, +e.target.value || 0) }; commit(); } });
    const budgetChip = el('span', { class: 'chip gold' });
    const undoBtn = el('button', { class: 'btn small', disabled: true, onclick: () => { if (hist.length) { s = hist.pop(); commit(); } } }, t('common.undo'));
    const resetBtn = el('button', { class: 'btn small', onclick: () => { hist.push(s); s = { ...s, ranks: {} }; commit(); } }, t('common.reset'));
    const linkInput = el('input', { type: 'text', placeholder: 'c2~…', style: 'flex:1;min-width:220px' });
    const importBtn = el('button', { class: 'btn small', onclick: () => { try { const ns = decode(linkInput.value.trim(), cl); if (eng.validate(ns)) throw new Error(eng.validate(ns)); hist.push(s); s = ns; commit(); toast('OK'); } catch (e) { toast((IA.lang === 'ru' ? 'Ссылка не подошла: ' : 'Bad link: ') + e.message, 4000); } } }, '↓');
    const copyBtn = el('button', { class: 'btn small', onclick: async () => { const link = encode(s, cl.revision); linkInput.value = link; try { await navigator.clipboard.writeText(link); toast(IA.lang === 'ru' ? 'Ссылка скопирована' : 'Link copied'); } catch {} } }, t('common.copy'));

    const budgetInfo = el('div', { class: 'row small muted' });
    const grid = el('div', { class: 'skill-grid' });
    const limitsBox = el('div', { class: 'card' }, el('h3', {}, t('sk.limits')));
    const foot = el('div', { class: 'row', style: 'margin-top:12px' }, linkInput, importBtn, copyBtn);

    /* ================= снимки сборок (B7) ================= */
    const BKEY = 'ia3:builds:v1';
    const tx2 = (r, e) => IA.lang === 'ru' ? r : e;
    let builds = getJSON(BKEY, []);
    if (!Array.isArray(builds)) builds = [];
    const saveBuilds = () => setJSON(BKEY, builds);
    const buildsBox = el('div', { class: 'card' });
    const snapName = el('input', { type: 'text', placeholder: tx2('Имя снимка…', 'Snapshot name…'), style: 'flex:1;min-width:160px' });
    const cmpA = el('select', { onchange: () => drawCompare() });
    const cmpB = el('select', { onchange: () => drawCompare() });
    const cmpOut = el('div', {});
    const txtBox = el('textarea', { rows: 5, style: 'width:100%', placeholder: tx2('Текст сборки для чата (экспорт/импорт)', 'Build text for chat (export/import)') });

    root.append(
      el('div', { class: 'card' },
        el('div', { class: 'row' },
          el('label', { class: 'field' }, t('common.class'), selCls),
          el('label', { class: 'field' }, t('common.level'), inpLevel),
          el('label', { class: 'field', title: t('sk.bonus_hint') }, t('sk.bonus'), inpBonus),
          budgetChip, undoBtn, resetBtn,
          el('span', { class: 'spacer' }),
          budgetInfo)),
      grid, limitsBox, foot, buildsBox);

    function commit() {
      const err = eng.validate(s);
      if (err) { toast(err, 3500); return false; }
      hist.push({ ...s }); if (hist.length > 60) hist.shift();
      saveState(s);
      renderAll();
      renderBuilds();
      return true;
    }
    function renderAll() {
      undoBtn.disabled = !hist.length;
      inpLevel.value = s.level; inpBonus.value = s.bonus || 0; selCls.value = s.clsKey;
      const total = eng.budget(s), used = eng.spent(s);
      budgetChip.textContent = `${t('sk.points_budget')}: ${used}/${total}`;
      budgetInfo.textContent = IA.lang === 'ru'
        ? `Очки: 1 + ⌊(уровень−1)/${cl.levels_per_point}⌋ · ульты не берут бонус «все навыки»`
        : `Points: 1 + ⌊(level−1)/${cl.levels_per_point}⌋ · ultimates ignore the all-skills bonus`;
      clear(grid);
      const trees = eng.trees(s);
      trees.forEach((tree, ti) => {
        const pts = tree.skills.reduce((sum, k) => sum + eng.rank(s, k.id), 0);
        const treeBox = el('div', { class: 'tree' },
          el('h4', {}, tree.name, ' ', el('span', { class: 'chip plain', text: `${pts} ${t('common.points')}` })));
        for (const k of tree.skills) treeBox.append(skillRow(s, tree, k, ti));
        grid.append(treeBox);
      });
      // лимиты
      clear(limitsBox);
      limitsBox.append(el('h3', {}, t('sk.limits')));
      const rows = limitRows(cl, s).filter((r) => r.sum > 0 || r.gateOk === false).slice(0, 12);
      if (!rows.length) limitsBox.append(el('p', { class: 'muted small' }, IA.lang === 'ru' ? 'Вложи очки — здесь появятся лимиты.' : 'Spend points to see caps.'));
      const tbl = el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: IA.lang === 'ru' ? 'Параметр' : 'Cap' }), el('th', { class: 'num', text: 'сейчас / cap' }), el('th', { text: '' }))),
        el('tbody', {}, rows.map((r) => {
          const pctv = Math.min(100, Math.round((r.sum / r.cap) * 100));
          return el('tr', {},
            el('td', {}, IA.statName(r.key)),
            el('td', { class: 'num' }, `${r.sum} / ${r.cap}`),
            el('td', {}, r.gateOk === false
              ? el('span', { class: 'chip bad', text: IA.lang === 'ru' ? 'нужен гейт-навык' : 'gate skill needed' })
              : el('span', { class: 'chip ' + (pctv >= 100 ? 'good' : 'plain'), text: pctv + '%' })));
        })));
      limitsBox.append(tbl);
    }

    function skillRow(s, tree, k, ti) {
      const r = eng.rank(s, k.id);
      const reason = eng.requirement(s, tree, k);
      const locked = !!reason;
      const row = el('div', { class: 'skill' + (k.ultimate ? ' ult' : '') + (locked ? ' locked' : '') });
      const ico = el('div', { class: 'ico' });
      if (k.image) ico.append(el('img', { src: 'https://idlearc.com/static/images/classes/skills/' + k.image, alt: '', loading: 'lazy', onerror: function () { this.remove(); } }));
      const nm = el('div', { class: 'nm' }, k.name,
        k.ultimate ? el('span', { class: 'chip violet' }, 'ULT') : null,
        el('span', { class: 'chip plain' }, 'T' + k.tier),
        r ? el('span', { class: 'chip good' }, r + '/' + k.max) : null);
      const ln = el('div', { class: 'ln', text: renderLine(k, s) });
      const pips = el('div', { class: 'ranks' });
      for (let i = 1; i <= k.max; i++) {
        pips.append(el('span', { class: 'rank-pip' + (i <= r ? ' on' : '') + (k.ultimate ? ' ult' : ''), text: String(i) }));
      }
      const body = el('div', { class: 'body' }, nm, ln, pips);
      if (locked && r === 0) body.append(el('div', { class: 'small', style: 'color:var(--warn)', text: reason }));
      row.append(ico, body);
      row.title = reason || k.name;
      row.addEventListener('click', () => {
        const ns = { ...s, ranks: { ...s.ranks } };
        const cur = ns.ranks[k.id] || 0;
        if (cur >= k.max) delete ns.ranks[k.id];
        else ns.ranks[k.id] = cur + 1;
        const err = eng.validate(ns);
        if (err) { toast(err, 3500); return; }
        hist.push({ ...s }); if (hist.length > 60) hist.shift();
        s = ns; saveState(s); renderAll();
      });
      return row;
    }

    /* Шаблон строки навыка: подставляем per_rank × ранг (как официальный планировщик). */
    function renderLine(k, s) {
      let line = k.line || '';
      const letters = ['a', 'b', 'c', 'd'];
      (k.numbers || []).forEach((n, i) => {
        let val;
        if (n.ranks) val = n.ranks[Math.max(0, Math.min(n.ranks.length - 1, (s.ranks[k.id] || 1) - 1))];
        else val = (n.per_rank || 0) * (s.ranks[k.id] || 1);
        if (n.limit != null) val = Math.min(val, n.limit);
        line = line.replace(new RegExp('\\{' + letters[i] + '\\}', 'g'), String(+val.toFixed(2)));
      });
      line = line.replace(/\{[a-z]\}/g, '?');
      if (IA.lang === 'ru') line = ruLine(line);
      return line;
    }

    /* Механический перевод числовых стат в шаблоне; повествование остаётся EN. */
    const PHRASES = [
      [/Attack Damage/gi, 'Урон'], [/Pet Damage/gi, 'Урон питомца'], [/Crit Chance/gi, 'Шанс крита'],
      [/Crit Damage/gi, 'Крит. урон'], [/Double Damage Chance/gi, 'Шанс двойного урона'],
      [/Extra Hit Chance/gi, 'Шанс доп. удара'], [/Double Hit Chance/gi, 'Шанс двойного удара'],
      [/Boss Damage/gi, 'Урон боссам'], [/Area Damage/gi, 'Урон по площади'], [/Focus Damage/gi, 'Урон по цели'],
      [/Life on Hit/gi, 'Здоровье за удар'], [/Life on Kill/gi, 'Здоровье за убийство'],
      [/Max Life/gi, 'Макс. здоровье'], [/Max Health/gi, 'Макс. здоровье'], [/Defense/gi, 'Защита'],
      [/Retaliation/gi, 'Ответный удар'], [/Block Chance/gi, 'Шанс блока'], [/Dodge/gi, 'Уклонение'],
      [/Gold/gi, 'Золото'], [/Material Drops/gi, 'Дроп материалов'], [/Item Drops/gi, 'Дроп предметов'],
      [/Ruby Drops/gi, 'Дроп рубинов'], [/Rune Drops/gi, 'Дроп рун'], [/Pet Egg Drops/gi, 'Дроп яиц питомцев'],
      [/Pet XP/gi, 'Опыт питомцев'], [/Strength/gi, 'Сила'], [/Dexterity/gi, 'Ловкость'], [/Intelligence/gi, 'Интеллект'],
      [/Chance/gi, 'шанс'], [/monsters?/gi, 'монстров'], [/monster/gi, 'монстр'], [/damage/gi, 'урон'],
      [/you/gi, 'ты'], [/Your/gi, 'Твой'], [/your/gi, 'твой'],
    ];
    function ruLine(line) {
      let out = line;
      for (const [re, to] of PHRASES) out = out.replace(re, to);
      return out;
    }

    function applyBuild(b) {
      const ns = { clsKey: b.clsKey, cls: s.cls, level: b.level || s.level, bonus: b.bonus || 0, ranks: { ...b.ranks } };
      const err = eng.validate(ns);
      if (err) { toast(tx2('Снимок не подошёл: ', 'Bad snapshot: ') + err, 4000); return; }
      hist.push({ ...s }); s = ns; commit();
    }
    function resolveBuild(v) {
      if (v === 'cur') return { name: tx2('Текущая', 'Current'), clsKey: s.clsKey, level: s.level, bonus: s.bonus || 0, ranks: s.ranks };
      return builds[+String(v).slice(1)] || null;
    }
    function drawCompare() {
      clear(cmpOut);
      const A = resolveBuild(cmpA.value), B = resolveBuild(cmpB.value);
      if (!A || !B) return;
      if ((A.clsKey || '') !== (B.clsKey || '')) {
        cmpOut.append(el('p', { class: 'small muted' }, tx2('Сравнивать можно сборки одного класса.', 'Only builds of the same class can be compared.')));
        return;
      }
      const d = IA.builds.diffBuilds(cl, A, B);
      cmpOut.append(el('p', { class: 'small' },
        el('b', {}, `${A.name || ''} → ${B.name || ''}: `),
        `${d.totalA} → ${d.totalB} (${d.delta > 0 ? '+' : ''}${d.delta} ${tx2('очк.', 'pts')})`));
      if (!d.rows.length) { cmpOut.append(el('p', { class: 'small muted' }, tx2('Различий нет.', 'No differences.'))); return; }
      cmpOut.append(el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: tx2('Навык', 'Skill') }), el('th', { text: tx2('Дерево', 'Tree') }), el('th', { class: 'num', text: 'A' }), el('th', { class: 'num', text: 'B' }), el('th', { class: 'num', text: 'Δ' }))),
        el('tbody', {}, d.rows.map((r) => el('tr', {},
          el('td', {}, r.name + (r.ult ? ' (Ult)' : '')),
          el('td', { class: 'small muted' }, r.tree),
          el('td', { class: 'num' }, r.from || '—'),
          el('td', { class: 'num' }, r.to || '—'),
          el('td', { class: 'num' }, el('span', { class: 'chip ' + (r.delta > 0 ? 'good' : 'bad'), text: (r.delta > 0 ? '+' : '') + r.delta })))))));
    }
    function importText() {
      const parsed = IA.builds.parseText(cl, s.clsKey, txtBox.value);
      if (!Object.keys(parsed.ranks).length) {
        toast(tx2('Не нашёл навыков в тексте — нужен текущий класс: ' + s.clsKey, 'No skills found in text — current class is needed: ' + s.clsKey), 4000);
        return;
      }
      const ns = { ...s, ranks: parsed.ranks };
      const err = eng.validate(ns);
      if (err) { toast(tx2('Не сошлось: ', 'Does not validate: ') + err, 4000); return; }
      hist.push({ ...s }); s = ns; commit();
      toast(tx2('Импортировано навыков: ', 'Imported skills: ') + Object.keys(parsed.ranks).length +
        (parsed.unknown.length ? tx2(', не распознано строк: ', ', unknown lines: ') + parsed.unknown.length : ''));
    }
    function renderBuilds() {
      clear(buildsBox);
      buildsBox.append(el('h3', {}, tx2('Снимки сборок', 'Build snapshots')));
      buildsBox.append(el('div', { class: 'row' }, snapName,
        el('button', { class: 'btn small', onclick: () => {
          const snap = IA.builds.makeSnapshot(s, snapName.value, Date.now());
          builds.unshift(snap); if (builds.length > 20) builds.length = 20;
          snapName.value = ''; saveBuilds(); renderBuilds();
          toast(tx2('Снимок сохранён', 'Snapshot saved'));
        } }, tx2('Сохранить текущий', 'Save current'))));
      if (!builds.length) buildsBox.append(el('p', { class: 'muted small' }, tx2('Снимков пока нет.', 'No snapshots yet.')));
      builds.forEach((b, i) => {
        buildsBox.append(el('div', { class: 'row' },
          el('b', { text: b.name }),
          el('span', { class: 'muted small' }, `${b.clsKey} · ${IA.builds.spentOf(b.ranks)} ${tx2('очк.', 'pts')} · ${new Date(b.savedAt).toLocaleDateString(IA.lang === 'ru' ? 'ru-RU' : 'en-US')}`),
          el('button', { class: 'btn small', onclick: () => applyBuild(b) }, tx2('Применить', 'Apply')),
          el('button', { class: 'btn small', onclick: async () => { const txt = IA.builds.exportText(cl, b, IA.lang); txtBox.value = txt; try { await navigator.clipboard.writeText(txt); toast(tx2('Текст скопирован', 'Text copied')); } catch {} } }, tx2('Экспорт', 'Export')),
          el('button', { class: 'btn small', onclick: () => { builds.splice(i, 1); saveBuilds(); renderBuilds(); } }, '✕')));
      });
      const fillSel = (sel, keep) => {
        clear(sel);
        sel.append(el('option', { value: 'cur' }, tx2('Текущая сборка', 'Current build')));
        builds.forEach((b, i) => sel.append(el('option', { value: 'b' + i }, b.name)));
        sel.value = keep || 'cur';
      };
      const keepA = cmpA.value, keepB = cmpB.value;
      fillSel(cmpA, builds.length ? 'b0' : keepA);
      fillSel(cmpB, keepB);
      if (cmpA.value === cmpB.value && builds.length) cmpB.value = 'cur';
      buildsBox.append(el('div', { class: 'row' },
        el('label', { class: 'field' }, tx2('Было', 'From'), cmpA),
        el('span', {}, '→'),
        el('label', { class: 'field' }, tx2('Стало', 'To'), cmpB),
        el('button', { class: 'btn small', onclick: drawCompare }, tx2('Сравнить', 'Compare'))));
      buildsBox.append(cmpOut);
      buildsBox.append(txtBox);
      buildsBox.append(el('div', { class: 'row' },
        el('button', { class: 'btn small', onclick: async () => { const txt = IA.builds.exportText(cl, s, IA.lang); txtBox.value = txt; try { await navigator.clipboard.writeText(txt); toast(tx2('Текст скопирован', 'Text copied')); } catch {} } }, tx2('Экспорт текущей', 'Export current')),
        el('button', { class: 'btn small', onclick: importText }, tx2('Импорт из текста', 'Import text')),
        el('span', { class: 'muted small' }, tx2('Формат: «Навык xN» построчно или через ·', 'Format: “Skill xN” per line or separated by ·'))));
      drawCompare();
    }

    renderAll();
    renderBuilds();
  }

  IA.registerView('skills', render);
})();
