/* Руны — дословная копия игрового экрана (эталон Screenshot_20261219-183517):
   активное рунное слово → сетка рун с пресетами → сумка рун (массовый разбор,
   сортировка, фильтр, авторазбор, перековка) → бонусы рун.
   Все подписи — официальные строки игры; действия — официальные эндпоинты. */
(function () {
  'use strict';
  const { el, registerView, toast } = IA;
  const L = IA.live;
  const { card, line, num, tx, cap, modal, confirmAct } = IA.ui;

  const COLORS = { red: '#a9323a', green: '#3b763d', blue: '#21679f', pink: '#9c3d63', purple: '#6b3390', yellow: '#b07814', orange: '#b07814', cyan: '#16808a', teal: '#16808a', grey: '#5a5a66', gray: '#5a5a66' };
  const GRAD = { red: ['#c94b52', '#6e1f26'], green: ['#4d9a52', '#1e4522'], blue: ['#3587c9', '#123c63'], pink: ['#c25a86', '#5e1f3c'], purple: ['#8d4cb8', '#3a1757'], yellow: ['#d69a1f', '#6b4a08'], orange: ['#d69a1f', '#6b4a08'], cyan: ['#2aa5b3', '#0b454c'], teal: ['#2aa5b3', '#0b454c'], grey: ['#8a8a99', '#3c3c48'], gray: ['#8a8a99', '#3c3c48'] };
  const STATS = { attack_damage: 'Урон', attack_damage_percent: 'Урон %', max_health: 'Здоровье', max_health_percent: 'Здоровье %', defense: 'Защита', critical_damage: 'Крит. урон', critical_strike_chance: 'Шанс крита', pet_damage: 'Урон питомца', pet_damage_percent: 'Урон питомца %', gold_gain: 'Бонус золота', exp_gain: 'Бонус опыта', item_drop_chance: 'Шанс предмета', material_drop_chance: 'Шанс материалов', rune_drop_chance: 'Шанс выпадения рун', strength: 'Сила', dexterity: 'Ловкость', intelligence: 'Интеллект', double_hit_chance: 'Шанс двойного удара', double_damage_chance: 'Шанс двойного урона', life_on_hit: 'Здоровье за удар', life_on_kill: 'Здоровье за убийство' };
  const stat = (s) => (IA.lang === 'ru' && STATS[s]) || cap(String(s || '').replace(/_/g, ' '));
  const add = (root, ...kids) => root.append(...kids.flat().filter(Boolean));
  const color = (c) => COLORS[c] || c || '#473d58';
  const grad = (c) => GRAD[c] || [color(c), '#17171f'];

  /* ------------------------------ состояние ------------------------------ */
  let D = null;            // ответ /api/runes
  let TYPES = null;        // ответ /api/runes/types
  let sort = 'new';        // new | level | type
  let filt = { type: new Set(), color: new Set(), secondary: new Set() };
  let bulk = false;        // режим массового разбора
  let picked = new Set();  // выбранные руны (id)
  let busy = false;
  let page = null;         // контейнер вида

  const rid = (r) => String(r.id ?? r.rune_id ?? '');
  const reload = () => render(true);

  async function api(path, body, maxAge) {
    busy = true;
    try {
      if (path.startsWith('/api/')) return await L.get(path, maxAge == null ? 20000 : maxAge);
      return await L.post(path, body || {});
    } finally { busy = false; }
  }
  const act = async (fn) => {
    try { await fn(); reload(); } catch (e) { toast(e.message, 4500); reload(); }
  };

  /* ------------------------------ плитка руны ------------------------------ */
  function runeTile(r, opts) {
    const o = opts || {};
    const [g1, g2] = grad(r.type && r.type.color);
    const t = el('button', {
      class: 'rt' + (o.placed ? ' placed' : '') + (o.small ? ' small' : '') + (picked.has(rid(r)) && bulk && !o.placed ? ' on' : ''),
      style: '--g1:' + g1 + ';--g2:' + g2 + (o.span ? ';grid-column:' + (r.grid_x + 1) + '/span ' + r.shape.width + ';grid-row:' + (r.grid_y + 1) + '/span ' + r.shape.height : ''),
      'data-rid': rid(r), 'data-bag': o.placed ? null : '1',
    },
      el('span', { class: 'rt-in' },
        el('b', { class: 'rt-letter', text: (r.type && r.type.name || '?').charAt(0) }),
        el('span', { class: 'rt-lvl', text: r.level > 1 ? 'Ур. ' + r.level : '' }),
        r.locked ? el('i', { class: 'rt-lock', 'aria-hidden': 'true' }) : null,
        r.awaken && r.awaken.rank ? el('i', { class: 'rt-aw', text: '◆' + r.awaken.rank }) : null));
    if (bulk && !o.placed) {
      t.onclick = () => { picked.has(rid(r)) ? picked.delete(rid(r)) : picked.add(rid(r)); render(); };
    } else {
      t.onclick = () => runeInfo(r, o.placed);
      attachDrag(t, r, o);
    }
    return t;
  }

  /* ------------------------------ детали руны ------------------------------ */
  function runeInfo(r, onGrid) {
    const primary = r.type && r.type.primary_stat;
    const b = r.bonus || {};
    const rows = [
      line(tx('Тип', 'Type'), (r.type && r.type.name || '') + ' · ' + (r.shape && r.shape.name || '') + ' (' + r.shape.width + '×' + r.shape.height + ')'),
      line(tx('Уровень', 'Level'), String(r.level)),
      line(stat(primary), '+' + num(b.primary_value)),
      b.secondary_stat ? line(stat(b.secondary_stat), '+' + num(b.secondary_value)) : null,
      line(tx('Пробуждение', 'Awakening'), r.awaken && r.awaken.rank ? tx('ранг ', 'rank ') + r.awaken.rank : '0'),
      r.upgrade_cost != null ? line(tx('Стоимость улучшения', 'Upgrade cost'), num(r.upgrade_cost) + ' ✦') : null,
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
        el('span', { class: 'rt-in' }, el('b', { class: 'rt-letter', text: (r.type && r.type.name || '?').charAt(0) }), el('span', { class: 'rt-lvl', text: 'Ур. ' + r.level })))),
      ...rows.filter(Boolean), acts);
  }

  /* ------------------------------ разбор ------------------------------ */
  function salvage(ids) {
    if (!ids.length) return;
    confirmActSalvage(ids);
  }
  function confirmActSalvage(ids) {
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
      } catch (e) { toast(e.message, 4500); reload(); }
    } }, tx('Подтвердить', 'Confirm'));
    modal(tx('Разобрать руну?', ids.length > 1 ? 'Salvage runes?' : 'Salvage rune?'),
      el('p', { text: ids.length > 1 ? tx('Выбрано рун: ', 'Selected runes: ') + ids.length : tx('Разобрать эту руну?', 'Salvage this rune?') }),
      go);
  }

  /* ------------------------------ перетаскивание ------------------------------ */
  let drag = null;
  function attachDrag(tile, r, o) {
    tile.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      const startX = e.clientX, startY = e.clientY;
      let ghost = null, cell = null;
      const move = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 9) return;
        if (!ghost) {
          tile.setPointerCapture?.(ev.pointerId);
          ghost = tile.cloneNode(true);
          ghost.classList.add('ghost');
          document.body.append(ghost);
          tile.classList.add('dragging');
        }
        ghost.style.left = ev.clientX + 'px';
        ghost.style.top = ev.clientY + 'px';
        const under = document.elementFromPoint ? document.elementFromPoint(ev.clientX, ev.clientY) : null;
        const c = under && under.closest ? under.closest('[data-cx]') : null;
        if (cell && cell !== c) cell.classList.remove('drop-hot');
        cell = c;
        if (cell) cell.classList.add('drop-hot');
      };
      const underAt = (ev) => (document.elementFromPoint ? document.elementFromPoint(ev.clientX, ev.clientY) : null);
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
            if (c && !o.placed) {
              await act(() => api('runes/' + rid(r) + '/place', { x: +c.dataset.cx, y: +c.dataset.cy, swap: true, grid_slot: D.active_grid_slot }));
            } else if (c && o.placed) {
              await act(() => api('runes/' + rid(r) + '/place', { x: +c.dataset.cx, y: +c.dataset.cy, swap: true, grid_slot: D.active_grid_slot }));
            } else if (bagZone && o.placed) {
              await act(() => api('runes/' + rid(r) + '/unplace'));
            }
          } catch (err) { toast(err.message, 4500); }
        } else {
          runeInfo(r, o.placed); // тап — детали (как в игре)
        }
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
      e.preventDefault();
    });
  }

  /* ------------------------------ секция: рунное слово ------------------------------ */
  function wordPanel() {
    const words = D.active_rune_words || [];
    if (!words.length) {
      return el('button', { class: 'rw-empty', onclick: wordsModal },
        el('span', { class: 'rw-empty-t', text: tx('Рунные слова', 'Rune words') }),
        el('span', { class: 'muted', text: tx('Поставь руны нужных типов вплотную — они сложатся в рунное слово с бонусами.', 'Place runes of matching types side by side to form a rune word with bonuses.') }));
    }
    const w = words[0];
    return el('button', { class: 'rw', onclick: wordsModal },
      el('span', { class: 'rw-ico', text: (w.name || '◇').charAt(0) }),
      el('span', { class: 'rw-main' },
        el('span', { class: 'rw-name', text: w.name }),
        el('span', { class: 'rw-bon' }, (w.bonuses || []).map((b) => el('i', { text: '+' + num(b.value) + (b.is_percentage || b.is_percent ? '%' : '') + ' ' + stat(b.stat) })))),
      el('span', { class: 'rw-chev', 'aria-hidden': 'true' }, '›'));
  }

  function wordsModal() {
    const wordRow = (w) => el('div', { class: 'rw-opt on' },
      el('b', { text: w.name }),
      el('div', { class: 'rw-bon' }, (w.bonuses || []).map((b) => el('i', { text: '+' + num(b.value) + (b.is_percentage || b.is_percent ? '%' : '') + ' ' + stat(b.stat) }))));
    modal(tx('Активные рунные слова', 'Active rune words'),
      (D.active_rune_words || []).length
        ? (D.active_rune_words || []).map(wordRow)
        : el('p', { class: 'muted', text: tx('Слова ещё не собраны.', 'No words formed yet.') }),
      el('p', { class: 'small muted', text: tx('Слово растёт вместе со своей самой слабой руной. Поставь руны нужных типов вплотную.', 'A word grows with its weakest rune.') }),
      el('button', { class: 'btn', onclick: allWords }, tx('Все слова', 'All words')));
    function allWords() {
      api('runes/words/all-options').then((res) => {
        const clusters = (res && res.clusters) || [];
        modal(tx('Рунные слова', 'Rune words'),
          clusters.length ? clusters.map((c) => el('div', { class: 'rw-opt' + (c.is_active ? ' on' : '') },
            el('b', { text: c.name }),
            el('div', { class: 'small muted', text: tx('Мин. ур. ', 'Min lv. ') + (c.min_level || 1) + (c.multiplier && c.multiplier !== 1 ? ' · ×' + c.multiplier : '') + (c.is_active ? ' · ' + tx('активно', 'active') : '') })))
            : el('p', { class: 'muted', text: tx('Нет доступных слов.', 'No words available.') }));
      }).catch((e) => toast(e.message, 4500));
    }
  }

  /* ------------------------------ секция: сетка рун ------------------------------ */
  function gridView() {
    const g = D.grid || { width: 1, height: 1, runes: [] };
    const slots = presetSlots();
    const grid = el('div', { class: 'rg', style: 'grid-template-columns:repeat(' + g.width + ',1fr);grid-template-rows:repeat(' + g.height + ',1fr)' });
    for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) grid.append(el('i', { class: 'rg-cell', 'data-cx': x, 'data-cy': y }));
    (g.runes || []).forEach((r) => grid.append(runeTile(r, { placed: true, span: true })));

    const actions = el('div', { class: 'rt-acts wrap' },
      el('button', { class: 'btn small', onclick: () => confirmBulk('Улучшить все руны?', 'Upgrade all runes?', 'runes/bulk-upgrade', { grid_slot: D.active_grid_slot }) }, tx('Улучшить все', 'Upgrade all')),
      el('button', { class: 'btn small', onclick: () => confirmBulk('Пробудить все руны?', 'Awaken all runes?', 'runes/bulk-awaken', { grid_slot: D.active_grid_slot }) }, tx('Пробудить все', 'Awaken all')),
      el('button', { class: 'btn small', onclick: () => confirmBulk('Извлечь пыль из всех рун?', 'Drain dust from all runes?', 'runes/bulk-drain', { grid_slot: D.active_grid_slot }) }, tx('Извлечь пыль', 'Drain dust')),
      el('button', { class: 'btn small', onclick: () => confirmBulk('Снять все руны?', 'Unplace all runes?', 'runes/grid/empty', { grid_slot: D.active_grid_slot }) }, tx('Снять все', 'Unplace all')),
      el('button', { class: 'btn small', onclick: copyPreset }, tx('Копировать', 'Copy')));

    return card(
      el('div', { class: 'rg-head' },
        el('h4', { text: tx('Сетка рун', 'Rune grid') + ' · ' + g.width + '×' + g.height }),
        el('span', { class: 'rg-meta' },
          el('i', { class: 'gtag', style: 'display:inline-flex;align-items:center;gap:5px' },
            IA.gicon('images/icons/rune-dust.webp', 'gicon'), tx('Пыль ', 'Dust ') + num(D.rune_dust)),
          el('i', { class: 'gtag', text: tx('Ядра ', 'Cores ') + num(D.runic_cores) }))),
      el('div', { class: 'rg-presets' }, slots.map((s) => presetChip(s))),
      grid,
      actions,
      el('p', { class: 'rg-hint', text: tx('Нажми, чтобы узнать больше. Удерживай и перетащи, чтобы поставить или передвинуть.', 'Tap for details, hold & drag to place or move') }));
  }

  function presetSlots() {
    const raw = D.grid_slots || [];
    const slots = raw.map((s) => (typeof s === 'number' ? s : (s.slot ?? s.id ?? s.number)));
    const unlocked = D.unlocked_rune_preset_slots || slots.length || 3;
    const max = Math.max(slots.length, unlocked, 3);
    const out = [];
    for (let i = 1; i <= max; i++) out.push({ slot: i, locked: i > unlocked });
    return out;
  }

  function presetChip(s) {
    const on = String(D.active_grid_slot) === String(s.slot);
    if (s.locked) {
      return el('button', { class: 'rgp locked', onclick: () => confirmAct(tx('Открыть пресет ' + s.slot, 'Unlock preset ' + s.slot),
        tx('Стоимость: 500 Arcstone.', 'Cost: 500 Arcstone.'), 'runes/grid/unlock', {}, reload) }, el('b', { text: s.slot }), el('i', { text: tx('Открыть', 'Unlock') }));
    }
    return el('button', { class: 'rgp' + (on ? ' on' : ''), onclick: () => { if (!on) act(() => api('runes/grid/' + s.slot)); } },
      el('b', { text: s.slot }), el('i', { text: on ? tx('В бою', 'In battle') : tx('Пресет', 'Preset') }));
  }

  function confirmBulk(titleRu, titleEn, path, body) {
    confirmAct(tx(titleRu, titleEn),
      tx('Действие выполнится на вашем аккаунте.', 'This runs on your real account.'),
      path, body, () => reload());
  }

  function copyPreset() {
    const slots = presetSlots().filter((s) => !s.locked);
    modal(tx('Копировать раскладку', 'Copy layout'),
      el('p', { class: 'small muted', text: tx('Копировать раскладку пресета в другой пресет.', 'Copy a preset layout into another preset.') }),
      slots.map((s) => el('button', { class: 'btn small', style: 'margin:4px', onclick: () => doCopy(s.slot) }, String(s.slot))));
    function doCopy(to) {
      act(() => api('runes/grid/copy', { from_slot: D.active_grid_slot, to_slot: to }));
      toast(tx('Раскладка пресета скопирована', 'Preset layout copied'));
    }
  }

  /* ------------------------------ секция: сумка рун ------------------------------ */
  function bagView() {
    const all = D.inventory_runes || [];
    const list = filterSort(all);
    const head = bulk
      ? el('div', { class: 'bg-head bulk' },
        el('h4', { text: tx('Выбери руны для разбора', 'Select runes to salvage') }),
        el('div', { class: 'bg-head-a' },
          el('i', { class: 'gtag', text: picked.size + '/' + list.length }),
          el('button', { class: 'btn small', onclick: () => { bulk = false; picked.clear(); render(); } }, tx('Отмена', 'Cancel')),
          el('button', { class: 'btn small red', onclick: () => salvage([...picked]) }, tx('Разобрать', 'Salvage ') + (picked.size || ''))))
      : el('div', { class: 'bg-head' },
        el('h4', { text: tx('Сумка рун', 'Rune bag') }),
        el('i', { class: 'gtag', text: (D.total_rune_count ?? all.length) + '/' + (D.max_runes ?? '—') }),
        el('span', { class: 'spacer' }),
        el('button', { class: 'bg-bulk', onclick: () => { bulk = true; picked.clear(); render(); } }, tx('Массовый разбор', 'Bulk Salvage')));

    const toolbar = el('div', { class: 'bg-tool' },
      el('label', { class: 'bg-sort' },
        el('select', { onchange: (e) => { sort = e.target.value; render(); } },
          el('option', { value: 'new', selected: sort === 'new' ? '' : null }, tx('Новые', 'Newest')),
          el('option', { value: 'level', selected: sort === 'level' ? '' : null }, tx('По уровню', 'By level')),
          el('option', { value: 'type', selected: sort === 'type' ? '' : null }, tx('По типу', 'By type')))),
      el('button', { class: 'st-chip' + (filterCount() ? ' on' : ''), onclick: filterSheet }, tx('Фильтр', 'Filter') + (filterCount() ? ' · ' + filterCount() : '')));

    const zone = el('div', { class: 'rune-bag' + (bulk ? ' bulk' : ''), 'data-bagzone': '1' },
      list.length ? list.map((r) => runeTile(r, {})) : null);

    const empty = !list.length
      ? el('p', { class: 'bg-empty', text: all.length ? tx('Нет рун по этому фильтру', 'No runes match this filter') : tx('Убивай монстров, чтобы находить руны!', 'Kill monsters to find runes!') })
      : null;

    const foot = el('div', { class: 'bg-foot' },
      el('button', { class: 'btn small', onclick: autoSalvage }, tx('Авторазбор', 'Auto-Salvage')),
      el('button', { class: 'btn small', style: 'display:inline-flex;align-items:center;gap:7px', onclick: reforge },
        IA.gicon('images/icons/rune-reforge.webp', 'gicon'), tx('Перековать', 'Reforge')));

    return card(head, toolbar, bulk ? el('p', { class: 'rg-hint', text: tx('Нажми на руны, чтобы выбрать их для разбора', 'Tap runes to select them for salvage') }) : null, zone, empty, bulk ? null : el('p', { class: 'rg-hint', text: tx('Нажми, чтобы узнать больше. Удерживай и перетащи, чтобы поставить или переместить.', 'Tap for details, hold & drag to place or move') }), foot);
  }

  const filterCount = () => filt.type.size + filt.color.size + filt.secondary.size;

  function filterSort(list) {
    let out = list.slice();
    if (filt.type.size) out = out.filter((r) => filt.type.has(r.type && r.type.name));
    if (filt.color.size) out = out.filter((r) => filt.color.has(r.type && r.type.color));
    if (filt.secondary.size) out = out.filter((r) => filt.secondary.has(r.bonus && r.bonus.secondary_stat));
    if (sort === 'level') out.sort((a, b) => (b.level || 0) - (a.level || 0));
    else if (sort === 'type') out.sort((a, b) => String(a.type && a.type.name).localeCompare(String(b.type && b.type.name)));
    return out; // new — как пришло (сервер отдаёт новыми сверху)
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
      colors.length ? wrap(tx('Стихия', 'Element'), colors.map((c) => chip(filt.color, c, cap(c), 'st-chip el-' + c))) : null,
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
        el('span', { class: 'muted', text: tx('настраивается в игре', 'set in game') }))) : null,
      el('p', { class: 'small muted', text: tx('Разбор пыли и улучшенных рун отключается в настройках.', 'Dust and upgraded-rune handling is configured in settings.') }));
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
        const opts = ready.map(([k]) => el('button', { class: 'st-chip' + (k === chosenKey ? ' on' : ''), onclick: () => { chosenKey = k; draw(); } }, k.split('|').join(' · ')));
        modal(tx('Перековать', 'Reforge'),
          el('div', { class: 'bg-fchips' }, opts),
          el('p', { class: 'small muted', text: tx('Выбери руны: ', 'Select runes: ') + groups[chosenKey].slice(0, 3).map((r) => r.type.name + ' ' + r.shape.name).join(', ') }),
          el('button', { class: 'btn primary', onclick: () => act(() => api('runes/exchange-' + kind, { rune_ids: groups[chosenKey].slice(0, 3).map(rid) })) }, tx('Подтвердить обмен', 'Confirm exchange')));
      };
      draw();
    }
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
        const [d, t] = await Promise.all([L.get('/api/runes', fresh ? 0 : 20000), TYPES ? TYPES : L.get('/api/runes/types', 3600000)]);
        D = d; TYPES = t;
      } catch (e) {
        page.replaceChildren(card(el('div', { class: 'note bad', text: e.message }),
          el('button', { class: 'btn', onclick: () => render(true) }, tx('Повторить', 'Retry'))));
        return;
      }
    }
    if (!D) return;
    const root = el('div', { class: 'runes-page' });
    add(root, wordPanel(), gridView(), bagView(), bonusesView());
    page.replaceChildren(root);
  }

  registerView('runes', async (root) => {
    if (!L.hasToken()) {
      root.append(card(el('p', { text: tx('Нужен аккаунт.', 'Account required.') })));
      return;
    }
    page = root;
    await render();
  });
})();
