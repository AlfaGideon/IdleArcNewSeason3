/* Хранилище как в игре: предметы, самоцветы, материалы.
   Приложение читает данные; разбор, перековку, обмен и покупки выполняет только игра. */
(function () {
  'use strict';
  const { el } = IA;
  const L = IA.live;
  const { needAccount, card, line, art, num, tx, cap, confirmAct, modal } = IA.ui;
  const add = (root, ...k) => root.append(...k.flat().filter(Boolean));
  const btn = (cls, onclick, ...k) => el('button', { class: cls, onclick }, ...k);
  const gameOnly = (title, ...kids) => modal(title, ...kids, el('p', { class: 'small muted', text: tx('Это действие выполните в самой игре. Приложение его не отправляет.', 'Do this in the game. The app does not send it.') }));

  const RARITY = { 1: ['Обычный', 'Common'], 2: ['Необычный', 'Uncommon'], 3: ['Редкий', 'Rare'], 4: ['Эпический', 'Epic'], 5: ['Легендарный', 'Legendary'], 6: ['Адский', 'Infernal'] };
  const rarity = (t) => (RARITY[t] ? tx(...RARITY[t]) : 'T' + t);
  const SLOTS = [['main_hand', 'Оружие'], ['off_hand', 'Вторая рука'], ['torch', 'Факел'], ['head', 'Шлем'], ['chest', 'Броня'], ['hands', 'Перчатки'], ['feet', 'Сапоги'], ['belt', 'Пояс'], ['amulet', 'Амулет'], ['ring', 'Кольцо']];
  let dropCfg = {}; // бонусы дропа из конфига игры
  const DROPS = { fierce: 'Свирепый', precise: 'Точный', brutal: 'Жестокий', relentless: 'Неумолимый', devastating: 'Сокрушительный', companions: 'Спутника', slayers: 'Истребителя', lucky: 'Удачливый', scavengers: 'Старателя', thorned: 'Отражающий' };
  const dropName = (k) => (IA.lang === 'ru' && DROPS[k]) || (dropCfg[k] && dropCfg[k].name) || cap(k);
  /* значок категории бонуса дропа — картинка игры по категории, без эмодзи */
  const DROP_ICON = {
    offensive: 'images/icons/stats/attack.webp', defensive: 'images/icons/stats/defense.webp',
    sustain: 'images/icons/stats/healing.webp', farming: 'images/icons/stats/item-drops.webp',
    new_mechanic: 'images/icons/achievements/star.webp',
  };
  const dropIc = (k) => IA.gicon(DROP_ICON[(dropCfg[k] || {}).category] || null, 'gicon');

  async function allItems(fresh) {
    const first = await L.get('/api/items-page/1', fresh ? 0 : 20000);
    const out = [...(first.data || [])];
    for (let p = 2; p <= (first.last_page || 1) && p <= 20; p++) out.push(...((await L.get('/api/items-page/' + p, fresh ? 0 : 20000)).data || []));
    return { items: out.filter((i) => !i.equipped), meta: first };
  }
  // что дадут за разбор — поле sale_cost каждого предмета
  function salvageTotal(list) {
    const sum = {};
    list.forEach((i) => {
      const s = i.sale_cost;
      if (typeof s === 'number') sum.gold = (sum.gold || 0) + s;
      else Object.entries(s || {}).forEach(([k, v]) => { if (typeof v === 'number') sum[k] = (sum[k] || 0) + v; });
    });
    const label = (k) => (/gold/i.test(k) ? tx('Золото', 'Gold') : /rub/i.test(k) ? tx('Рубины', 'Rubies') : /frag/i.test(k) ? tx('Осколки', 'Fragments') : cap(k.replace(/_/g, ' ')));
    return Object.entries(sum).filter(([, v]) => v).map(([k, v]) => label(k) + ' ' + num(v)).join('  ');
  }

  /* ---------------------------- карточка предмета ---------------------------- */
  function itemCard(it, reload) {
    const slots = it.affix_slots ?? (it.affixes || []).length;
    const extra = [it.implicit_bonus, it.secondary_implicit_bonus, ...(it.inherent_implicits || [])].filter((x) => x && x.display_name);
    const k = it.drop_bonus_type, degree = it.drop_bonus_tier;
    const range = k && dropCfg[k] && dropCfg[k].values[degree];
    modal(it.name,
      el('div', { class: 'it-head t' + it.tier },
        el('div', { class: 'tile t' + it.tier }, art(it.image, it.name),
          btn('it-lock' + (it.locked ? ' on' : ''), () => confirmAct(it.name, it.locked ? tx('Снять защиту предмета?', 'Unlock item?') : tx('Защитить предмет от продажи и разбора?', 'Lock item?'), '/api/toggle-item-lock/' + it.id, null, reload), it.locked ? '🔒' : '🔓')),
        el('div', {},
          el('div', { class: 'row' }, el('span', { class: 'gtag t' + it.tier, text: rarity(it.tier) }), k ? el('span', { class: 'gtag gold' }, dropIc(k), ' ' + dropName(k)) : null),
          el('div', { class: 'it-dots', text: '●'.repeat((it.affixes || []).length) + '○'.repeat(Math.max(0, slots - (it.affixes || []).length)) }),
          el('div', { class: 'small muted', text: '+' + (it.tier_level ?? 0) + ' · ' + tx('ур. ', 'lv. ') + it.level + (it.awaken_level ? ' · Awaken ' + it.awaken_level : '') + (it.gild_level ? ' · Gild ' + it.gild_level : '') }))),
      extra.map((x) => el('div', { class: 'it-box blue', text: x.display_name })),
      it.two_handed ? el('div', { class: 'it-box red', text: tx(tx('Двуручное · занимает слот второй руки', 'Two-handed'), 'Two-handed') }) : null,
      k ? el('div', { class: 'it-box gold' },
        el('div', { class: 'gline' }, el('b', { text: tx('Бонус дропа', 'Drop bonus') + (degree ? ' · ' + tx('степень ', 'degree ') + degree : '') }),
          btn('icon-btn', () => dropBook(it, reload), IA.gicon('images/icons/achievements/book.webp', 'gicon'))),
        el('div', {}, dropIc(k), ' ' + dropName(k) + (it.drop_bonus_value != null ? ': +' + num(it.drop_bonus_value) + '%' : '')),
        range ? el('div', { class: 'small muted', text: tx('Диапазон степени: ', 'Range: ') + range[0] + '–' + range[1] + '%' }) : null) : null,
      el('div', { class: 'it-box' },
        el('div', { class: 'gline' }, el('b', { text: tx('АФФИКСЫ', 'AFFIXES') }), el('span', { class: 'gtag', text: (it.affixes || []).length + '/' + slots })),
        (it.affixes || []).map((a) => el('div', { class: 'gline' }, el('span', { text: '• ' + a.readable_bonus_name + ' +' + num(a.value) + (a.bonus_type === 'percentage' ? '%' : '') }),
          a.roll_quality != null ? el('span', { class: 'it-roll' }, el('i', { style: 'width:' + Math.min(100, a.roll_quality * 100) + '%' })) : null)),
        Array.from({ length: Math.max(0, slots - (it.affixes || []).length) }, () => el('div', { class: 'muted', text: '○ ' + tx('Пусто · Заполнить', 'Empty') })),
        el('div', { class: 'small muted', text: tx('Аффиксы ', 'Affixes ') + (it.affixes || []).length + '/' + slots })),
      el('div', { class: 'it-actions' },
        ...(it.can_equip === false ? [] : (it.slot === 'ring' ? [1, 2] : [null]).map((n) => btn('it-act green', () => confirmAct(it.name, tx('Надеть этот предмет?', 'Equip?'), '/api/equip-item/' + it.id, n ? { sub_slot: String(n) } : null, reload), tx('Надеть', 'Equip') + (n ? ' ' + n : '')))),
        btn('it-act violet', () => IA.activate('forge'), tx('Создать', 'Craft')),
        btn('it-act teal', () => gameOnly(tx('Перековка', 'Reforge'), el('p', { text: tx('Нужно минимум 3 одинаковых неснаряжённых, незаблокированных предмета.', 'Needs 3 identical unlocked items.') })), tx('Перековка', 'Reforge')),
        btn('it-act red', () => gameOnly(tx('Разобрать', 'Salvage'), el('p', { text: it.locked ? tx('Предмет защищён от разбора.', 'Locked.') : salvageTotal([it]) || it.name })), tx('Разобрать', 'Salvage'))),
      el('div', { class: 'small muted center', text: salvageTotal([it]) }));
  }
  function dropBook(it, reload) {
    const d = it.drop_bonus_tier || 2;
    const groups = { offensive: tx('АТАКА', 'OFFENCE'), defensive: tx('ЗАЩИТА', 'DEFENCE'), sustain: tx('ВЫЖИВАНИЕ', 'SUSTAIN'), farming: tx('ДОБЫЧА', 'FARMING'), new_mechanic: tx('ОСОБЫЕ', 'SPECIAL') };
    modal(tx('Возможные бонусы дропа', 'Possible drop bonuses'), el('p', { class: 'small muted', text: tx('Диапазоны значений для степени ', 'Ranges for degree ') + d }),
      Object.entries(groups).map(([g, title]) => {
        const list = Object.entries(dropCfg).filter(([, v]) => v.category === g && v.values[d]);
        return list.length ? [el('h4', { text: title }), list.map(([k, v]) => el('div', { class: 'it-box' + (k === it.drop_bonus_type ? ' gold' : '') },
          el('div', {}, dropIc(k), ' +' + v.values[d][0] + '–' + v.values[d][1] + '% ' + cap(v.stat.replace(/_percent|_/g, ' ').trim()) ), el('div', { class: 'small muted', text: dropName(k) })))] : null;
      }).flat().filter(Boolean), btn('btn', () => itemCard(it, reload), tx('‹ Назад', '‹ Back')));
  }

  /* ---------------------------- предметы ---------------------------- */
  const emptyFilter = () => ({ sort: 'date', asc: false, slot: '', tier: 0, lock: '', drop: '' });
  let filter = emptyFilter(), page = 1;
  function apply(items) {
    const key = { date: (i) => i.id, tier: (i) => i.tier * 1000 + (i.tier_level || 0), level: (i) => i.level * 100 + (i.tier_level || 0), drop: (i) => (i.drop_bonus_tier || 0) * 1000 + (i.drop_bonus_value || 0) }[filter.sort];
    return items.filter((i) => (!filter.slot || i.slot === filter.slot) && (!filter.tier || i.tier === filter.tier)
      && (!filter.lock || !!i.locked === (filter.lock === 'yes')) && (!filter.drop || (filter.drop === 'any' ? !!i.drop_bonus_type : i.drop_bonus_type === filter.drop)))
      .sort((a, b) => (key(a) - key(b)) * (filter.asc ? 1 : -1));
  }
  function filterSheet(items, done) {
    const draft = { ...filter };
    const draw = () => {
      const chip = (label, on, set) => btn('st-chip' + (on ? ' on' : ''), () => { set(); draw(); }, label);
      const opt = (label, key, val) => chip(label, draft[key] === val, () => { draft[key] = val; });
      const count = (f) => items.filter(f).length;
      const drops = [...new Set(items.map((i) => i.drop_bonus_type).filter(Boolean))];
      const h = (t) => el('h4', { text: t });
      modal(tx('Фильтр и сортировка', 'Filter and sort'),
        h(tx('СОРТИРОВКА', 'SORT')), el('div', { class: 'st-chips' }, opt(tx('Дата', 'Date'), 'sort', 'date'), opt(tx('Редкость', 'Rarity'), 'sort', 'tier'), opt(tx('Уровень', 'Level'), 'sort', 'level'), opt(tx('Бонус дропа', 'Drop bonus'), 'sort', 'drop'), opt('↓', 'asc', false), opt('↑', 'asc', true)),
        h(tx('ТИП', 'TYPE')), el('div', { class: 'st-chips' }, opt(tx('Все', 'All') + ' (' + items.length + ')', 'slot', ''), SLOTS.map(([s, n]) => opt(tx(n, cap(s.replace('_', ' '))) + ' (' + count((i) => i.slot === s) + ')', 'slot', s))),
        h(tx('РЕДКОСТЬ', 'RARITY')), el('div', { class: 'st-chips' }, opt(tx('Все', 'All'), 'tier', 0), [1, 2, 3, 4, 5, 6].map((t) => opt(rarity(t) + ' (' + count((i) => i.tier === t) + ')', 'tier', t))),
        el('div', { class: 'st-chips' }, chip(tx('Только заблокированные', 'Locked only'), draft.lock === 'yes', () => { draft.lock = draft.lock === 'yes' ? '' : 'yes'; }), chip(tx('Только незаблокированные', 'Unlocked only'), draft.lock === 'no', () => { draft.lock = draft.lock === 'no' ? '' : 'no'; })),
        h(tx('БОНУС ДРОПА', 'DROP BONUS')), el('div', { class: 'st-chips' }, chip(tx('Любой', 'Any') + ' (' + count((i) => i.drop_bonus_type) + ')', draft.drop === 'any', () => { draft.drop = draft.drop === 'any' ? '' : 'any'; }), drops.map((k) => chip(dropName(k) + ' (' + count((i) => i.drop_bonus_type === k) + ')', draft.drop === k, () => { draft.drop = draft.drop === k ? '' : k; }))),
        el('div', { class: 'row' }, btn('btn', () => { Object.assign(draft, emptyFilter()); draw(); }, tx('Сбросить', 'Reset')), el('span', { class: 'spacer' }),
          btn('btn primary', () => { filter = { ...draft }; page = 1; document.querySelector('.gmodal').remove(); done(); }, tx('Применить', 'Apply'))));
    };
    draw();
  }

  IA.registerView('storage', async (root) => {
    if (!L.hasToken()) return needAccount(root);
    const body = el('div', {}, card(el('p', { class: 'muted', text: '⏳ ' + tx('Загружаю предметы…', 'Loading…') })));
    root.append(body);
    const picked = new Set();
    let items = [], meta = {}, cfg = {};
    const reload = () => load(true);
    const draw = () => {
      const list = apply(items), pages = Math.max(1, Math.ceil(list.length / 24));
      page = Math.min(page, pages);
      const cell = (it) => {
        let timer = null, held = false;
        const toggle = () => { if (it.locked) return IA.toast(tx('Предмет заблокирован', 'Item is locked')); picked.has(it.id) ? picked.delete(it.id) : picked.add(it.id); draw(); };
        const stop = () => clearTimeout(timer);
        const b = btn('tile t' + it.tier + (picked.has(it.id) ? ' picked' : ''), () => { if (held) { held = false; return; } picked.size ? toggle() : itemCard(it, reload); },
          art(it.image, it.name),
          it.locked ? el('span', { class: 'st-badge tl', text: '🔒' }) : null,
          it.drop_bonus_type ? el('span', { class: 'st-badge bl' }, dropIc(it.drop_bonus_type)) : null,
          it.tier_level ? el('span', { class: 'st-badge bc', text: it.tier_level }) : null,
          it.awaken_level ? el('span', { class: 'st-badge br', text: '✦' }) : null);
        b.title = it.name;
        b.addEventListener('pointerdown', () => { held = false; timer = setTimeout(() => { held = true; toggle(); }, 500); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach((e) => b.addEventListener(e, stop));
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        return b;
      };
      const cap96 = meta.max_stash_items || (meta.item_counts && meta.item_counts.max);
      const pager = el('div', { class: 'pager' },
        btn('btn small', () => { page--; draw(); }, '‹'),
        Array.from({ length: pages }, (_, i) => btn('btn small' + (i + 1 === page ? ' primary' : ''), () => { page = i + 1; draw(); }, String(i + 1))),
        btn('btn small', () => { page++; draw(); }, '›'));
      pager.firstChild.disabled = page <= 1; pager.lastChild.disabled = page >= pages;
      const chosen = items.filter((i) => picked.has(i.id));
      body.replaceChildren();
      add(body,
        el('div', { class: 'small muted center', text: tx('Удерживай, чтобы выбрать предметы для разбора', 'Hold to select items') }),
        list.length ? el('div', { class: 'st-grid' }, list.slice((page - 1) * 24, page * 24).map(cell)) : card(el('p', { class: 'muted', text: tx('Пусто', 'Empty') })),
        el('div', { class: 'st-foot' },
        el('div', { class: 'st-bar' },
          btn('st-chip on', autoSalvage, tx('Авторазбор', 'Auto-salvage')),
          btn('st-chip', () => filterSheet(items, draw), tx('Фильтр', 'Filter')),
          btn('st-chip', retype, IA.gicon('images/icons/stats/item-drops.webp', 'gicon')),
          el('span', { class: 'gtag', text: items.length + (cap96 ? '/' + cap96 : '') }),
          btn('st-chip', expand, '＋'), btn('st-chip', reload, '⟳')),
        pager,
        chosen.length ? el('div', { class: 'st-picked' },
          btn('btn small', () => { picked.clear(); draw(); }, '✕'),
          btn('it-act red', () => gameOnly(tx('Разбор выбранного', 'Salvage selected'), chosen.map((i) => line(i.name, salvageTotal([i]) || '—'))),
            tx('Разобрать ', 'Salvage ') + chosen.length + ' — ' + salvageTotal(chosen))) : null));
    };
    const autoSalvage = () => {
      const a = cfg.auto_salvage || {};
      gameOnly(tx('Авторазбор', 'Auto-salvage'),
        el('p', { text: tx('Подходящий дроп разбирается мгновенно, не занимая место. Для каждой редкости: «Оставлять всё», «Свои правила» или «Разбирать всё». Уже имеющиеся предметы не трогаются.', 'Matching drops are salvaged instantly.') }),
        (a.protected_item_names || []).length ? el('div', { class: 'it-box gold', text: tx('Защищены, пока не разрешите: ', 'Protected: ') + a.protected_item_names.join(', ') }) : null,
        [1, 2, 3, 4, 5, 6].map((t) => el('div', { class: 'gline' }, el('span', { class: 'gtag t' + t, text: rarity(t) }), el('span', { class: 'muted', text: tx('настраивается в игре', 'set in game') }))));
    };
    const retype = () => {
      const counts = {};
      items.forEach((i) => { if (i.drop_bonus_type) counts[i.drop_bonus_type] = (counts[i.drop_bonus_type] || 0) + 1; });
      gameOnly(tx('Массовая смена типа', 'Bulk retype'), el('p', { text: tx('Меняет тип бонуса добычи сразу на всех подходящих предметах, качество сохраняется, золото берётся за каждый.', 'Changes the drop bonus type on all matching items.') }),
        Object.entries(counts).map(([k, n]) => line(el('span', {}, dropIc(k), ' ' + dropName(k)), tx('предметов: ', 'items: ') + n)));
    };
    const expand = () => {
      const x = (cfg.inventory_expansion || {}).items || {};
      gameOnly(tx('Расширить хранилище предметов', 'Expand storage'), line(tx('Предметов сейчас', 'Items'), String(items.length)),
        line('+' + x.slots_per_level + tx(' слотов', ' slots'), x.price_per_level + ' Arcstone'),
        line(tx('Набор из двух', 'Bundle of two'), x.bundle_price + ' Arcstone'));
    };
    let lastKey = null;
    async function load(fresh) {
      try {
        const [all, c] = await Promise.all([allItems(fresh), L.get('/api/config/game', 3600000).catch(() => ({}))]);
        const k = L.key([all.items, all.meta]);
        if (!fresh && k === lastKey) return;
        const ok = IA.keepScroll(() => {
          items = all.items; meta = all.meta; cfg = c.config || c;
          dropCfg = (cfg.itemization || {}).drop_bonuses || {};
          picked.clear(); draw();
        });
        if (ok) lastKey = k;
      } catch (e) { if (lastKey == null) body.replaceChildren(card(el('div', { class: 'note bad', text: e.message }), btn('btn', () => load(true), tx('Повторить', 'Retry')))); }
    }
    await load(false);
    L.watch(body, 12000, () => load(false));
  });

  /* ---------------------------- самоцветы ---------------------------- */
  const GEMS = { garnet: ['Гранат', '#c0392b'], jade: ['Нефрит', '#27ae60'], lapis: ['Лазурит', '#2e86de'], amber: ['Янтарь', '#f39c12'] };
  const GEMR = { rough: 'Необработанный', cut: 'Огранённый', polished: 'Полированный', brilliant: 'Бриллиантовый', flawless: 'Совершенный' };
  const WHERE = { weapon: 'Оружие', torch: 'Факел', armor: 'Броня', jewelry: 'Украшения', offhand: 'Левая рука' };
  const STAT = { attack_damage_pct: '% Урон атаки', pet_damage_pct: '% Урон питомца', retaliation_pct: '% Возмездие', max_health_pct: '% Макс. здоровье', defense_pct: '% Защита', strength: ' Сила', dexterity: ' Ловкость', intelligence: ' Интеллект', gold_gain: '% Бонус золота', exp_gain: '% Бонус опыта', item_drop_chance: '% Выпадение предметов', material_drop_chance: '% Выпадение материалов', critical_strike_chance: '% Шанс крита', critical_damage: '% Крит. урон', double_hit_chance: '% Шанс двойного удара', double_damage_chance: '% Шанс двойного урона', life_on_hit: ' Здоровье за удар', life_on_kill: ' Здоровье за убийство', dodge_chance: '% Уклонение', max_health: ' Макс. здоровье' };
  const stat = (s, v) => '+' + num(v) + ((IA.lang === 'ru' && STAT[s]) || ' ' + cap(String(s).replace(/_/g, ' ')));
  const fam = (f) => (IA.lang === 'ru' && GEMS[f] && GEMS[f][0]) || cap(f);
  const gr = (r) => (IA.lang === 'ru' && GEMR[r]) || cap(r);
  const gemArt = (g) => art('images/items/gems/' + g.family + '-' + g.rarity_slug + '.webp', fam(g.family));
  let gemSort = 'new';
  const gemFilter = { family: '', rarity: '' };

  IA.registerView('gems', async (root) => {
    if (!L.hasToken()) return needAccount(root);
    const body = el('div', {});
    root.append(body);
    let d, cfg;
    const sheet = (g) => modal(gr(g.rarity_slug) + ' ' + fam(g.family),
      el('div', { class: 'row' }, gemArt(g), el('span', { class: 'gtag', text: tx('Качество ', 'Quality ') + g.quality + '%' }), el('span', { class: 'gtag', text: gr(g.rarity_slug) }), g.locked ? el('span', { class: 'gtag', text: '🔒' }) : null),
      el('h4', { text: tx('ОСНОВНОЙ ЭФФЕКТ ПО СЛОТУ', 'EFFECT BY SLOT') }),
      Object.entries(g.primaries_preview || {}).map(([k, list]) => line((IA.lang === 'ru' && WHERE[k]) || cap(k), (list || []).map((p) => stat(p.stat, p.value)).join(', '))),
      (g.secondaries || []).length ? [el('h4', { text: tx('ВТОРОСТЕПЕННЫЕ ХАРАКТЕРИСТИКИ', 'SECONDARY') }), g.secondaries.map((s) => el('div', { text: stat(s.stat, s.value) }))] : null,
      el('div', { class: 'it-actions' }, [[tx('Вставить', 'Socket'), 'teal'], [tx('Переогранить', 'Recut'), 'violet'], [tx('Заблокировать', 'Lock'), 'teal'], [tx('Разобрать', 'Salvage'), 'red']].map(([t, c]) => btn('it-act ' + c, () => gameOnly(t, el('p', { text: gr(g.rarity_slug) + ' ' + fam(g.family) })), t))));
    const codex = () => {
      const fams = (cfg.gems || {}).families || {};
      modal(tx('Кодекс самоцветов', 'Gem codex'),
        el('p', { class: 'small muted', text: tx('Базовые значения: необработанный, качество 100, гнездо ур. 0.', 'Base values: rough, quality 100, socket level 0.') }),
        Object.entries(fams).map(([f, v]) => el('div', { class: 'it-box' }, el('b', { style: 'color:' + v.color, text: fam(f) }),
          Object.entries(v.primary || {}).map(([k, list]) => line((IA.lang === 'ru' && WHERE[k]) || cap(k), list.map((p) => stat(p.stat, p.base)).join(', '))))),
        el('h4', { text: tx('РЕДКОСТИ', 'RARITIES') }),
        Object.values((cfg.gems || {}).rarities || {}).map((r) => line(gr(r.slug), '×' + r.value_mult + tx(' · предел гнезда ', ' · cap ') + (r.level_cap || '∞'))));
    };
    const sockets = () => modal(tx('Обзор гнёзд', 'Sockets'), Object.values(d.sockets || {}).map((s) => el('div', { class: 'it-box' },
      el('b', { text: cap(s.track.replace(/_/g, ' ')) }),
      (s.sockets || []).map((x, i) => line(tx('Гнездо ', 'Socket ') + (i + 1), x.gem ? gr(x.gem.rarity_slug) + ' ' + fam(x.gem.family) + ' ' + x.gem.quality + '%' : x.unlocked === false ? '🔒' : tx('пусто', 'empty'))))));
    const sortMenu = () => modal(tx('Сортировка', 'Sort'), [['new', tx('Новые', 'Newest')], ['rarity', tx('Редкость', 'Rarity')], ['quality', tx('Качество', 'Quality')]].map(([k, n]) =>
      btn('btn wide', () => { gemSort = k; document.querySelector('.gmodal').remove(); draw(); }, (gemSort === k ? '✓ ' : '') + n)));
    const draw = () => {
      const bag = d.bag || [];
      const order = Object.keys(GEMR);
      const key = { new: (g) => g.id || 0, rarity: (g) => order.indexOf(g.rarity_slug) * 1000 + g.quality, quality: (g) => g.quality }[gemSort];
      const list = bag.filter((g) => (!gemFilter.family || g.family === gemFilter.family) && (!gemFilter.rarity || g.rarity_slug === gemFilter.rarity)).sort((a, b) => key(b) - key(a));
      const chips = (field, values, label) => el('div', { class: 'st-chips' }, values.map((v) => btn('st-chip' + (gemFilter[field] === v ? ' on' : ''),
        () => { gemFilter[field] = gemFilter[field] === v ? '' : v; draw(); }, label(v) + ' ' + bag.filter((g) => g[field === 'rarity' ? 'rarity_slug' : 'family'] === v).length)));
      body.replaceChildren();
      add(body,
        el('div', { class: 'st-bar' }, el('span', { class: 'gtag', text: (d.bag_count ?? bag.length) + '/' + (d.bag_cap ?? '—') }), el('span', { class: 'gtag', text: tx('Пыль ', 'Dust ') + num(d.gem_dust) }), el('span', { class: 'spacer' }),
          btn('st-chip', codex, IA.gicon('images/icons/achievements/book.webp', 'gicon')), btn('st-chip', () => gameOnly(tx('Правила авторазбора', 'Auto-salvage rules'), el('p', { text: tx('Выпавшие самоцветы выбранных редкостей разбираются в самоцветную пыль: все или только с качеством ниже выбранного. Качество выше 100% сохраняется.', 'Chosen rarities are turned into dust.') }), Object.values((cfg.gems || {}).rarities || {}).map((r) => line(gr(r.slug), '+' + r.salvage_dust + tx(' пыли', ' dust')))), '☑'),
          btn('st-chip', () => gameOnly(tx('Массовое слияние', 'Bulk fuse'), el('p', { text: tx('Сливает каждые 3 самоцвета одной редкости и семейства. Заблокированные и вставленные не используются.', 'Fuses every 3 matching gems.') })), '⑂'),
          btn('st-chip', sockets, '◎'),
          btn('st-chip', () => modal(tx('Самоцветы', 'Gems'), el('p', { text: tx('Самоцветы вставляются в гнёзда ячеек экипировки. Гнёзда принадлежат ячейкам, а не предметам. Эффект зависит от типа ячейки. Уровень гнезда умножает самоцвет и сохраняется при замене.', 'Gems go into equipment sockets.') })), '?'),
          btn('st-chip', sortMenu, '⇅')),
        chips('family', Object.keys(GEMS), fam), chips('rarity', Object.keys(GEMR), gr),
        list.length ? el('div', { class: 'st-grid' }, list.map((g) => btn('tile', () => sheet(g), gemArt(g), el('span', { class: 'st-badge bl', text: g.quality + '%' }), g.locked ? el('span', { class: 'st-badge tl', text: '🔒' }) : null)))
          : card(el('p', { class: 'muted', text: tx('Пусто', 'Empty') })));
      [...body.querySelectorAll('.st-grid .tile')].forEach((t, i) => { t.style.borderColor = (GEMS[list[i].family] || [])[1] || ''; });
    };
    let gemKey = null;
    const reloadGems = async () => {
      const [g, c] = await Promise.all([L.get('/api/gems', 0), L.get('/api/config/game', 3600000).catch(() => ({}))]);
      const k = L.key(g);
      if (k === gemKey) return;
      if (IA.keepScroll(() => { d = g; cfg = c.config || c; draw(); })) gemKey = k;
    };
    try { await reloadGems(); }
    catch (e) { body.append(card(el('div', { class: 'note bad', text: e.message }))); }
    L.watch(body, 8000, () => reloadGems().catch(() => {}));
  });

  /* ---------------------------- материалы ---------------------------- */
  const MAT = { 'iron-fragment': 'Железный фрагмент', 'steel-fragment': 'Стальной фрагмент', 'mithril-fragment': 'Мифриловый фрагмент', 'adamantine-fragment': 'Адамантиновый фрагмент', 'celestial-fragment': 'Небесный фрагмент', 'infernal-fragment': 'Инфернальный фрагмент', 'uncommon-essence': 'Необычная эссенция', 'rare-essence': 'Редкая эссенция', 'epic-essence': 'Эпическая эссенция', 'legendary-essence': 'Легендарная эссенция', 'chaos-stone': 'Камень хаоса', 'shifting-stone': 'Камень перемен', 'anchor-stone': 'Камень якоря', 'prism-stone': 'Камень призмы' };
  IA.registerView('materials', async (root) => {
    if (!L.hasToken()) return needAccount(root);
    const box = el('div', {});
    root.append(box);
    let matKey = null;
    const reload = async () => {
      const [dash, c] = await Promise.all([L.dashboard(0), L.get('/api/config/game', 3600000)]);
      const cfg = c.config || c, have = dash.craftingMaterials || {};
      const info = new Map((cfg.materials || []).map((m) => [m.slug, m]));
      const name = (s) => (IA.lang === 'ru' && MAT[s]) || (info.get(s) || {}).name || cap(s.replace(/-/g, ' '));
      const monsters = Array.isArray(cfg.monsters) ? cfg.monsters : Object.values(cfg.monsters || {});
      const monster = (s) => monsters.find((m) => m.id === (info.get(s) || {}).monster_id);
      const biome = (s) => { const m = monster(s); return m && (cfg.biomes || []).find((b) => b.id === (m.biome_id ?? (m.biome && m.biome.id))); };
      const open = (s) => {
        const m = monster(s), b = biome(s);
        modal(name(s), el('div', { class: 'it-box green center', text: tx('В наличии: ', 'Owned: ') + Math.round(have[s]) }),
          (info.get(s) || {}).description ? el('p', { text: info.get(s).description }) : null,
          m ? line(tx('Выпадает с', 'Drops from'), m.name) : null, b ? line(tx('Локация', 'Biome'), b.name) : null);
      };
      const grid = (list) => el('div', { class: 'mat-grid' }, list.map((s) => {
        const m = info.get(s) || {};
        return btn('mat r' + (m.tier || 1), () => open(s), art(m.icon ? 'images/items/materials/' + m.icon : '', m.name || s), el('div', {}, el('span', { text: name(s) }), el('b', { text: '×' + num(have[s]) })));
      }));
      const owned = Object.keys(have).filter((s) => have[s] > 0).sort((a, b) => ((info.get(a) || {}).tier || 0) - ((info.get(b) || {}).tier || 0) || ((info.get(a) || {}).id || 0) - ((info.get(b) || {}).id || 0));
      const kind = (s) => (info.get(s) || {}).type || '';
      const swap = (t) => btn('st-chip wide', () => gameOnly(t, el('p', { text: tx('Обмен ресурсов по курсу игры.', 'Resource exchange.') })), '⇄ ' + t);
      const sect = (title, hint, list, extra) => (list.length ? [el('h3', { class: 'sect', text: title }), hint ? el('div', { class: 'small muted', text: hint }) : null, extra, grid(list)] : []);
      const monsterList = owned.filter((s) => kind(s) === 'monster_material');
      const byBiome = new Map();
      monsterList.forEach((s) => { const n = (biome(s) || {}).name || tx('Редкие материалы', 'Rare materials'); byBiome.set(n, [...(byBiome.get(n) || []), s]); });
      const k = L.key(have);
      if (k === matKey) return;
      const parts = [
        sect(tx('Фрагменты', 'Fragments'), tx('Для улучшения уровня (+0 до +30)', 'For level upgrades'), owned.filter((s) => kind(s) === 'fragment')),
        sect(tx('Эссенции тира', 'Tier essences'), tx('Для улучшения тира и новых аффиксов', 'For tier and affixes'), owned.filter((s) => kind(s) === 'essence')),
        sect(tx('Камни крафта', 'Crafting stones'), tx('Для операций с аффиксами', 'For affixes'), owned.filter((s) => kind(s) === 'stone' || /-stone$/.test(s)), swap(tx('Обменять камни', 'Exchange stones'))),
        [...byBiome].flatMap(([n, list]) => sect(n, '', list)),
        sect(tx('Прочие материалы', 'Other materials'), '', owned.filter((s) => !['fragment', 'essence', 'stone', 'monster_material'].includes(kind(s)) && !/-stone$/.test(s))),
        btn('btn small refresh', () => reload(), '⟳ ' + tx('Обновить', 'Refresh'))];
      if (IA.keepScroll(() => box.replaceChildren(...parts.flat().filter(Boolean)))) matKey = k;
    };
    try { await reload(); }
    catch (e) { box.append(card(el('div', { class: 'note bad', text: e.message }))); }
    L.watch(box, 8000, () => reload().catch(() => {}));
  });
})();
