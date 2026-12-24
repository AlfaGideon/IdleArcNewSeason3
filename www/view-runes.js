/* Руны — дословная копия игрового экрана (эталон: скриншоты 2026-12-24,
   Screenshot_20261224-013348/013401/013422/013430):
   Пресеты → Сетка рун (квадратные клетки, правильные размеры рун, Выбрать,
   Извлечь пыль/Улучшить все/Пробудить все/слайдер Макс) → Рунные слова
   (раздел с рамочными карточками слов + Кодекс + выбор слов) → Сумка рун
   (счётчик, +, Массовый разбор, Новые/Фильтр) → Бонусы рун.
   Подписи — официальные строки игры (разведка волн1–7), эндпоинты — официальные. */
(function () {
  'use strict';
  const { el, registerView, toast, gicon } = IA;
  const L = IA.live;
  const { card, line, num, tx, cap, modal, confirmAct } = IA.ui;

  /* Официальные RU-названия рунных слов (бандл игры, волна7) */
  const WORD_RU = {
    avatar_of_war: 'Аватар войны', grand_menagerie: 'Великий зверинец', kings_ransom: 'Королевский выкуп',
    world_spirit: 'Дух мира', trinity_of_blood: 'Троица крови', predators_focus: 'Хищный взор',
    immortal_bulwark: 'Бессмертный бастион', packmasters_call: 'Зов вожака стаи', midas_touch: 'Прикосновение Мидаса',
    enlightenment: 'Просветление', war_machine: 'Машина войны', beastheart: 'Сердце зверя',
    berserkers_edge: 'Грань берсерка', iron_bulwark: 'Железный бастион', scholars_fortune: 'Богатство учёного',
    wild_hunt: 'Дикая охота', hunters_instinct: 'Охотничий инстинкт', golden_strike: 'Золотой удар',
    sages_bastion: 'Оплот мудреца', lifeblood: 'Живая кровь', keen_guard: 'Зоркая стража',
    merchants_vigor: 'Сила торговца', battle_scholar: 'Боевой учёный', swift_companion: 'Быстрый спутник',
  };
  /* Официальные RU-типы (скриншот кодекса) */
  const TYPE_RU = { fury: 'Ярость', vitality: 'Живучесть', precision: 'Точность', fortitude: 'Стойкость', wisdom: 'Мудрость', fortune: 'Богатство', bond: 'Связь' };
  const TYPE_HEX = { fury: '#c0392b', vitality: '#2f9e44', precision: '#1c7ed6', fortitude: '#d6336c', wisdom: '#9c36b5', fortune: '#e8930c', bond: '#0c8599' };

  const COLORS = { red: '#a9323a', green: '#3b763d', blue: '#21679f', pink: '#9c3d63', purple: '#6b3390', yellow: '#b07814', orange: '#b07814', cyan: '#16808a', teal: '#16808a', grey: '#5a5a66', gray: '#5a5a66' };
  const GRAD = { red: ['#c94b52', '#6e1f26'], green: ['#4d9a52', '#1e4522'], blue: ['#3587c9', '#123c63'], pink: ['#c25a86', '#5e1f3c'], purple: ['#8d4cb8', '#3a1757'], yellow: ['#d69a1f', '#6b4a08'], orange: ['#d69a1f', '#6b4a08'], cyan: ['#2aa5b3', '#0b454c'], teal: ['#2aa5b3', '#0b454c'], grey: ['#8a8a99', '#3c3c48'], gray: ['#8a8a99', '#3c3c48'] };
  const STATS = { attack_damage: 'Урон', attack_damage_percent: 'Урон %', max_health: 'Здоровье', max_health_percent: 'Здоровье %', defense: 'Защита', critical_damage: 'Крит. урон', critical_strike_chance: 'Шанс крита', pet_damage: 'Урон питомца', pet_damage_percent: 'Урон питомца %', gold_gain: 'Бонус золота', exp_gain: 'Бонус опыта', item_drop_chance: 'Шанс предмета', material_drop_chance: 'Шанс материалов', rune_drop_chance: 'Шанс выпадения рун', strength: 'Сила', dexterity: 'Ловкость', intelligence: 'Интеллект', double_hit_chance: 'Шанс двойного удара', double_damage_chance: 'Шанс двойного урона', life_on_hit: 'Здоровье за удар', life_on_kill: 'Здоровье за убийство' };
  const stat = (s) => (IA.lang === 'ru' && STATS[s]) || cap(String(s || '').replace(/_/g, ' '));
  const add = (root, ...kids) => root.append(...kids.flat().filter(Boolean));
  const color = (c) => COLORS[c] || c || '#473d58';
  const grad = (c) => GRAD[c] || [color(c), '#17171f'];

  /* ------------------------------ состояние ------------------------------ */
  let D = null, TYPES = null, CFG = null;
  let sort = 'new', dir = -1;
  let filt = { type: new Set(), color: new Set(), secondary: new Set() };
  let bulk = false, picked = new Set();
  let selectMode = false, gridSel = new Set();
  let maskTiles = false;        // глаз: скрыть содержимое плиток
  let maxLv = 100;              // слайдер «Макс» → levels_per_rune
  let wordsOpen = true;         // раскрытие раздела «Рунные слова»
  let page = null;

  const rid = (r) => String(r.id ?? r.rune_id ?? '');
  const reload = () => render(true);

  async function api(path, body, maxAge) {
    try {
      if (path.startsWith('/api/')) return await L.get(path, maxAge == null ? 20000 : maxAge);
      return await L.post(path, body || {});
    } catch (e) { toast(e.message, 4500); throw e; }
  }
  const act = async (fn) => {
    try { await fn(); reload(); } catch (e) { reload(); }
  };
  const wordName = (w) => {
    if (w.key && WORD_RU[w.key]) return WORD_RU[w.key];
    const hit = Object.entries(WORD_RU).find(([k]) => (CFG && CFG.rune_words && (CFG.rune_words.words || []).find((x) => x.key === k) || {}).name === w.name);
    if (hit) return hit[1];
    const byName = (CFG && CFG.rune_words ? (CFG.rune_words.words || []).find((x) => x.name === w.name) : null);
    return byName ? (WORD_RU[byName.key] || w.name) : w.name;
  };
  const wordKeyOf = (w) => w.key || ((CFG && CFG.rune_words ? (CFG.rune_words.words || []).find((x) => x.name === w.name) : null) || {}).key;
  const cfgWord = (key) => (CFG && CFG.rune_words ? (CFG.rune_words.words || []).find((x) => x.key === key) : null);
  const typeName = (slug) => {
    const t = (TYPES && TYPES.types || []).find((x) => (x.slug || x.id || x.key) === slug);
    if (t && t.name && /[А-Яа-я]/.test(t.name)) return t.name;
    return TYPE_RU[slug] || (t && t.name) || cap(slug);
  };

  /* ------------------------------ мозаика слова ------------------------------ */
  function mosaic(types, cls) {
    const box = el('span', { class: 'wm' + (cls ? ' ' + cls : '') });
    (types || []).slice(0, 4).forEach((t) => box.append(el('i', { style: 'background:' + (TYPE_HEX[t] || '#666') })));
    return box;
  }

  /* ------------------------------ плитка руны ------------------------------ */
  /* иконка вторичной характеристики в углу плитки (как в игре) */
  const SEC_ICON = {
    attack_damage: 'attack', attack_damage_percent: 'attack',
    max_health: 'max-life', max_health_percent: 'max-life',
    defense: 'defense', critical_damage: 'crit-damage', critical_strike_chance: 'crit-chance',
    gold_gain: 'gold', exp_gain: 'experience',
    item_drop_chance: 'item-drops', material_drop_chance: 'material-drops', rune_drop_chance: 'rune-drops',
    strength: 'strength', dexterity: 'dexterity', intelligence: 'intelligence',
    double_damage_chance: 'double-damage', double_hit_chance: 'extra-hit',
    life_on_hit: 'life-on-hit', life_on_kill: 'life-on-kill',
    pet_damage: 'pet', pet_damage_percent: 'pet',
  };

  function runeTile(r, opts) {
    const o = opts || {};
    const [g1, g2] = grad(r.type && r.type.color);
    const sel = gridSel.has(rid(r)) && o.placed;
    const secIco = SEC_ICON[r.bonus && r.bonus.secondary_stat];
    const t = el('button', {
      class: 'rt' + (o.placed ? ' placed' : '') + (sel ? ' sel' : '') + (picked.has(rid(r)) && bulk && !o.placed ? ' on' : ''),
      style: '--g1:' + g1 + ';--g2:' + g2 + (o.span ? ';grid-column:' + (r.grid_x + 1) + '/span ' + r.shape.width + ';grid-row:' + (r.grid_y + 1) + '/span ' + r.shape.height : ''),
      'data-rid': rid(r), 'data-bag': o.placed ? null : '1',
    },
      el('span', { class: 'rt-in' },
        r.awaken && r.awaken.rank ? el('i', { class: 'rt-star', text: '★' + r.awaken.rank }) : null,
        el('b', { class: 'rt-letter', text: (r.type && r.type.name || '?').charAt(0) }),
        el('span', { class: 'rt-lvl', text: String(r.level ?? '') }),
        r.locked ? el('i', { class: 'rt-lock', 'aria-hidden': 'true' }) : null),
      secIco ? el('i', { class: 'rt-ico', style: 'background-image:url(assets/game/images/icons/stats/' + secIco + '.webp)', 'aria-hidden': 'true' }) : null);
    if (bulk && !o.placed) {
      t.onclick = () => { picked.has(rid(r)) ? picked.delete(rid(r)) : picked.add(rid(r)); render(); };
    } else if (o.placed && selectMode) {
      t.onclick = () => { gridSel.has(rid(r)) ? gridSel.delete(rid(r)) : gridSel.add(rid(r)); render(); };
    } else {
      t.onclick = null;
      attachDrag(t, r, o);
    }
    return t;
  }

  /* ------------------------------ детали руны ------------------------------ */
  function runeInfo(r, onGrid) {
    const b = r.bonus || {};
    const rows = [
      line(tx('Тип', 'Type'), (r.type && r.type.name || '') + ' · ' + (r.shape && r.shape.name || '') + ' (' + r.shape.width + '×' + r.shape.height + ')'),
      line(tx('Уровень', 'Level'), String(r.level)),
      line(stat(r.type && r.type.primary_stat), '+' + num(b.primary_value)),
      b.secondary_stat ? line(stat(b.secondary_stat), '+' + num(b.secondary_value)) : null,
      line(tx('Пробуждение', 'Awakening'), r.awaken && r.awaken.rank ? tx('ранг ', 'rank ') + r.awaken.rank : '0'),
      r.upgrade_cost != null ? line(tx('Стоимость улучшения', 'Upgrade cost'), num(r.upgrade_cost)) : null,
      r.locked ? el('p', { class: 'rt-tag', text: tx('Закреплена', 'Pinned') }) : null,
    ];
    const acts = el('div', { class: 'rt-acts' },
      r.upgrade_cost != null ? el('button', { class: 'btn small', onclick: () => act(() => api('runes/bulk-upgrade', { rune_ids: [rid(r)], levels_per_rune: 1 })) }, tx('Улучшить', 'Upgrade')) : null,
      el('button', { class: 'btn small', onclick: () => act(() => api('runes/' + rid(r) + '/toggle-lock')) }, r.locked ? tx('Открепить', 'Unpin') : tx('Закрепить', 'Pin')),
      onGrid
        ? el('button', { class: 'btn small', onclick: () => act(() => api('runes/' + rid(r) + '/unplace')) }, tx('Снять с сетки', 'Unplace'))
        : el('button', { class: 'btn small', onclick: () => act(() => api('runes/' + rid(r) + '/reroll-secondary')) }, tx('Реролл вторички', 'Reroll secondary')),
      el('button', { class: 'btn small red', onclick: () => salvage([rid(r)]) }, tx('Разобрать', 'Salvage')),
    );
    modal(tx('Руна', 'Rune'), el('div', { class: 'rt-hero' },
      el('span', { class: 'rt big', style: '--g1:' + grad(r.type && r.type.color)[0] + ';--g2:' + grad(r.type && r.type.color)[1] + ';' },
        el('span', { class: 'rt-in' }, el('b', { class: 'rt-letter', text: (r.type && r.type.name || '?').charAt(0) }), el('span', { class: 'rt-lvl', text: String(r.level) })))),
      ...rows.filter(Boolean), acts);
  }

  /* ------------------------------ разбор ------------------------------ */
  function salvage(ids) {
    if (!ids.length) return;
    const go = el('button', { class: 'btn primary', onclick: async () => {
      go.disabled = true;
      try {
        const res = await api('runes/bulk-salvage', { rune_ids: ids });
        if (res && res.equipped_in_slots && res.equipped_in_slots.length) {
          modal(tx('Руны стоят в пресетах', 'Runes in presets'),
            el('p', { text: tx('Некоторые выбранные руны стоят здесь: ', 'Some selected runes are placed here: ') + res.equipped_in_slots.join(', ') }),
            el('button', { class: 'btn primary', onclick: () => act(() => api('runes/bulk-salvage', { rune_ids: ids, force: true })) }, tx('Всё равно разобрать', 'Salvage anyway')));
          return;
        }
        toast(tx('Руны разобраны', 'Runes salvaged'));
        picked.clear(); bulk = false;
        reload();
      } catch (e) { reload(); }
    } }, tx('Подтвердить', 'Confirm'));
    modal(tx('Разобрать руну?', ids.length > 1 ? 'Salvage runes?' : 'Salvage rune?'),
      el('p', { text: ids.length > 1 ? tx('Выбрано рун: ', 'Selected runes: ') + ids.length : tx('Разобрать эту руну?', 'Salvage this rune?') }),
      go);
  }

  /* ------------------------------ перетаскивание ------------------------------ */
  function attachDrag(tile, r, o) {
    tile.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      const startX = e.clientX, startY = e.clientY;
      let ghost = null, cell = null;
      const underAt = (ev) => (document.elementFromPoint ? document.elementFromPoint(ev.clientX, ev.clientY) : null);
      const move = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 9) return;
        if (!ghost) {
          ghost = tile.cloneNode(true);
          ghost.classList.add('ghost');
          document.body.append(ghost);
          tile.classList.add('dragging');
        }
        ghost.style.left = ev.clientX + 'px';
        ghost.style.top = ev.clientY + 'px';
        const under = underAt(ev);
        const c = under && under.closest ? under.closest('[data-cx]') : null;
        if (cell && cell !== c) cell.classList.remove('drop-hot');
        cell = c;
        if (cell) cell.classList.add('drop-hot');
      };
      const up = async (ev) => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
        if (ghost) {
          ghost.remove();
          tile.classList.remove('dragging');
          if (cell) cell.classList.remove('drop-hot');
          const under = underAt(ev);
          const c = under && under.closest ? under.closest('[data-cx]') : null;
          const bagZone = under && under.closest ? under.closest('[data-bagzone]') : null;
          try {
            if (c) await act(() => api('runes/' + rid(r) + '/place', { x: +c.dataset.cx, y: +c.dataset.cy, swap: true, grid_slot: D.active_grid_slot }));
            else if (bagZone && o.placed) await act(() => api('runes/' + rid(r) + '/unplace'));
          } catch (err) { /* toast в api */ }
        } else {
          runeInfo(r, o.placed);
        }
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
      e.preventDefault();
    });
  }

  /* ------------------------------ пресеты ------------------------------ */
  function presetsRow() {
    const unlocked = D.unlocked_rune_preset_slots || 3;
    const maxSlots = (CFG && CFG.rune_presets && CFG.rune_presets.max_slots) || 4;
    const chips = [];
    for (let i = 1; i <= unlocked; i++) {
      const on = String(D.active_grid_slot) === String(i);
      const chip = el('button', { class: 'prp' + (on ? ' on' : ''), onclick: () => { if (!on && !longFired) act(() => api('runes/grid/' + i)); } },
        el('b', { text: String(i) }));
      /* долгое нажатие — меню пресета (как ✎ в игре): копировать / снять руны */
      let timer = null, longFired = false;
      chip.addEventListener('pointerdown', () => { longFired = false; timer = setTimeout(() => { longFired = true; presetMenu(i); }, 450); });
      const cancel = () => { clearTimeout(timer); setTimeout(() => { longFired = false; }, 0); };
      chip.addEventListener('pointerup', cancel);
      chip.addEventListener('pointerleave', cancel);
      chip.addEventListener('pointercancel', cancel);
      chips.push(chip);
    }
    if (unlocked < maxSlots) {
      chips.push(el('button', { class: 'prp add', onclick: () => confirmAct(tx('Открыть пресет ' + (unlocked + 1), 'Unlock preset ' + (unlocked + 1)),
        tx('Стоимость: 500 Arcstone.', 'Cost: 500 Arcstone.'), 'runes/grid/unlock', {}, reload) }, '+'));
    }
    return el('div', { class: 'pr-row' },
      el('span', { class: 'pr-label', text: tx('Пресеты:', 'Presets:') }),
      el('span', { class: 'pr-chips' }, chips),
      el('span', { class: 'spacer' }),
      el('span', { class: 'pr-pill dust' }, gicon('images/icons/rune-dust.webp', 'gicon'), num(D.rune_dust)),
      el('span', { class: 'pr-pill core' }, gicon('images/icons/runic-core.webp', 'gicon'), num(D.runic_cores)));
  }

  function presetMenu(slot) {
    modal(tx('Пресет ', 'Preset ') + slot,
      el('button', { class: 'btn', onclick: () => { closeSheet(); copyPreset(); } }, tx('Копировать раскладку', 'Copy layout')),
      el('button', { class: 'btn', onclick: () => { closeSheet(); confirmBulk(tx('Снять все руны?', 'Unplace all runes?'), 'runes/grid/empty', { grid_slot: D.active_grid_slot }); } }, tx('Снять все руны', 'Unplace all runes')),
      el('button', { class: 'btn', onclick: () => { closeSheet(); if (String(D.active_grid_slot) !== String(slot)) act(() => api('runes/grid/' + slot)); } }, tx('Открыть пресет', 'Open preset')));
  }

  /* ------------------------------ сетка рун ------------------------------ */
  function gridView() {
    const g = D.grid || { width: 1, height: 1, runes: [] };
    const grid = el('div', { class: 'rg', style: 'grid-template-columns:repeat(' + g.width + ',1fr);grid-template-rows:repeat(' + g.height + ',1fr);aspect-ratio:' + g.width + '/' + g.height });
    for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) grid.append(el('i', { class: 'rg-cell', 'data-cx': x, 'data-cy': y }));
    (g.runes || []).forEach((r) => grid.append(runeTile(r, { placed: true, span: true })));

    const has = (g.runes || []).length > 0;
    const selIds = [...gridSel];
    const useSel = selectMode && selIds.length;
    const body = { grid_slot: D.active_grid_slot };
    if (useSel) { delete body.grid_slot; body.rune_ids = selIds; }
    const off = (fn) => (has ? fn : null);
    /* «Улучшить все» серое, когда пыли не хватает (как в игре) */
    const scopeRunes = useSel ? (g.runes || []).filter((r) => gridSel.has(rid(r))) : (g.runes || []);
    const upCost = scopeRunes.reduce((s, r) => s + (r.upgrade_cost || 0), 0);
    const poor = has && upCost > (D.rune_dust || 0);
    const acts = el('div', { class: 'rgc-acts' + (has ? '' : ' off') },
      el('button', { class: 'gact drain', onclick: off(() => confirmBulk(tx('Извлечь пыль из всех рун?', 'Drain dust from all runes?'), 'runes/bulk-drain', { ...body })) },
        gicon('images/icons/stats/rune-drops.webp', 'gicon'), tx('Извлечь пыль', 'Drain dust')),
      el('button', { class: 'gact up' + (poor ? ' poor' : ''), onclick: (has && !poor) ? () => confirmBulk(tx('Улучшить все руны?', 'Upgrade all runes?'), 'runes/bulk-upgrade', { ...body, levels_per_rune: maxLv }) : null },
        el('i', { class: 'arr', 'aria-hidden': 'true' }, '↑'), tx('Улучшить все', 'Upgrade all')),
      el('button', { class: 'gact aw', onclick: off(() => confirmBulk(tx('Пробудить все руны?', 'Awaken all runes?'), 'runes/bulk-awaken', { ...body })) },
        gicon('images/icons/runic-core.webp', 'gicon'), tx('Пробудить все', 'Awaken all')),
      slider());

    const head = el('div', { class: 'rgc-head' },
      el('h4', { text: tx('Сетка рун', 'Rune grid') }),
      el('button', { class: 'help', onclick: helpModal, 'aria-label': '?' }, '?'),
      el('span', { class: 'spacer' }),
      has ? el('button', { class: 'pick' + (selectMode ? ' on' : ''), onclick: () => { selectMode = !selectMode; gridSel.clear(); render(); } }, tx('Выбрать', 'Select')) : null,
      has ? el('button', { class: 'eye' + (maskTiles ? ' on' : ''), onclick: () => { maskTiles = !maskTiles; render(); }, 'aria-label': tx('Скрыть руны', 'Hide runes') }) : null,
      el('span', { class: 'rgc-size', text: g.width + '×' + g.height }));

    /* подсказка — только при пустой сетке или в режиме выбора (как в игре) */
    const hint = (selectMode || !has)
      ? el('p', { class: 'rg-hint', text: selectMode
        ? tx('Нажимай на руны в сетке, чтобы выбрать их', 'Tap runes in the grid to select them')
        : tx('Нажми, чтобы узнать больше. Удерживай и перетащи, чтобы поставить или передвинуть.', 'Tap for details, hold & drag to place or move') })
      : null;

    return el('div', { class: 'card rgc' + (has ? ' has' : '') }, head,
      el('div', { class: 'rg-wrap' + (maskTiles ? ' masked' : '') }, grid), acts, hint);
  }

  function slider() {
    const lbl = () => (maxLv >= 100 ? tx('Макс', 'Max') : '+' + maxLv);
    const wrap = el('div', { class: 'gact slider' + (maxLv >= 100 ? ' max' : '') },
      el('span', { class: 'sl-label', text: lbl() }),
      el('input', {
        type: 'range', min: '1', max: '100', value: String(maxLv),
        oninput: (e) => { maxLv = +e.target.value; wrap.classList.toggle('max', maxLv >= 100); wrap.querySelector('.sl-label').textContent = lbl(); },
      }));
    return wrap;
  }

  function confirmBulk(title, path, body) {
    confirmAct(title, tx('Действие выполнится на вашем аккаунте.', 'This runs on your real account.'), path, body, () => reload());
  }

  function copyPreset() {
    const unlocked = D.unlocked_rune_preset_slots || 3;
    modal(tx('Копировать раскладку', 'Copy layout'),
      el('p', { class: 'small muted', text: tx('Копировать раскладку пресета в другой пресет.', 'Copy a preset layout into another preset.') }),
      Array.from({ length: unlocked }, (_, i) => i + 1).map((s) => el('button', { class: 'btn small', style: 'margin:4px', onclick: () => { act(() => api('runes/grid/copy', { from_slot: D.active_grid_slot, to_slot: s })); toast(tx('Раскладка пресета скопирована', 'Preset layout copied')); } }, String(s))));
  }

  function helpModal() {
    modal(tx('Сетка рун', 'Rune grid'),
      el('p', { text: tx('Руны — это детали с характеристиками. Разложи их на сетке, как маленькую головоломку, и персонаж станет сильнее.', 'Runes are stat parts. Place them on the grid like a puzzle to grow stronger.') }),
      el('p', { text: tx('Тип руны задаёт её основную характеристику и цвет, а вторая выпадает случайно. Крупные формы дают больший бонус, но их сложнее разместить.', 'A rune type sets its primary stat and color; the secondary rolls randomly. Bigger shapes give bigger bonuses but are harder to place.') }),
      el('p', { text: tx('Действуют только руны на сетке, поворачивать их нельзя. Сетка растёт сама вместе с уровнем монстров.', 'Only grid runes count; they cannot be rotated. The grid grows with monster level.') }),
      el('p', { text: tx('Рунная пыль падает с каждого убитого монстра, ещё её даёт разбор рун. Трать её, чтобы повышать уровень рун на сетке.', 'Rune dust drops from every kill and from salvaging. Spend it to level up grid runes.') }),
      el('p', { text: tx('Пыль не тратится навсегда: извлеки её из руны, и вся она вернётся.', 'Dust is never lost forever: drain it from a rune and it all comes back.') }),
      el('p', { text: tx('«Улучшить все» распределяет пыль по всей сетке, начиная с самых дешёвых уровней.', '“Upgrade all” spreads dust across the grid starting from the cheapest levels.') }),
      el('p', { text: tx('Поставь руны нужных типов вплотную, сторона к стороне (по диагонали не считается), и они сложатся в рунное слово с бонусами. Слово растёт вместе со своей самой слабой руной.', 'Place matching rune types side by side (diagonals don’t count) to form a rune word with bonuses. The word grows with its weakest rune.') }));
  }

  /* ------------------------------ рунные слова ------------------------------ */
  function wordsView() {
    const words = D.active_rune_words || [];
    const head = el('div', { class: 'rwc-head' },
      words.length ? mosaic(wordTypesOf(words[0]), 'h') : mosaic(['fortune', 'wisdom', 'fury', 'vitality'], 'h'),
      el('h4', { text: words.length ? tx('Рунные слова (', 'Rune words (') + words.length + ')' : tx('Рунные слова', 'Rune words') }),
      el('span', { class: 'spacer' }),
      el('button', { class: 'book', onclick: codexModal, 'aria-label': tx('Кодекс рунных слов', 'Rune word codex') }),
      el('button', { class: 'chev' + (wordsOpen ? ' up' : ''), onclick: () => { wordsOpen = !wordsOpen; render(); }, 'aria-label': '▾' }));
    if (!wordsOpen) return el('div', { class: 'card rwc' }, head);
    const body = words.length
      ? [
        el('button', { class: 'pick-words', onclick: selectWordsModal }, el('i', { class: 'pw-ic', 'aria-hidden': 'true' }, '≡'), tx('Выбрать рунные слова', 'Select rune words')),
        words.map((w) => wordCard(w)),
      ]
      : [el('p', { class: 'rwc-desc', text: tx('Поставь руны подходящих типов так, чтобы они касались друг друга на сетке. Получится рунное слово: дополнительные бонусы сверх бонусов рун. Нажми на книгу, чтобы увидеть все сочетания.', 'Place runes of matching types touching each other on the grid to form a rune word: extra bonuses on top of rune bonuses. Tap the book to see all combinations.') })];
    return el('div', { class: 'card rwc' + (words.length ? ' has' : '') }, head, ...body);
  }

  function wordTypesOf(w) {
    if (!w) return [];
    const key = wordKeyOf(w);
    const cw = cfgWord(key);
    return cw ? cw.types : [];
  }

  function wordCard(w) {
    const key = wordKeyOf(w);
    const bonuses = (w.bonuses || []).map((b) => el('i', { class: 'wbp', text: '+' + num(b.value) + (b.is_percentage || b.is_percent ? '%' : '') + ' ' + stat(b.stat) }));
    return el('button', { class: 'wcard', onclick: () => wordDetail(w) },
      el('span', { class: 'wcard-top' },
        mosaic(wordTypesOf(w)),
        el('b', { class: 'wcard-name', text: wordName(w) }),
        el('span', { class: 'spacer' }),
        w.locked || w.is_locked ? el('i', { class: 'wlock', 'aria-hidden': 'true' }) : null,
        el('span', { class: 'wbadge', text: tx('Активно', 'Active') }),
        el('span', { class: 'wchev', 'aria-hidden': 'true' }, '›')),
      el('span', { class: 'wbon' }, bonuses));
  }

  function wordDetail(w) {
    const key = wordKeyOf(w);
    const cw = cfgWord(key);
    const open = (cluster) => modal(wordName(w),
      el('div', { class: 'wd-head' }, mosaic(wordTypesOf(w)), el('span', { class: 'wbon' }, (cw ? cw.types : []).map((t) => el('i', { class: 'tchip', style: '--tc:' + (TYPE_HEX[t] || '#666'), text: typeName(t) })))),
      ...(cw ? cw.bonuses : []).map((b) => line(stat(b.stat), '+' + num(b.value) + (b.is_percent ? '%' : ''))),
      cluster && cluster.multiplier && cluster.multiplier !== 1 ? line(tx('Множитель', 'Multiplier'), '×' + String(cluster.multiplier).replace('.', ',')) : null,
      el('p', { class: 'small muted', text: tx('Бонусы слова растут с уровнем и рангом пробуждения самой слабой его руны.', 'Word bonuses grow with the level and awakening rank of its weakest rune.') }));
    actLoadClusters()
      .then((cl) => open((cl || []).find((c) => c.key === key) || null))
      .catch(() => open(null));
  }

  /* выбор слов: POST words/select {word_key, rune_ids} / words/clear */
  let wordClusters = null;
  function selectWordsModal() {
    actLoadClusters().then(draw).catch(() => draw([]));
    function draw(clusters) {
      modal(tx('Выбрать рунные слова', 'Select rune words'),
        el('p', { class: 'small muted', text: tx('Выбери, какие рунные слова складываются на сетке. Каждая руна может входить только в одно слово.', 'Choose which rune words form on the grid. Each rune can belong to only one word.') }),
        clusters.length ? clusters.map((c) => {
          const cw = cfgWord(c.key);
          return el('button', { class: 'wcard' + (c.is_active ? '' : ' off'), onclick: () => toggleWord(c) },
            el('span', { class: 'wcard-top' },
              mosaic(cw ? cw.types : []),
              el('b', { class: 'wcard-name', text: WORD_RU[c.key] || c.name }),
              el('span', { class: 'spacer' }),
              c.is_active ? el('span', { class: 'wbadge', text: tx('Активно', 'Active') }) : el('span', { class: 'wgo', text: tx('Сложить', 'Form') })),
            el('span', { class: 'wbon' }, (cw ? cw.bonuses : []).map((b) => el('i', { class: 'wbp', text: '+' + num(b.value) + (b.is_percent ? '%' : '') + ' ' + stat(b.stat) }))));
        }) : el('p', { class: 'muted', text: tx('Нет доступных слов.', 'No words available.') }));
    }
    function toggleWord(c) {
      const p = c.is_active
        ? api('runes/words/clear', { rune_ids: c.rune_ids || [], grid_slot: D.active_grid_slot })
        : api('runes/words/select', { word_key: c.key, rune_ids: c.rune_ids || [], grid_slot: D.active_grid_slot });
      p.then(() => { reload(); selectWordsModal(); }).catch(() => {});
    }
  }
  function actLoadClusters() {
    return api('runes/words/all-options').then((res) => { wordClusters = (res && res.clusters) || []; return wordClusters; });
  }

  function codexModal() {
    actLoadClusters().then(draw).catch(() => draw([]));
    function draw(clusters) {
      const words = (CFG && CFG.rune_words ? CFG.rune_words.words : []) || [];
      const active = clusters.filter((c) => c.is_active).length;
      modal(tx('Кодекс рунных слов', 'Rune word codex'),
        el('span', { class: 'head-tag', text: tx('Собрано ', 'Collected ') + active + '/' + words.length }),
        el('p', { class: 'small muted', text: tx('Поставь по одной руне каждого указанного типа так, чтобы они касались друг друга на сетке, и сложится слово. Каждая руна входит только в одно слово, но одно и то же слово можно сложить несколько раз из разных рун: каждая копия даёт полный бонус. Первыми складываются слова, которые стоят выше в списке. Бонусы слова растут с уровнем и рангом пробуждения самой слабой его руны.', 'Place one rune of each listed type touching each other on the grid and the word forms. Each rune belongs to only one word, but the same word can be formed several times from different runes: each copy gives the full bonus. Words higher in the list form first. Word bonuses grow with the level and awakening rank of its weakest rune.') }),
        words.map((w) => {
          const c = clusters.find((x) => x.key === w.key);
          const on = !!(c && c.is_active);
          return el('button', { class: 'codex' + (on ? ' on' : ''), onclick: () => codexDetail(w, c) },
            el('span', { class: 'wcard-top' },
              on ? el('i', { class: 'ccheck', 'aria-hidden': 'true' }, '✓') : null,
              el('b', { class: 'wcard-name', text: WORD_RU[w.key] || w.name }),
              el('span', { class: 'spacer' }),
              on && c && c.multiplier && c.multiplier !== 1 ? el('span', { class: 'cmult', text: '×' + String(c.multiplier).replace('.', ',') }) : null),
            el('span', { class: 'tchips' }, w.types.map((t) => el('i', { class: 'tchip', style: '--tc:' + (TYPE_HEX[t] || '#666'), text: typeName(t) }))),
            el('span', { class: 'cx-bon' }, w.bonuses.map((b) => '+' + num(b.value) + (b.is_percent ? '%' : '') + ' ' + stat(b.stat)).join('  ')),
            on ? el('span', { class: 'cx-hint', text: tx('Нажми для подробностей', 'Tap for details') }) : null);
        }));
    }
    function codexDetail(w, c) {
      modal(WORD_RU[w.key] || w.name,
        el('div', { class: 'wd-head' }, mosaic(w.types), el('span', { class: 'tchips' }, w.types.map((t) => el('i', { class: 'tchip', style: '--tc:' + (TYPE_HEX[t] || '#666'), text: typeName(t) })))),
        ...w.bonuses.map((b) => line(stat(b.stat), '+' + num(b.value) + (b.is_percent ? '%' : ''))),
        c && c.multiplier ? line(tx('Множитель', 'Multiplier'), '×' + String(c.multiplier).replace('.', ',')) : null,
        line(tx('Мин. уровень руны', 'Min rune level'), String(c && c.min_level || 1)),
        c && c.min_awaken_rank ? line(tx('Мин. ранг пробуждения', 'Min awaken rank'), String(c.min_awaken_rank)) : null);
    }
  }

  /* ------------------------------ сумка рун ------------------------------ */
  function bagView() {
    const all = D.inventory_runes || [];
    const list = filterSort(all);
    const head = bulk
      ? el('div', { class: 'bg-head bulk' },
        el('h4', { text: tx('Выбери руны для разбора', 'Select runes to salvage') }),
        el('i', { class: 'bg-count', text: picked.size + '/' + list.length }),
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn small', onclick: () => { bulk = false; picked.clear(); render(); } }, tx('Отмена', 'Cancel')),
        el('button', { class: 'salv', disabled: picked.size ? null : true, onclick: () => salvage([...picked]) }, tx('Разобрать', 'Salvage')))
      : el('div', { class: 'bg-head' },
        el('h4', { text: tx('Сумка рун', 'Rune bag') }),
        el('i', { class: 'bg-count', text: (D.total_rune_count ?? all.length) + '/' + (D.max_runes ?? '—') }),
        el('button', { class: 'bg-plus', onclick: expandBag, 'aria-label': '+' }, '+'),
        el('span', { class: 'spacer' }),
        el('button', { class: 'salv', onclick: () => { bulk = true; picked.clear(); render(); } }, tx('Массовый разбор', 'Bulk Salvage')));

    const toolbar = el('div', { class: 'bg-tool' },
      el('label', { class: 'bg-sort' },
        el('select', { onchange: (e) => { sort = e.target.value; render(); } },
          el('option', { value: 'new', selected: sort === 'new' ? '' : null }, tx('Новые', 'Newest')),
          el('option', { value: 'level', selected: sort === 'level' ? '' : null }, tx('По уровню', 'By level')),
          el('option', { value: 'type', selected: sort === 'type' ? '' : null }, tx('По типу', 'By type')))),
      el('button', { class: 'dir', onclick: () => { dir = -dir; render(); }, 'aria-label': tx('Порядок', 'Order') }, dir < 0 ? '↓' : '↑'),
      el('span', { class: 'spacer' }),
      el('button', { class: 'st-chip' + (filterCount() ? ' on' : ''), onclick: filterSheet }, tx('Фильтр', 'Filter') + (filterCount() ? ' · ' + filterCount() : '')));

    const zone = el('div', { class: 'rune-bag' + (bulk ? ' bulk' : ''), 'data-bagzone': '1' },
      list.length ? list.map((r) => runeTile(r, {})) : null);

    const empty = !list.length
      ? el('p', { class: 'bg-empty', text: all.length ? tx('Нет рун по этому фильтру', 'No runes match this filter') : tx('Убивай монстров, чтобы находить руны!', 'Kill monsters to find runes!') })
      : null;

    const foot = el('div', { class: 'bg-foot' },
      el('button', { class: 'btn small', onclick: autoSalvage }, tx('Авторазбор', 'Auto-Salvage')),
      el('button', { class: 'btn small', onclick: reforge }, tx('Перековать', 'Reforge')));

    return card(head, toolbar,
      bulk ? el('p', { class: 'rg-hint', text: tx('Нажми на руны, чтобы выбрать их для разбора', 'Tap runes to select them for salvage') }) : null,
      zone, empty, foot);
  }

  const filterCount = () => filt.type.size + filt.color.size + filt.secondary.size;

  function filterSort(list) {
    let out = list.slice();
    if (filt.type.size) out = out.filter((r) => filt.type.has(r.type && r.type.name));
    if (filt.color.size) out = out.filter((r) => filt.color.has(r.type && r.type.color));
    if (filt.secondary.size) out = out.filter((r) => filt.secondary.has(r.bonus && r.bonus.secondary_stat));
    if (sort === 'level') out.sort((a, b) => (b.level || 0) - (a.level || 0));
    else if (sort === 'type') out.sort((a, b) => String(a.type && a.type.name).localeCompare(String(b.type && b.type.name)));
    if (dir > 0) out.reverse();
    return out;
  }

  function filterSheet() {
    const bag = D.inventory_runes || [];
    const types = [...new Set(bag.map((r) => r.type && r.type.name).filter(Boolean))];
    const colors = [...new Set(bag.map((r) => r.type && r.type.color).filter(Boolean))];
    const secs = [...new Set(bag.map((r) => r.bonus && r.bonus.secondary_stat).filter(Boolean))];
    const chip = (set, val, label, cls) => el('button', {
      class: (cls || 'st-chip') + (set.has(val) ? ' on' : ''),
      onclick: () => { set.has(val) ? set.delete(val) : set.add(val); render(); filterSheet(); },
    }, label);
    const wrap = (title, chips) => el('div', { class: 'bg-fgroup' }, el('h5', { text: title }), el('div', { class: 'bg-fchips' }, chips));
    modal(tx('Фильтр', 'Filter'),
      types.length ? wrap(tx('Вид', 'Species'), types.map((t) => chip(filt.type, t, t))) : null,
      colors.length ? wrap(tx('Стихия', 'Element'), colors.map((c) => chip(filt.color, c, cap(c), 'st-chip'))) : null,
      secs.length ? wrap(tx('Особый бонус', 'Special Bonus'), secs.map((s) => chip(filt.secondary, s, stat(s)))) : null,
      el('div', { class: 'rt-acts' },
        el('button', { class: 'btn small', onclick: () => { filt = { type: new Set(), color: new Set(), secondary: new Set() }; render(); closeSheet(); } }, tx('Сбросить', 'Reset')),
        el('button', { class: 'btn small primary', onclick: closeSheet }, tx('Готово', 'Done'))));
  }
  const closeSheet = () => document.querySelector('.gmodal .icon-btn')?.click();

  function autoSalvage() {
    const show = (cfg) => modal(tx('Авторазбор', 'Auto-Salvage'),
      el('p', { text: tx('Новые руны по твоим правилам разбираются сразу и не занимают место. Правила настраиваются в игре.', 'New runes matching your rules are salvaged instantly and never take space. Rules are set in the game.') }),
      cfg && cfg.types ? cfg.types.map((t) => el('div', { class: 'gline' },
        el('span', { class: 'gtag', style: 'background:' + color(t.color), text: t.name }),
        el('span', { class: 'muted', text: tx('настраивается в игре', 'set in game') }))) : null);
    api('/api/config/game', null, 3600000)
      .then((cfg) => show(cfg && cfg.rune_auto_salvage))
      .catch(() => show(null));
  }

  function reforge() {
    const bag = D.inventory_runes || [];
    modal(tx('Перековать', 'Reforge'),
      el('p', { text: tx('Обменяй 3 руны одной формы (любых типов), не стоящие на сетке, на 1 случайную руну этой формы.', 'Exchange 3 runes of the same shape (any types), not on the grid, for 1 random rune of that shape.') }),
      el('button', { class: 'btn', onclick: () => exchangeFlow('type') }, tx('Обмен на случайный тип', 'Exchange for Random Type')),
      el('p', { text: tx('Обменяй 3 руны одной формы и одного типа, не стоящие на сетке, на 1 такую же руну с новой вторичной характеристикой.', 'Exchange 3 runes of the same shape and type, not on the grid, for 1 with a new secondary stat.') }),
      el('button', { class: 'btn', onclick: () => exchangeFlow('secondary') }, tx('Обмен на случайный вторичку', 'Exchange for Random Secondary')),
      el('p', { class: 'small muted', text: tx('Новая руна будет 1-го уровня. Уровни отданных рун пропадут.', 'The new rune will be level 1. Donated rune levels are lost.') }));

    function exchangeFlow(kind) {
      const pool = bag.filter((r) => !r.locked);
      const groups = {};
      pool.forEach((r) => {
        const key = kind === 'type' ? (r.shape && r.shape.name) : ((r.shape && r.shape.name) + '|' + (r.type && r.type.name));
        (groups[key] = groups[key] || []).push(r);
      });
      const ready = Object.entries(groups).filter(([, v]) => v.length >= 3);
      if (!ready.length) {
        modal(tx('Обмен не удался', 'Exchange failed'),
          el('p', { text: tx('Подходящих рун для обмена нет. Нужны хотя бы 2 такие же руны, не закреплённые и не стоящие ни в одном пресете.', 'No suitable runes. You need at least 2 identical runes, unpinned and not in any preset.') }));
        return;
      }
      let chosenKey = ready[0][0];
      const draw = () => {
        modal(tx('Перековать', 'Reforge'),
          el('div', { class: 'bg-fchips' }, ready.map(([k]) => el('button', { class: 'st-chip' + (k === chosenKey ? ' on' : ''), onclick: () => { chosenKey = k; draw(); } }, k.split('|').join(' · ')))),
          el('p', { class: 'small muted', text: tx('Выбери руны: ', 'Select runes: ') + groups[chosenKey].slice(0, 3).map((r) => r.type.name + ' ' + r.shape.name).join(', ') }),
          el('button', { class: 'btn primary', onclick: () => act(() => api('runes/exchange-' + kind, { rune_ids: groups[chosenKey].slice(0, 3).map(rid) })) }, tx('Подтвердить обмен', 'Confirm exchange')));
      };
      draw();
    }
  }

  function expandBag() {
    const x = (CFG && CFG.inventory_expansion && CFG.inventory_expansion.runes) || {};
    modal(tx('Сумка рун', 'Rune bag'),
      line(tx('Рун сейчас', 'Runes now'), String(D.total_rune_count ?? (D.inventory_runes || []).length) + '/' + (D.max_runes ?? '—')),
      x.slots_per_level ? line('+' + x.slots_per_level + tx(' слотов', ' slots'), x.price_per_level + ' Arcstone') : null,
      x.bundle_price ? line(tx('Набор из двух', 'Bundle of two'), x.bundle_price + ' Arcstone') : null,
      el('p', { class: 'small muted', text: tx('Расширения сумки действуют для всех персонажей аккаунта.', 'Bag expansions apply to every character on the account.') }));
  }

  /* ------------------------------ бонусы рун ------------------------------ */
  function bonusesView() {
    const s = D.stats_summary || [];
    if (!s.length) return null;
    return card(el('h4', { text: tx('Бонусы рун', 'Rune bonuses') }),
      el('div', { class: 'rb' }, s.map((x) => el('button', {
        class: 'rb-pill', onclick: () => modal(tx('Бонусы рун', 'Rune bonuses'), line(x.formatted || '', stat(x.stat))),
      }, el('b', { text: x.formatted || '' }), el('i', { text: stat(x.stat) })))));
  }

  /* ------------------------------ рендер ------------------------------ */
  async function render(fresh) {
    if (!page) return;
    if (fresh || !D) {
      try {
        const [d, t, c] = await Promise.all([
          L.get('/api/runes', fresh ? 0 : 20000),
          TYPES ? TYPES : L.get('/api/runes/types', 3600000),
          CFG ? CFG : L.get('/api/config/game', 3600000),
        ]);
        D = d; TYPES = t; CFG = c;
      } catch (e) {
        page.replaceChildren(card(el('div', { class: 'note bad', text: e.message }),
          el('button', { class: 'btn', onclick: () => render(true) }, tx('Повторить', 'Retry'))));
        return;
      }
    }
    if (!D) return;
    const root = el('div', { class: 'runes-page' });
    add(root, presetsRow(), gridView(), wordsView(), bagView(), bonusesView());
    page.replaceChildren(root);
  }

  registerView('runes', async (root) => {
    if (!L.hasToken()) {
      root.append(card(el('p', { text: tx('Нужен аккаунт.', 'Account required.') })));
      return;
    }
    page = root;
    await render();
    // Живая синхронизация: свежие руны каждые 8 с, перерисовка — только при изменениях
    // и без открытого окна/модалки (иначе отложится до следующего тика).
    L.watch(root, 8000, async () => {
      if (!page || !page.isConnected || document.querySelector('.gmodal')) return;
      const nd = await L.get('/api/runes', 0).catch(() => null);
      if (!nd || L.key(nd) === L.key(D)) return;
      IA.keepScroll(() => { D = nd; render(false); });
    });
  });
})();
