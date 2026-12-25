/* Экраны «как в игре»: Бой, Снаряжение, Хранилище, Гильдия, Питомцы, Активности,
   окно характеристик. Только просмотр — действия выполняются в самой игре. */
(function () {
  'use strict';
  const { el, clear, t } = IA;
  const L = IA.live;
  const ru = () => IA.lang === 'ru';
  const tx = (r, e) => (ru() ? r : e);

  const num = (n) => {
    if (n == null || n === '' || isNaN(+n)) return '—';
    n = +n;
    const loc = ru() ? 'ru-RU' : 'en-US';
    for (const [v, s, from] of [[1e9, 'B', 1e9], [1e6, 'M', 1e6], [1e3, ru() ? 'К' : 'K', 1e4]]) {
      if (Math.abs(n) >= from) return (n / v).toLocaleString(loc, { maximumFractionDigits: 2 }) + s;
    }
    return n.toLocaleString(loc, { maximumFractionDigits: 2 });
  };
  const pct = (v) => (v == null ? '—' : num(v) + '%');
  const dur = (sec) => {
    sec = Math.max(0, Math.round(+sec || 0));
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    if (d) return d + tx('д ', 'd ') + h + tx('ч', 'h');
    if (h) return h + tx('ч ', 'h ') + m + tx('м', 'm');
    return m + ':' + String(s).padStart(2, '0');
  };
  const cap = (s) => (s ? IA.titleCase(s) : '');

  function art(path, fallback) {
    const box = el('span', { class: 'art' });
    const fb = () => box.replaceChildren(el('span', { class: 'art-fb', text: (fallback || '?').slice(0, 2) }));
    const n = path ? 'images/' + String(path).replace(/^\/?assets\//, '').replace(/^\/(static\/)?images\//, '') : '';
    const set = window.IA_GAME_ASSETS;
    const local = n && set && set.has(n) ? 'assets/game/' + n : '';
    const hot = L.img(path);
    const src = local || hot;
    if (!src) { fb(); return box; }
    const img = el('img', { src, alt: '', loading: 'lazy' });
    let switched = false;
    img.onerror = () => {
      if (!switched && local && hot) { switched = true; img.src = hot; } else fb();
    };
    box.append(img);
    return box;
  }
  const bar = (value, max, kind, label) => el('div', { class: 'gbar ' + kind },
    el('i', { style: 'width:' + (max > 0 ? Math.min(100, value / max * 100) : 0) + '%' }),
    label != null ? el('span', { text: label }) : null);
  const tag = (text, kind) => el('span', { class: 'gtag' + (kind ? ' ' + kind : ''), text });
  const line = (k, v, cls) => el('div', { class: 'gline' }, el('span', { class: 'muted' }, k), el('b', { class: cls || null, text: v }));
  const card = (...kids) => el('div', { class: 'card' }, ...kids);

  function needAccount(root) {
    root.append(card(
      el('h3', { text: tx('Подключите аккаунт', 'Link your account') }),
      el('p', { class: 'muted', text: tx('Этот экран показывает ваши игровые данные из официального API.', 'This screen shows your game data from the official API.') }),
      el('button', { class: 'btn primary', onclick: () => IA.activate('account') }, tx('Подключить', 'Link'))));
  }
  // Общий каркас живого экрана — как в официальном клиенте: свежий запрос
  // при входе на экран (mount) и после действий; периодического поллинга
  // в игре нет (живёт только боевой тик). Ручное «Обновить» — на месте.
  function liveView(name, paths, draw, every) {
    IA.registerView(name, async (root) => {
      if (!L.hasToken()) return needAccount(root);
      const body = el('div', { class: 'live' });
      root.append(body);
      let lastKey = null;
      const load = async (force) => {
        let data;
        try {
          data = await Promise.all(paths.map((p) => (p === '/api/dashboard' ? L.dashboard(0) : L.get(p, 0))));
        } catch (e) {
          if (lastKey == null) {
            body.replaceChildren(card(el('div', { class: 'note bad', text: e.message }),
              el('button', { class: 'btn', onclick: () => load(true) }, tx('Повторить', 'Retry'))));
          }
          return;
        }
        const k = L.key(data);
        if (!force && k === lastKey) return;
        const next = el('div', {});
        draw(next, ...data);
        next.append(el('button', { class: 'btn small refresh', onclick: () => load(true) }, '⟳ ' + tx('Обновить', 'Refresh')));
        if (IA.keepScroll(() => body.replaceChildren(next))) lastKey = k;
      };
      await load(true);
    });
  }

  function modal(title, ...kids) {
    const close = () => { wrap.remove(); removeEventListener('keydown', onKey); removeEventListener('hashchange', close); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    /* первый элемент с классом head-tag уезжает в шапку окна (слева от ✕) — как GS в игре */
    let headTag = null;
    if (kids[0] && kids[0].classList && kids[0].classList.contains('head-tag')) headTag = kids.shift();
    const wrap = el('div', { class: 'gmodal', onclick: (e) => { if (e.target === wrap) close(); } },
      el('div', { class: 'gmodal-box', role: 'dialog', 'aria-label': title },
        el('div', { class: 'gmodal-head' }, el('h3', { text: title }), headTag,
          el('button', { class: 'icon-btn', onclick: close, 'aria-label': t('common.close') }, '✕')),
        ...kids));
    document.querySelectorAll('.gmodal').forEach((m) => m.remove());
    document.body.append(wrap);
    addEventListener('keydown', onKey);
    addEventListener('hashchange', close);
  }

  /* ------------------------------ действия ------------------------------ */
  // window.confirm в WebView не работает, поэтому своё окно подтверждения
  function confirmAct(title, note, path, body, after) {
    const go = el('button', { class: 'btn primary', onclick: async () => {
      go.disabled = true;
      try {
        const res = await L.post(path, body);
        if (IA.logAction) IA.logAction(title + ' · ' + path);
        showResult(title, res);
        if (after) after();
      } catch (e) {
        modal(title, el('div', { class: 'note bad', text: e.message }));
      }
    } }, tx('Подтвердить', 'Confirm'));
    modal(title, el('p', { text: note }), el('p', { class: 'small muted', text: tx('Действие выполнится на вашем аккаунте.', 'This runs on your real account.') }), go);
  }
  // показываем то, что вернул сервер: простые поля ответа и наград
  function showResult(title, res) {
    const rows = [];
    const walk = (o, depth) => Object.entries(o || {}).forEach(([k, v]) => {
      if (rows.length > 24 || k === 'success' || /Str$|_at$|_ms$|id$/i.test(k)) return;
      if (v && typeof v === 'object') { if (depth < 1 && !Array.isArray(v)) walk(v, depth + 1); return; }
      if (v === null || v === '') return;
      rows.push(line(cap(k), typeof v === 'number' ? num(v) : typeof v === 'boolean' ? (v ? tx('да', 'yes') : tx('нет', 'no')) : String(v).slice(0, 120)));
    });
    walk(res, 0);
    modal(title, el('div', { class: 'note', text: tx('Готово', 'Done') }), rows);
    IA.live.dashboard(0).catch(() => {});
  }
  const reopen = (name) => () => IA.activate(name);
  const actBtn = (label, onclick, disabled) => el('button', { class: 'btn primary', disabled: !!disabled, onclick }, label);

  IA.ui = { needAccount, liveView, card, line, tag, bar, art, num, tx, cap, confirmAct, modal: (...a) => modal(...a), elem: (w) => elem(w) };

  /* ------------------------------ Бой ------------------------------ */
  const ELEMENTS = { fire: 'Огонь', water: 'Вода', air: 'Воздух', earth: 'Земля', poison: 'Яд', nature: 'Природа', physical: 'Физический', arcane: 'Тайна' };
  const elem = (w) => (ru() && ELEMENTS[w]) || cap(w);

  IA.ui.elem = elem;
  IA.ui.monsterPicker = monsterPicker;
  async function monsterPicker(dash) {
    let dg, cfg;
    try { [dg, cfg] = await Promise.all([L.get('/api/dungeon'), L.get('/api/config/game', 3600000).catch(() => ({}))]); }
    catch (e) { return IA.toast(e.message, 4500); }
    const names = new Map([].concat(Object.values(cfg.biomes || {})).map((b) => [b && b.id, b && b.name]));
    const open = dash.unlockedBiomeIds || [];
    const all = Object.values(dg.availableMonsters || {}).filter((m) => !open.length || open.includes(m.biome_id));
    let biome = dash.currentBiomeId || (all[0] && all[0].biome_id);
    const picked = new Set((dash.selectedMonsters || []).map((m) => m.id));
    const list = el('div', {}), tabs = el('div', { class: 'row' });
    const draw = () => {
      tabs.replaceChildren(...[...new Set(all.map((m) => m.biome_id))].map((id) =>
        el('button', { class: 'btn small' + (id === biome ? ' primary' : ''), onclick: () => { biome = id; picked.clear(); draw(); } },
          names.get(id) || (id === dash.currentBiomeId && dash.currentBiome.name) || tx('Биом ', 'Biome ') + id)));
      list.replaceChildren(...all.filter((m) => m.biome_id === biome).map((m) =>
        el('button', { class: 'mon-pick' + (picked.has(m.id) ? ' on' : ''), onclick: () => { picked.has(m.id) ? picked.delete(m.id) : picked.add(m.id); draw(); } },
          el('span', { class: 'mon-ic' }, art(m.image, m.name)), el('b', { text: m.name }), el('span', { class: 'spacer' }), el('span', { text: picked.has(m.id) ? '✓' : '' }))));
    };
    draw();
    modal(tx('Выбор монстров', 'Select monsters'), tabs, list, actBtn(tx('Сражаться с выбранными', 'Fight selected'), () => {
      if (!picked.size) return IA.toast(tx('Отметьте хотя бы одного', 'Pick at least one'));
      confirmAct(tx('Выбор монстров', 'Select monsters'), tx('Сменить цели боя на выбранные?', 'Change combat targets?'),
        '/api/combat/tick/select-monsters', { monster_ids: [...picked] }, reopen('battle'));
    }));
  }

  /* ------------------------------ Персонаж ------------------------------ */
  const AFFIX_SLOT = { head: 'Шлем', chest: 'Нагрудник', hands: 'Перчатки', feet: 'Сапоги', belt: 'Пояс', amulet: 'Амулет', ring: 'Кольцо', main_hand: 'Оружие', off_hand: 'Вторая рука', torch: 'Факел' };
  const DROP = { fierce: 'Свирепый', companions: 'Спутника', scavengers: 'Старателя' };
  const slotName = (s) => (ru() && AFFIX_SLOT[s]) || cap(s);

  function itemModal(it) {
    const extra = [it.implicit_bonus, it.secondary_implicit_bonus, ...(it.inherent_implicits || [])].filter((x) => x && x.display_name);
    modal(it.name,
      el('div', { class: 'item-head' },
        el('div', { class: 'tile t' + it.tier }, art(it.image, it.name)),
        el('div', {},
          el('div', { class: 'row' }, tag(it.tier_name || 'T' + it.tier, 't' + it.tier),
            it.drop_bonus_type ? tag((ru() && DROP[it.drop_bonus_type]) || cap(it.drop_bonus_type), 'gold') : null),
          el('div', { class: 'item-sub', text: slotName(it.slot) + ' · T' + it.tier + ' · +' + it.tier_level + (it.max_tier_level ? '/' + it.max_tier_level : '') + ' · ' + tx('ур. ', 'lv. ') + it.level }),
          it.awaken_level ? tag('Awaken ' + it.awaken_level, 'violet') : null,
          it.gild_level ? tag('Gild ' + it.gild_level, 'gold') : null)),
      extra.map((x) => el('div', { class: 'affix implicit', text: x.display_name })),
      it.two_handed ? el('div', { class: 'affix bad', text: tx('Двуручное · занимает слот второй руки', 'Two-handed · takes the off-hand slot') }) : null,
      (it.affixes || []).length ? el('h4', { text: tx('Аффиксы', 'Affixes') + ' ' + it.affixes.length + '/' + (it.affix_slots ?? it.affixes.length) }) : null,
      (it.affixes || []).map((a) => el('div', { class: 'affix' },
        el('div', { class: 'gline' }, el('b', { text: '+' + num(a.value) + (a.bonus_type === 'percentage' ? '%' : '') + ' ' + a.readable_bonus_name }),
          el('span', { class: 'muted small', text: a.range_min != null ? a.range_min + '–' + a.range_max : '' })),
        a.roll_quality != null ? bar(a.roll_quality, 1, a.roll_quality >= 0.99 ? 'good' : 'xp') : null)),
      el('div', { class: 'row' },
        !it.equipped && it.can_equip !== false ? (it.slot === 'ring' ? [1, 2] : [null]).map((n) =>
          actBtn(tx('Надеть', 'Equip') + (n ? ' ' + tx('в слот ', 'slot ') + n : ''), () => confirmAct(it.name, tx('Надеть этот предмет?', 'Equip this item?'),
            '/api/equip-item/' + it.id, n ? { sub_slot: String(n) } : null, reopen('equip')))) : null,
        el('button', { class: 'btn', onclick: () => confirmAct(it.name, it.locked ? tx('Снять защиту предмета?', 'Unlock item?') : tx('Защитить предмет от продажи и разбора?', 'Lock item?'),
          '/api/toggle-item-lock/' + it.id) }, it.locked ? tx('Разблокировать', 'Unlock') : tx('Заблокировать', 'Lock'))),
      el('button', { class: 'btn', onclick: () => IA.activate('forge') }, tx('Рассчитать прокачку в Кузнице', 'Plan upgrades in Forge')));
  }
  function tile(it, cls, placeholder) {
    if (!it) return el('div', { class: 'tile empty ' + (cls || '') }, el('span', { text: placeholder || '' }));
    return el('button', { class: 'tile t' + it.tier + ' ' + (cls || ''), title: it.name, onclick: () => itemModal(it) },
      art(it.image, it.name),
      el('span', { class: 'tile-tier', text: 'T' + it.tier + ' +' + (it.tier_level ?? 0) }));
  }
  function doll(items) {
    const by = (slot, sub) => items.find((i) => i.slot === slot && (sub == null || (i.equipped_sub_slot || 1) === sub));
    const main = by('main_hand');
    const row = (...k) => el('div', { class: 'doll-row' }, ...k);
    return el('div', { class: 'doll' },
      row(tile(by('torch'), 's', slotName('torch')), tile(by('head'), 'm', slotName('head')), tile(by('amulet'), 's', slotName('amulet'))),
      row(tile(main, 'l', slotName('main_hand')), tile(by('chest'), 'l', slotName('chest')), tile(by('off_hand'), 'l', main && main.two_handed ? tx('Двуручное', 'Two-handed') : slotName('off_hand'))),
      row(tile(by('ring', 1), 's', slotName('ring')), tile(by('belt'), 'm', slotName('belt')), tile(by('ring', 2), 's', slotName('ring'))),
      row(tile(by('hands'), 'm', slotName('hands')), tile(by('feet'), 'm', slotName('feet'))));
  }
  liveView('equip', ['/api/dashboard'], (root, d) => {
    root.append(
      el('button', {
        class: 'btn primary opt-open', style: 'width:100%',
        onclick: () => IA.activate('gear'),
      }, '🧭 ' + tx('Автоподбор вещей и рун: что надеть, куда качать', 'Optimizer: what to wear and what to upgrade')),
      doll(d.characterEquippedItems || []),
      card(line('Gear score', num(d.gear_score)), line(tx('Класс', 'Class'), d.characterClassName || '—')));
  });

  let page = 1;
  IA.registerView('storage', async (root) => {
    if (!L.hasToken()) return needAccount(root);
    const body = el('div', {});
    root.append(body);
    const load = async () => {
      try {
        const inv = await L.get('/api/inventory?page=' + page);
        const p = inv.characterItemsPaginated || {};
        // элемент страницы — предмет или обёртка { item }
        const items = (p.data || []).map((x) => (x && x.name ? x : x && (x.item || x.character_item))).filter(Boolean);
        const pager = el('div', { class: 'pager' },
          el('button', { class: 'btn small', disabled: page <= 1, onclick: () => { page--; load(); } }, '‹'),
          el('span', { text: page + ' / ' + (p.last_page || 1) }),
          el('button', { class: 'btn small', disabled: page >= (p.last_page || 1), onclick: () => { page++; load(); } }, '›'),
          el('span', { class: 'spacer' }), tag((p.total ?? items.length) + tx(' предм.', ' items')));
        body.replaceChildren(
          items.length ? el('div', { class: 'inv' }, items.map((i) => tile(i))) : card(el('p', { class: 'muted', text: tx('Пусто', 'Empty') })),
          pager);
      } catch (e) { body.replaceChildren(card(el('div', { class: 'note bad', text: e.message }))); }
    };
    await load();
  });

  /* ------------------------------ Питомцы ------------------------------ */
  function petCard(p) {
    const g = p.growth || {};
    return el('button', { class: 'pet', onclick: () => petModal(p) },
      el('div', { class: 'pet-top' },
        el('div', { class: 'tile s ' + (p.rarity === 'legendary' ? 't5' : p.rarity === 'epic' ? 't4' : p.rarity === 'rare' ? 't3' : 't2') }, art(p.image, p.name)),
        el('div', { class: 'pet-info' },
          el('b', { text: p.custom_name || p.name }),
          el('span', { class: 'rar ' + p.rarity, text: cap(p.rarity) + (g.stars ? ' ' + '★'.repeat(g.stars) : '') }),
          g.quality > 100 ? el('span', { class: 'good-t', text: tx('Качество +', 'Quality +') + (g.quality - 100) + '%' }) : null,
          g.nature ? tag(cap(g.nature)) : null)),
      g.step != null ? el('div', {}, line(tx('Шаг ', 'Step ') + (g.step + 1) + tx(' из 5', ' of 5'), (g.progress || 0) + '/' + (g.step_cost || '—')),
        bar(g.progress || 0, g.step_cost || 1, 'violet')) : null);
  }
  function petModal(p) {
    const g = p.growth || {};
    modal(p.custom_name || p.name,
      p.damage ? line(tx('Урон', 'Damage'), num(p.damage.min) + '–' + num(p.damage.max)) : null,
      line(tx('Тип', 'Type'), elem(p.type)),
      p.special_bonus_type ? line(IA.statName(p.special_bonus_type), '+' + num(p.special_bonus_value)) : null,
      (p.affixes || []).length ? el('h4', { text: tx('Аффиксы', 'Affixes') }) : null,
      (p.affixes || []).map((a) => line(a.display_name + ' · ' + tx('ур. ', 'lv. ') + a.level, '+' + num(a.value) + (a.value_type === 'percent' ? '%' : ''))),
      (g.mutations || []).length ? el('h4', { text: tx('Мутации', 'Mutations') }) : null,
      (g.mutations || []).map((x) => line(cap(x.card_key), Object.values(x.values || {}).map(num).join(' / '))),
      p.is_equipped && g.step_cost ? actBtn(tx('Накормить · эссенции: ', 'Feed · essence: ') + g.step_cost, () => confirmAct(p.custom_name || p.name,
        tx('Потратить эссенцию на кормление?', 'Spend essence to feed this pet?'), '/api/pet-growth/' + p.character_pet_id + '/feed', null, reopen('pets'))) : null);
  }
  /* Калькулятор питомцев (B6): вылупление, кормление/ранги, XP, reforge,
     compound, Evolutions-слоты. Чистая математика — IA.petCalc (pet-engine.js),
     цены и формулы — из конфига игры (systems). */
  function petsCalcCard(pd) {
    const PC = IA.petCalc;
    const sy = IA.data.systems || {};
    const essenceNow = pd && pd.pet_growth ? pd.pet_growth.essence : null;
    const st = {
      rankFrom: 1, rankTo: 11,
      xpFrom: Math.max(1, pd.petLevel || 1), xpTo: Math.max(1, pd.petLevel || 1) + 10,
      rfFrom: 'common', rfTo: 'epic', rfCount: 1,
      cpRarity: 'rare', cpRank: 6, slFrom: 2, slTo: 4,
    };
    const host = el('div', {});
    const numIn = (v, min, fn) => el('input', { type: 'number', min, value: v, style: 'width:64px', onchange: (e) => { fn(e.target.value === '' ? v : +e.target.value); draw(); } });
    const sel = (opts, v, fn) => el('select', { onchange: (e) => { fn(e.target.value); draw(); } },
      opts.map((o) => el('option', { value: o.v, selected: o.v === v }, o.t)));
    const rarOpts = PC.RARITIES.map((r) => ({ v: r, t: cap(r) }));
    function draw() {
      clear(host);
      const parts = [el('h3', { text: tx('Калькулятор питомцев', 'Pet calculator') })];
      /* вылупление */
      for (const t of PC.hatchTables(sy)) {
        const rows = [...t.rows].sort((a, b) => PC.RARITIES.indexOf(a.rarity) - PC.RARITIES.indexOf(b.rarity));
        parts.push(line(t.id === 'eggs' ? tx('Яйца: шансы редкостей', 'Eggs: rarity odds') : tx('Evolutions: шансы при вылуплении', 'Evolutions: hatch odds'),
          rows.map((r) => `${cap(r.rarity)} ${r.pct}%`).join(' · ')));
        const pity = [];
        if (t.pity.epic) pity.push(`${tx('пити Epic', 'Epic pity')} ${t.pity.epic}`);
        if (t.pity.legendary) pity.push(`${tx('Legendary', 'Legendary')} ${t.pity.legendary}`);
        if (Object.keys(t.unlockAfterEggs || {}).length) pity.push(`${tx('Epic с яйца №', 'Epic from egg #')}${t.unlockAfterEggs.epic} · Legendary №${t.unlockAfterEggs.legendary || '—'}`);
        if (pity.length) parts.push(el('p', { class: 'small muted', text: pity.join(' · ') }));
      }
      /* кормление: эссенция за ранги */
      const needEss = PC.essenceForRanks(sy, st.rankFrom, st.rankTo);
      parts.push(el('h4', { text: tx('Кормление: эссенция по рангам', 'Feeding: essence by rank') }),
        el('div', { class: 'row' },
          el('label', { class: 'field' }, tx('Ранг от', 'Rank from'), numIn(st.rankFrom, 1, (v) => { st.rankFrom = Math.max(1, v || 1); })),
          el('label', { class: 'field' }, tx('до', 'to'), numIn(st.rankTo, 1, (v) => { st.rankTo = Math.max(st.rankFrom, v || st.rankFrom); })),
          el('span', { class: 'small' }, tx('итого эссенции: ', 'total essence: ') + num(needEss)),
          essenceNow == null ? null : needEss <= essenceNow
            ? el('span', { class: 'chip good' }, tx('хватает', 'enough'))
            : el('span', { class: 'chip bad' }, tx('не хватает ', 'missing ') + num(needEss - essenceNow))),
        el('p', { class: 'small muted', text: tx(`Цикл ранга: 50×1.5^(R−1) до ранга 10, дальше +38/ранг; шаг = ceil(цикл/5). У вас эссенции: ${essenceNow == null ? '—' : num(essenceNow)}.`, `Rank cycle: 50×1.5^(R−1) up to rank 10, then +38/rank; step = ceil(cycle/5). Your essence: ${essenceNow == null ? '—' : num(essenceNow)}.`) }));
      /* XP-кривая питомца */
      const xpTot = PC.xpBetween(sy, st.xpFrom, st.xpTo);
      const killRate = (((sy.pet_xp || {}).curve) && sy.pet_xp.kill_xp_rate) || sy.pet_xp?.kill_xp_rate;
      parts.push(el('h4', { text: tx('Опыт питомца', 'Pet XP') }),
        el('div', { class: 'row' },
          el('label', { class: 'field' }, tx('Уровень от', 'Level from'), numIn(st.xpFrom, 1, (v) => { st.xpFrom = Math.max(1, v || 1); })),
          el('label', { class: 'field' }, tx('до', 'to'), numIn(st.xpTo, 1, (v) => { st.xpTo = Math.max(st.xpFrom, v || st.xpFrom); })),
          el('span', { class: 'small' }, tx('всего XP: ', 'total XP: ') + (xpTot == null ? '—' : num(xpTot)))),
        el('p', { class: 'small muted', text: tx(`XP шага = 50×уровень²; питомец получает ${killRate != null ? Math.round(killRate * 100) + '% опыта' : ''} убийств игрока (pet_xp).`, `Step XP = 50×level²; the pet gains ${killRate != null ? Math.round(killRate * 100) + '% of' : ''} player kill XP (pet_xp).`) }));
      /* reforge-цепочка */
      const rp = PC.reforgePlan(sy, st.rfFrom, st.rfTo, st.rfCount);
      parts.push(el('h4', { text: tx('Reforge: цепочка редкости', 'Reforge: rarity chain') }),
        el('div', { class: 'row' },
          sel(rarOpts, st.rfFrom, (v) => { st.rfFrom = v; if (PC.RARITIES.indexOf(st.rfTo) < PC.RARITIES.indexOf(v)) st.rfTo = v; }),
          el('span', {}, '→'),
          sel(rarOpts, st.rfTo, (v) => { st.rfTo = v; }),
          el('label', { class: 'field' }, tx('цель, шт', 'target, pcs'), numIn(st.rfCount, 1, (v) => { st.rfCount = Math.max(1, v || 1); }))),
        el('p', { class: 'small' }, rp ? Object.entries(rp.need).sort((a, b) => PC.RARITIES.indexOf(b[0]) - PC.RARITIES.indexOf(a[0]))
          .map(([r, c]) => `${num(c)}× ${cap(r)}`).join(' + ') + `  →  ${rp.count}× ${cap(rp.toRarity)}  (${rp.input}:1)` : '—'));
      /* compound → ранг */
      const cpLvl = PC.minCompoundLevel(sy, st.cpRarity, st.cpRank);
      const cpCap = PC.compoundCap(sy, st.cpRarity);
      const points = PC.compoundPoints(sy) || {};
      parts.push(el('h4', { text: tx('Compound → ранг', 'Compound → rank') }),
        el('div', { class: 'row' },
          sel(rarOpts, st.cpRarity, (v) => { st.cpRarity = v; }),
          el('label', { class: 'field' }, tx('целевой ранг', 'target rank'), numIn(st.cpRank, 1, (v) => { st.cpRank = Math.max(1, v || 1); })),
          el('span', { class: 'small' }, tx('compound-уровень: ', 'compound level: ') + (cpLvl === 0 ? tx('уже стартовый ранг', 'already starting rank') : cpLvl))),
        el('p', { class: 'small muted' }, `${tx('Кап compound по редкости: ', 'Compound cap by rarity: ')}${cpCap == null ? tx('не задан в конфиге', 'not in config') : cpCap}. ${tx('Очки за жертву: ', 'Points per sacrifice: ')}${Object.entries(points).map(([r, p]) => `${cap(r)} ${p}`).join(' · ')}. R = индекс редкости + floor(0.85×√уровень).`));
      /* Evolutions-слоты */
      const ev = PC.evolveInfo(sy);
      if (ev.enabled) {
        const rub = PC.slotsCost(sy, st.slFrom, st.slTo);
        parts.push(el('h4', { text: tx('Evolutions: слоты команды', 'Evolutions: team slots') }),
          el('div', { class: 'row' },
            el('label', { class: 'field' }, tx('слотов от', 'slots from'), numIn(st.slFrom, ev.defaultSlots, (v) => { st.slFrom = Math.min(ev.maxSlots, Math.max(ev.defaultSlots, v || ev.defaultSlots)); })),
            el('label', { class: 'field' }, tx('до', 'to'), numIn(st.slTo, ev.defaultSlots, (v) => { st.slTo = Math.min(ev.maxSlots, Math.max(st.slFrom, v || st.slFrom)); })),
            el('span', { class: 'small' }, tx('рубинов: ', 'rubies: ') + num(rub))),
          el('p', { class: 'small muted', text: `${tx('Слот 3 — ', 'Slot 3 — ')}${ev.slotCosts[3]} ◆ · ${tx('слот 4 — ', 'slot 4 — ')}${ev.slotCosts[4]} ◆ · ${tx('гейт уровня питомца ', 'pet level gate ')}${ev.levelGate} · ${tx('новый аффикс ', 'new affix ')}${ev.addAffixCost} ◆ · ${tx('реролл аффикса ', 'affix reroll ')}${ev.rerollAffixCost} ◆ · ${tx('все навыки +1 ур. ', 'all skills +1 lv ')}${ev.allSkillsUpgradeCost} ◆` }));
      }
      /* релиз: эссенция за питомца */
      const yield_ = PC.releaseYield(sy);
      if (yield_) parts.push(el('p', { class: 'small muted' },
        tx('Эссенция за релиз (по редкости вылупления): ', 'Release essence (by hatch rarity): ') +
        PC.RARITIES.map((r) => `${cap(r)} ${yield_[r] ?? '—'}`).join(' · ')));
      host.append(card(...parts));
    }
    draw();
    return host;
  }
  /* Сборщик питомцев (B6+): под класс+стойку автоматически подбирает команду
     из живого ростера, советует мутации, перенос сигнатуры и слияния (pet-build.js). */
  function petsBuildCard(d, pd) {
    const PB = IA.petBuild;
    const sy = IA.data.systems || {};
    const all = (pd && pd.characterPets) || [];
    const st = {
      cls: PB.CLASS_MAP[(d && d.characterClassId) || IA.profile().cls] || 'warrior',
      stance: (((sy.combat_stances || {}).default) || 'harmony'),
      slots: Math.min(4, Math.max(2, all.filter((p) => p.is_equipped).length || 2)),
    };
    const host = el('div', {});
    function draw() {
      clear(host);
      const prof = PB.profile(sy, st.cls, st.stance);
      const parts = [el('h3', { text: tx('Сборщик питомцев', 'Pet builder') })];
      parts.push(el('div', { class: 'row' },
        el('label', { class: 'field' }, tx('Класс', 'Class'), el('select', { onchange: (e) => { st.cls = e.target.value; draw(); } },
          PB.CLASS_KEYS.map((k) => el('option', { value: k, selected: k === st.cls }, cap(k))))),
        el('label', { class: 'field' }, tx('Стойка', 'Stance'), el('select', { onchange: (e) => { st.stance = e.target.value; draw(); } },
          PB.STANCE_KEYS.map((k) => el('option', { value: k, selected: k === st.stance }, cap(k))))),
        el('label', { class: 'field' }, tx('Слотов', 'Slots'), el('select', { onchange: (e) => { st.slots = +e.target.value; draw(); } },
          [2, 3, 4].map((n) => el('option', { value: n, selected: n === st.slots }, String(n)))))));
      const focus = Object.entries(prof.weights).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k).join(' · ');
      parts.push(el('p', { class: 'small muted' }, tx('Приоритет профиля: ', 'Profile focus: ') + focus));
      if (!all.length) {
        const rows = PB.speciesRanking(sy, prof).slice(0, 8);
        parts.push(el('p', { class: 'small muted', text: tx('Подключите аккаунт — сборщик подберёт команду из ваших питомцев. Пока — лучшие виды под класс и стойку:', 'Link your account — the builder will pick a team from your pets. For now, the best species for this class and stance:') }));
        parts.push(el('table', { class: 'tbl' },
          el('thead', {}, el('tr', {}, el('th', {}, tx('Вид', 'Species')), el('th', {}, tx('Стихия', 'Element')), el('th', {}, tx('Сигнатура', 'Signature')), el('th', { class: 'num' }, tx('Очки', 'Score')))),
          el('tbody', {}, rows.map((r) => el('tr', {},
            el('td', {}, r.name || cap(r.slug)),
            el('td', { class: 'small' }, r.element ? cap(r.element) : '—'),
            el('td', { class: 'small' }, r.sigLabel ? `${r.sigLabel}: ${r.sigStats.join(' + ')}` : '—'),
            el('td', { class: 'num' }, num(Math.round(r.score))))))));
      } else {
        const rec = PB.recommendTeam(sy, all, prof, st.slots);
        const teamPets = rec.team.map((t) => t.pet);
        parts.push(el('h4', { text: tx('Команда', 'Team') }));
        for (const t of rec.team) {
          const p = t.pet;
          const meta = `${cap(p.rarity || '')} · Q${p.quality}${p.stars ? ' ' + '★'.repeat(p.stars) : ''}${p.nature ? ' · ' + cap(p.nature) : ''}`;
          parts.push(el('div', { class: 'row' },
            el('b', { text: p.name }),
            el('span', { class: 'muted small', text: meta }),
            el('span', { class: 'small num' }, num(Math.round(t.score.total))),
            t.score.reasons.length ? el('span', { class: 'small muted' }, t.score.reasons.map((r) => r.text).join(' · ')) : null));
        }
        const speciesCount = {}, elemSet = new Set();
        for (const p of teamPets) { if (p.slug) speciesCount[p.slug] = (speciesCount[p.slug] || 0) + 1; if (p.element) elemSet.add(p.element); }
        parts.push(el('h4', { text: tx('Мутации: что брать в драфте', 'Mutations: what to pick') }));
        for (const t of rec.team) {
          const adv = PB.mutationAdvice(sy, t.pet, prof, { speciesCount, distinctElements: elemSet.size });
          parts.push(line(t.pet.name, adv.map((a) => a.label || a.key).join(' · ') || '—'));
        }
        const trs = PB.signatureTransfers(sy, rec.team, rec.pets, prof);
        parts.push(el('h4', { text: tx('Перенос сигнатуры', 'Signature transfer') }));
        if (!trs.length) parts.push(el('p', { class: 'small muted', text: tx('Переносы не нужны: сигнатуры команды уже подходят профилю.', 'No transfers needed: team signatures already fit the profile.') }));
        for (const tr of trs) {
          parts.push(el('p', { class: 'small' },
            el('b', { text: `${tr.pet.name}: ` }),
            `${tr.pet.signatureStats.join(' + ') || '—'} ⇒ ${tr.donor.signatureStats.join(' + ')} (${tr.donor.signatureLabel || ''}, ${tx('донор', 'donor')} ${tr.donor.name}) · ${tr.essence} ${tx('эссенции (или ', 'essence (or ')}${tr.donorsAlone} ${tx('питомца без эссенции)', 'pets without essence)')}`));
        }
        const fus = PB.fusionPlan(sy, rec.team, rec.bench);
        parts.push(el('h4', { text: tx('Кого слить в compound', 'Who to fuse into compound') }));
        if (!rec.bench.length) parts.push(el('p', { class: 'small muted', text: tx('Запас пуст — сливать некого.', 'No bench pets to fuse.') }));
        for (const line0 of fus.lines) {
          if (!line0.sacrifices.length) continue;
          const p = el('p', { class: 'small' }, el('b', { text: line0.pet.name + ': ' }),
            line0.sacrifices.map((s) => s.pet.name + (s.warn ? ' ⚠' : '')).join(', ') + ` (+${num(line0.points)})`);
          parts.push(p);
        }
        if (fus.keepSpare) parts.push(el('p', { class: 'small muted' }, tx('Про запас оставляем: ', 'Keep as spare: ') + fus.keepSpare.name + tx(' (стойку можно сменить)', ' (stances can change)')));
        const inst = PB.teamInstincts(teamPets);
        if (inst.length) {
          parts.push(el('h4', { text: tx('Инстинкты команды', 'Team instincts') }));
          for (const i of inst) parts.push(el('p', { class: 'small muted' }, `${cap(i.key.replace(/_/g, ' '))}: ${i.pets.join(', ')}`));
        }
      }
      parts.push(el('p', { class: 'small muted', text: tx('Очки — эвристика поверх статов конфига: сигнатуры видов и их статы, мутации питомца, природа, качество ×quality/100 (110/120 — до +20% ко всем мутациям), ранг и редкость. Если API не отдаёт у питомца явную сигнатуру, считается его видовая. ⚠ — ценная жертва (legendary или качество 110+).', 'Scores are a heuristic over config stats: species signatures and their stats, pet mutations, nature, quality ×quality/100 (110/120 up to +20% to all mutations), rank and rarity. If the API gives no explicit pet signature, the species signature is assumed. ⚠ — a valuable sacrifice (legendary or quality 110+).') }));
      host.append(card(...parts));
    }
    draw();
    return host;
  }
  liveView('pets', ['/api/dashboard', '/api/pets'], (root, d, pd) => {
    const all = pd.characterPets || d.characterPets || [];
    const team = all.filter((p) => p.is_equipped), rest = all.filter((p) => !p.is_equipped);
    const bs = d.bonusStats || {};
    root.append(
      el('div', { class: 'gstrip' }, el('span', { class: 'muted', text: tx('ПИТОМЦЫ', 'PETS') }),
        el('b', { text: tx('Урон питомца ×', 'Pet damage ×') + num(bs.petDamageTrueMultiplier) }),
        el('b', { text: tx('Эссенция ', 'Essence ') + num(pd.pet_growth && pd.pet_growth.essence) })),
      el('h4', { class: 'sect', text: tx('Команда', 'Team') }),
      el('div', { class: 'pets' }, team.map(petCard)),
      card(line(tx('Уровень питомцев', 'Pet level'), String(pd.petLevel ?? '—')),
        bar(pd.petXpProgress, pd.xpToNextLevel, 'violet', num(pd.petXpProgress) + '/' + num(pd.xpToNextLevel)),
        line(tx('Мастерство', 'Mastery'), String(pd.effectivePetMasteryLevel ?? '—'))),
      el('h4', { class: 'sect', text: tx('Запас', 'Storage') + ' · ' + all.length + '/' + (pd.maxPetSlots ?? '—') }),
      el('div', { class: 'pets' }, rest.map(petCard)),
      petsCalcCard(pd),
      petsBuildCard(d, pd));
  });

  /* ------------------------------ Гильдия ------------------------------ */
  const GB = [['attack_damage', 'Урон', 'Damage'], ['pet_damage', 'Урон питомца', 'Pet damage'], ['retaliation_damage', 'Ответный удар', 'Retaliation'],
    ['exp_gain', 'Опыт', 'XP'], ['gold_gain', 'Золото', 'Gold'], ['pet_egg_drop_pct', 'Яйца питомцев', 'Pet eggs'], ['material_drop_pct', 'Материалы', 'Materials'],
    ['ruby_drop_pct', 'Рубины', 'Rubies'], ['rune_drop_pct', 'Руны', 'Runes'], ['gem_drop_pct', 'Самоцветы', 'Gems'], ['critical_strike_chance', 'Шанс крита', 'Crit chance'],
    ['defense_percent', 'Защита', 'Defense'], ['dodge_chance', 'Уклонение', 'Dodge'], ['guild_boss_damage', 'Урон боссу гильдии', 'Guild boss damage']];
  liveView('guild', ['/api/guild'], (root, r) => {
    const g = r.guild;
    if (!g) return root.append(card(el('p', { class: 'muted', text: tx('Вы не состоите в гильдии.', 'You are not in a guild.') })));
    const nx = g.next_level_cost || {}, boost = g.bonus_boost || {}, b = g.bonuses || {};
    const need = (label, have, cost, kind) => el('div', { class: 'need' }, el('span', { class: 'muted small', text: label + ' · ' + num(have) + '/' + num(cost) }), bar(have, cost, kind));
    /* Обзор гильдии — как в игре: анонс, карточка уровня с барами следующего
       уровня, строка главных бонусов, усиление гильдии, посты в Зале. */
    if (g.announcement) root.append(card(el('div', { class: 'announce', text: '📢 ' + g.announcement })));
    const topBonus = (k, icon, label) => (+b[k] ? el('span', { class: 'small' }, icon + ' ' + label + ' +' + pct(Math.round(b[k] * 100) / 100)) : null);
    const posts = Array.isArray(g.posts) ? g.posts : (Array.isArray(g.my_posts) ? g.my_posts : (Array.isArray(g.hall_posts) ? g.hall_posts : null));
    root.append(
      card(el('h3', { text: (g.tag ? '[' + g.tag + '] ' : '') + g.name }),
        el('div', { class: 'row' }, el('span', { class: 'big', text: tx('Уровень ', 'Level ') + g.level }), tag(g.member_count + '/' + g.max_members)),
        el('div', { class: 'small muted', style: 'text-transform:uppercase;letter-spacing:.05em;margin:6px 0 4px', text: tx('Следующий уровень: ', 'Next level: ') + (g.level + 1) }),
        need(tx('Золото', 'Gold'), g.gold_pool, nx.gold, 'gold'),
        need(tx('Рубины', 'Rubies'), g.ruby_pool, nx.rubies, 'ruby'),
        need(tx('Камни гильдии', 'Guildstones'), g.guildstone_pool, nx.guildstone, 'violet')),
      card(el('div', { class: 'row' },
          el('h4', { style: 'margin:0', text: tx('Твои бонусы гильдии', 'Your guild bonuses') }),
          el('span', { class: 'spacer' }),
          boost.remaining_seconds > 0 ? tag('+' + Math.round((boost.multiplier - 1) * 100) + '%', 'teal') : null),
        el('div', { class: 'row' },
          topBonus('attack_damage', '⚔', tx('к урону', 'damage')),
          topBonus('exp_gain', '✦', tx('Опыт', 'XP')),
          topBonus('gold_gain', '🪙', tx('Золото', 'Gold'))),
        GB.filter(([k]) => +b[k]).map(([k, r_, e]) => line(tx(r_, e), '+' + pct(Math.round(b[k] * 100) / 100), 'good-t'))),
      boost.remaining_seconds > 0 ? card(
        el('div', { class: 'row' },
          el('h4', { style: 'margin:0', text: '⚡ ' + tx('Усиление гильдии', 'Guild boost') }),
          tag('+' + Math.round((boost.multiplier - 1) * 100) + '%', 'teal')),
        line(tx('Камней гильдии', 'Guildstones'), num(g.guildstone_pool)),
        line(tx('Осталось', 'Remaining'), dur(boost.remaining_seconds)),
        el('p', { class: 'small muted' }, tx('Увеличивает все бонусы гильдии для каждого участника. Лидер и офицеры активируют его за Arcstone гильдии на 24 часа с продлением до 7 дней.', 'Increases all guild bonuses for every member. The leader and officers activate it with guild Arcstone for 24 hours, extendable to 7 days.'))) : null,
      posts && posts.length ? card(line(tx('Твои посты в Зале', 'Your Hall posts'), String(posts.length))) : null,
      card(el('h4', { text: tx('Ваш вклад', 'Your donations') }),
        line(tx('Золото', 'Gold'), num(g.my_gold_donated)), line(tx('Рубины', 'Rubies'), num(g.my_rubies_donated)),
        line('Arcstone', num(g.my_arcstone_donated)), line(tx('Камни гильдии', 'Guildstones'), num(g.my_guildstone_earned))));
  });

  /* ------------------------------ Активности ------------------------------ */
  /* Строительные блоки игровых «экранов» активностей (баннер с артом,
     карточки строками, большие кнопки) — как подэкраны в самой игре. */
  const scrImg = (path) => {
    if (!path) return null;
    const n = 'images/' + String(path).replace(/^\/?assets\//, '').replace(/^\/(static\/)?images\//, '');
    const set = window.IA_GAME_ASSETS;
    const src = (set && set.has(n) ? 'assets/game/' + n : '') || (L.img ? L.img(path) : '');
    return src ? el('img', { class: 'scr-bg', src, alt: '', loading: 'lazy' }) : null;
  };
  const scrBanner = (path, title, chips, kicker) => el('div', { class: 'scr-banner' },
    scrImg(path),
    el('div', { class: 'scr-ol' },
      kicker ? el('div', { class: 'scr-kicker', text: kicker }) : null,
      el('div', { class: 'scr-title', text: title }),
      chips && chips.filter(Boolean).length ? el('div', { class: 'scr-chips' }, chips.filter(Boolean).map((c) => tag(c))) : null));
  const scrCard = (title, ...kids) => el('div', { class: 'scr-card' }, title ? el('h4', { text: title }) : null, ...kids);
  const scrRow = (label, val) => el('div', { class: 'scr-row' },
    el('span', { class: 'scr-rl' }, label), el('span', { class: 'spacer' }), el('b', {}, String(val ?? '—')));
  const scrBig = (btn) => el('div', { class: 'scr-bigbar' }, btn);

  /* Баннер-карточка как в актуальной игре: текст слева, арт справа. */
  function scrBannerSide(o) {
    const art = o.artEmoji ? el('span', { class: 'skull-circ', text: o.artEmoji }) : (o.artNode || scrImg(o.art));
    return el('div', { class: 'scr-side' + (o.cls ? ' ' + o.cls : '') },
      el('div', { class: 'scr-side-tx' },
        o.kicker ? el('div', { class: 'scr-kicker', text: o.kicker }) : null,
        o.title != null ? el('div', { class: o.big ? 'scr-big' : 'scr-title', text: o.title }) : null,
        o.sub ? el('div', { class: 'scr-sub', text: o.sub }) : null,
        o.chips && o.chips.filter(Boolean).length ? el('div', { class: 'scr-chips' }, o.chips.filter(Boolean).map((c) => (typeof c === 'object' ? c : tag(c)))) : null),
      art ? el('div', { class: 'scr-side-art' }, art) : null);
  }
  /* Карточка «Автопресеты» как в игре (Premium-функция, здесь — переход к Premium). */
  function autopresetCard(accent) {
    return el('div', { class: 'scr-card ap-card' },
      el('div', { class: 'ap-row' },
        el('span', { class: 'ap-ic', text: '⚙' }),
        el('div', { class: 'ap-tx' },
          el('b', {}, tx('Автопресеты', 'Auto-presets')),
          el('div', { class: 'small muted' }, tx('Автоматические пресеты для каждой активности', 'Automatic presets for every activity'))),
        el('button', { class: 'btn small ap-open' + (accent ? ' teal' : ''), onclick: () => { if (IA.showPremium) IA.showPremium(); } }, '🔒 ' + tx('Открыть', 'Open'))));
  }
  const LOOT_IC = {
    gold: ['images/icons/stats/gold.webp', '🪙'],
    rubies: ['images/icons/stats/ruby-drops.webp', '◆'],
    eggs: ['images/icons/stats/pet-egg-drops.webp', '🥚'],
    shards: ['images/pet_shard.webp', '🔷'],
    fragments: ['', '🪨'],
    essences: ['images/icons/pet-essence.webp', '🔮'],
    materials: ['images/icons/stats/material-drops.webp', '🌿'],
    craft: ['', '💎'],
    item: ['', '🎁'],
    rune: ['images/icons/stats/rune-drops.webp', '🔷'],
    arcstone: ['images/icons/arcstone.webp', '◆'],
  };
  function lootIcon(kind) {
    const spec = LOOT_IC[kind] || ['', '•'];
    const img = spec[0] ? scrImg(spec[0]) : null;
    return img ? el('span', { class: 'loot-ic' }, img) : el('span', { class: 'loot-ic em', text: spec[1] });
  }

  /* ---------------- Башня: экран как в игре ---------------- */
  function openTower(r0) {
    const host = el('div', {});
    function draw(r) {
      clear(host);
      const b = r.boss || {};
      const tw = IA.ref.towerInfo(IA.data.systems);
      const ready = r.can_attempt !== false && !(r.seconds_until_retry > 0);
      const floorNow = b.floor ?? r.current_floor ?? '—';
      const isMile = typeof floorNow === 'number' && tw.milestoneEvery && floorNow % tw.milestoneEvery === 0;
      const chips = [
        b.hp != null ? '♥ ' + num(b.hp) + ' HP' : null,
        b.weakness ? el('span', { class: 'gtag blue' }, '⚡ ' + tx('Уязвимость: ', 'Weakness: ') + elem(b.weakness)) : null,
        isMile ? el('span', { class: 'gtag gold' }, '★ ' + tx('Веха', 'Milestone')) : null,
      ];
      host.append(scrBannerSide({ art: b.image || 'images/tower/backgrounds/tower-1.webp', kicker: '« ' + tx('Этаж', 'Floor') + ' ' + floorNow, title: b.name || tx('Башня', 'Tower'), chips }));
      host.append(autopresetCard());
      const rw = b.rewards || {};
      const rowsSpec = [
        ['rubies', tx('Рубины', 'Rubies'), '#f06a8a', 'rubies'],
        ['gold', tx('Золото', 'Gold'), '#e8b64c', 'gold'],
        ['materials', tx('Материалы монстров', 'Monster materials'), '', 'materials'],
        ['item', tx('Предмет', 'Item'), '', 'item'],
        ['pet_eggs', tx('Яйца питомцев', 'Pet eggs'), '', 'eggs'],
        ['rune', tx('Руна', 'Rune'), '', 'rune'],
      ];
      const rwKids = rowsSpec.filter(([k]) => rw[k] != null).map(([k, lab, col, ic]) => el('div', { class: 'loot-row' },
        lootIcon(ic), el('span', { class: 'loot-name', text: lab }), el('span', { class: 'spacer' }),
        el('b', { style: col ? 'color:' + col : '', text: '+' + num(rw[k]) })));
      if (tw.itemChance != null) rwKids.push(el('div', { class: 'loot-row bd-top' },
        lootIcon('item'), el('span', { class: 'loot-name', text: tx('Доп. предмет', 'Extra item') }), el('span', { class: 'spacer' }),
        el('span', { class: 'small', style: 'color:#6db3e8' }, tx('Шанс ', 'Chance ') + Math.round(tw.itemChance * 100) + '%'), el('b', {}, '+1')));
      host.append(scrCard('🎁 ' + tx('Награды этажа', 'Floor rewards'), ...(rwKids.length ? rwKids : [el('p', { class: 'small muted' }, '—')])));
      const serverRec = pick(r, ['server_highest_floor', 'server_record_floor', 'top_floor', 'best_server_floor', 'server_best_floor', 'highest_floor_server']);
      host.append(el('div', { class: 'scr-card rec-row' },
        el('span', { class: 'small', style: 'color:#7bc96f' }, '📈 ' + tx('Твой рекорд', 'Your best')),
        el('b', { class: 'rec-num', text: num(r.highest_floor) }),
        el('span', { class: 'small muted' }, '🏆 ' + tx('Рекорд сервера', 'Server record')),
        el('b', { class: 'rec-num gold', text: serverRec != null ? num(serverRec) : '—' })));
      if (r.seconds_until_retry > 0) {
        const endAt = Date.now() + r.seconds_until_retry * 1000;
        const reason = String(pick(r, ['retry_reason', 'cooldown_reason']) || '');
        const sub = /defeat|lose|fail/i.test(reason) ? tx('После поражения', 'After defeat item') : /win|victory|clear/i.test(reason) ? tx('После победы', 'After victory') : null;
        host.append(el('div', { class: 'bottom-bar' },
          el('div', { class: 'bb-tx' },
            el('div', { class: 'small' }, tx('Повтор доступен через ', 'Retry in '), cdInline(endAt)),
            sub ? el('div', { class: 'small muted', text: sub }) : null),
          el('button', { class: 'btn violet-btn', onclick: () => confirmAct(tx('Башня', 'Tower'), tx('Пропустить кулдаун башни за ◆' + (tw.skipCost ?? 10) + '?', 'Skip the tower cooldown for ◆' + (tw.skipCost ?? 10) + '?'), '/api/tower/skip-cooldown', null, reopen('acts')) }, tx('Пропустить', 'Skip') + ' ◆ ' + num(tw.skipCost ?? 10))));
        regActsTimer('tower', endAt, async () => { const r2 = await L.get('/api/tower/status', 0).catch(() => r0); draw(r2); });
      } else {
        host.append(scrBig(actBtn(tx('Штурмовать этаж', 'Attempt floor'), () => confirmAct(tx('Башня', 'Tower'), tx('Начать бой на этаже ', 'Fight floor ') + floorNow + '?', '/api/tower/attempt', null, reopen('acts')), !ready)));
      }
    }
    modal(tx('Башня', 'Tower'), host);
    draw(r0);
  }

  /* ---------------- Подземелья: экран как в актуальной игре ---------------- */
  const DG_KINDS = {
    crypt: { name: ['Склеп', 'Crypt'], icon: '🏛', desc: ['Всего понемногу: золото, рубины и яйца питомцев.', 'A bit of everything: gold, rubies and pet eggs.'], chips: [['gold', 'Золото', 'Gold'], ['rubies', 'Рубины', 'Rubies'], ['eggs', 'Яйца питомцев', 'Pet eggs']] },
    hoard: { name: ['Золотой клад', 'Golden hoard'], icon: '🪙', desc: ['Только золото, зато намного больше.', 'Gold only — but much more of it.'], chips: [['gold', 'Золото', 'Gold']] },
    den: { name: ['Логово', 'Den'], icon: '🐾', desc: ['Яйца и осколки питомцев, мало золота.', 'Pet eggs and shards, little gold.'], chips: [['eggs', 'Яйца питомцев', 'Pet eggs'], ['shards', 'Осколки питомцев', 'Pet shards']] },
    vault: { name: ['Сокровищница', 'Vault'], icon: '💎', desc: ['Прежде всего рубины, мало золота.', 'Rubies first, little gold.'], chips: [['rubies', 'Рубины', 'Rubies']] },
    mine: { name: ['Шахта', 'Mine'], icon: '⛏', desc: ['Материалы для крафта из твоего лучшего биома.', 'Crafting materials from your best biome.'], chips: [['fragments', 'Фрагменты', 'Fragments'], ['essences', 'Эссенции тира', 'Tier essences'], ['materials', 'Материалы монстров', 'Monster materials'], ['craft', 'Камни крафта', 'Craft stones']] },
  };
  const DG_DURS = [['30min', ['30мин', '30min'], ['30м', '30m']], ['2hr', ['2ч', '2h'], ['2ч', '2h']], ['8hr', ['8ч', '8h'], ['8ч', '8h']]];
  const DG_GOLD_FACTOR = { crypt: 1, hoard: 2, den: 0.25, vault: 0.25, mine: 0 };
  const DG_GOLD100 = { crypt: [4820, 9650], hoard: [9650, 19300], den: [1210, 2410], vault: [1210, 2410] };
  const DG_ROWS = {
    crypt: [['gold', 1, null], ['rubies', 0, [0, 14]], ['eggs', 0, [0, 3]]],
    hoard: [['gold', 1, null]],
    den: [['gold', 1, null], ['eggs', 1, [1, 4]], ['shards', 1, [6, 34]]],
    vault: [['gold', 1, null], ['rubies', 1, [5, 32]]],
    mine: [['fragments', 1, [7, 13]], ['essences', 0, [0, 5]], ['materials', 1, [11, 12]], ['craft', 0, [0, 1]]],
  };
  const DG_CUR_LABEL = { gold: ['Золото', 'Gold'], rubies: ['Рубины', 'Rubies'], eggs: ['Яйца питомцев', 'Pet eggs'], shards: ['Осколки питомцев', 'Pet shards'], fragments: ['Фрагменты', 'Fragments'], essences: ['Эссенции тира', 'Tier essences'], materials: ['Материалы монстров', 'Monster materials'], craft: ['Камни крафта', 'Craft stones'] };
  const DG_CUR_COLOR = { gold: '#e8b64c', rubies: '#f06a8a', eggs: '#7bc96f', shards: '#7bc96f', fragments: '#6db3e8', essences: '', materials: '#e8b64c', craft: '' };
  const DG_CUR_KEYS = { gold: ['gold'], rubies: ['rubies', 'ruby'], eggs: ['petEggs', 'eggs', 'pet_eggs'], shards: ['petShards', 'shards', 'pet_shards'], fragments: ['fragments', 'fragment'], essences: ['tierEssences', 'essences', 'tier_essences'], materials: ['monsterMaterials', 'materials', 'monster_materials'], craft: ['craftStones', 'craft_stones', 'craftstones'] };
  const DG_DUR_KEYS = { '30min': ['30min', '30m', '30'], '2hr': ['2hr', '2h', '2'], '8hr': ['8hr', '8h', '8'] };
  function dgProbeRange(srcs, cur, dur) {
    for (const s of srcs) {
      if (!s || typeof s !== 'object') continue;
      for (const ck of DG_CUR_KEYS[cur] || [cur]) {
        const val = s[ck];
        if (Array.isArray(val) && val.length >= 2 && val[0] != null && val[1] != null) return [val[0], val[1]];
        if (val && typeof val === 'object') {
          const mn = pick(val, ['min', 'min_value', 'from', 'low']);
          const mx = pick(val, ['max', 'max_value', 'to', 'high']);
          if (mn != null && mx != null) return [mn, mx];
        }
        for (const dk of DG_DUR_KEYS[dur] || [dur]) {
          const capDk = dk.charAt(0).toUpperCase() + dk.slice(1);
          const capCk = ck.charAt(0).toUpperCase() + ck.slice(1);
          const mn = pick(s, [ck + 'Min' + capDk, ck + '_min_' + dk, 'min' + capDk + capCk]);
          const mx = pick(s, [ck + 'Max' + capDk, ck + '_max_' + dk, 'max' + capDk + capCk]);
          if (mn != null && mx != null) return [mn, mx];
        }
      }
    }
    return null;
  }
  function dgLootRows(r, kindKey, durKey) {
    const ml = Math.max(1, IA.profile().ml || 1);
    const durFactor = durKey === '2hr' ? 4 : durKey === '8hr' ? 16 : 1;
    const kindObj = (r.kinds || []).find((k) => k.key === kindKey) || null;
    const srcs = [kindObj && kindObj.loot, kindObj && kindObj.possibleLoot, kindObj && kindObj.rewards, kindObj, r];
    return (DG_ROWS[kindKey] || []).map(([cur, guar, base]) => {
      let range = dgProbeRange(srcs, cur, durKey);
      if (!range && cur === 'gold') {
        const f = DG_GOLD_FACTOR[kindKey] || 0;
        const mn = pick(r, ['dungeonPossibleGoldMin' + cap(durKey), 'dungeon_possible_gold_min_' + durKey]);
        const mx = pick(r, ['dungeonPossibleGoldMax' + cap(durKey), 'dungeon_possible_gold_max_' + durKey]);
        if (mn != null && mx != null && f) range = [Math.round(mn * f), Math.round(mx * f)];
        else if (DG_GOLD100[kindKey]) range = DG_GOLD100[kindKey].map((v) => Math.round(v * ml / 100 * durFactor));
      }
      if (!range && base) range = base.map((v) => Math.round(v * ml / 100 * durFactor));
      return { cur, guar, range };
    }).filter((x) => x.range);
  }
  function openDungeon(r0) {
    const host = el('div', {});
    const cfg = ((IA.data.systems || {}).dungeon_kinds || {}).kinds || [];
    const ml = Math.max(1, IA.profile().ml || 1);
    const respKind = (key) => (r0.kinds || []).find((k) => k.key === key);
    const kindKeys = cfg.length ? cfg.map((k) => k.key) : Object.keys(DG_KINDS);
    const cfgOf = (key) => cfg.find((k) => k.key === key);
    const accentOf = (key) => (cfgOf(key) && cfgOf(key).accent) || '#8E6BD9';
    const isLocked = (key) => {
      const rk = respKind(key);
      if (rk && rk.locked != null) return !!rk.locked;
      const ck2 = cfgOf(key);
      return ck2 ? ml < ck2.unlock_ml : false;
    };
    let selKind = kindKeys.find((k) => !isLocked(k)) || kindKeys[0] || 'crypt';
    let selDur = '30min';
    function draw(r) {
      r0 = r;
      clear(host);
      const left = r.isDungeonOnCooldown ? Math.max(0, r.dungeonCooldownExpirationTime - Date.now() / 1000) : 0;
      const acc = accentOf(selKind);
      host.append(autopresetCard(true));
      const car = el('div', { class: 'dg-carousel' });
      for (const key of kindKeys) {
        const meta = DG_KINDS[key] || { name: [cap(key), cap(key)], icon: '🏛', desc: ['', ''], chips: [] };
        const locked = isLocked(key);
        car.append(el('div', { class: 'dg-kind' + (locked ? ' locked' : ''), style: '--acc:' + accentOf(key), onclick: () => { if (!locked) { selKind = key; draw(r); } } },
          scrImg('images/dungeon/dungeon-' + key + '.webp') || scrImg('images/dungeon/dungeon-normal.webp'),
          el('div', { class: 'dg-kind-ol' },
            el('div', { class: 'dg-kind-name', style: 'color:' + accentOf(key) }, meta.icon + ' ' + tx(meta.name[0], meta.name[1])),
            el('div', { class: 'dg-kind-desc', text: tx(meta.desc[0], meta.desc[1]) }),
            locked ? el('div', {}, el('span', { class: 'dg-lock' }, '🔒 ML ' + ((cfgOf(key) || {}).unlock_ml ?? '—')))
              : el('div', { class: 'dg-chips' }, meta.chips.map(([c, lru, len]) => el('span', { class: 'dg-chip' }, lootIcon(c), tx(lru, len)))))));
      }
      host.append(car);
      host.append(el('div', { class: 'dg-dots' }, kindKeys.map((key) => el('button', { class: 'dg-dot' + (key === selKind ? ' on' : ''), style: key === selKind ? '--acc:' + acc : '', onclick: () => { if (!isLocked(key)) { selKind = key; draw(r); } }, 'aria-label': key }))));
      try {
        const idx = kindKeys.indexOf(selKind);
        const cEl = car.children[idx];
        if (cEl && typeof cEl.offsetLeft === 'number' && car.scrollTo) car.scrollTo({ left: Math.max(0, cEl.offsetLeft - 24) });
      } catch (e) { /* позиция карусели не критична */ }
      const durLocked = (dk) => dk === '2hr' ? !!r.is2hrDungeonLocked : dk === '8hr' ? !!r.is8hrDungeonLocked : false;
      host.append(el('div', { class: 'dg-segs', style: '--acc:' + acc },
        DG_DURS.map(([dk, lab]) => el('button', { class: 'dg-seg' + (dk === selDur ? ' on' : ''), disabled: durLocked(dk), onclick: () => { selDur = dk; draw(r); } }, tx(lab[0], lab[1])))));
      const rows = dgLootRows(r, selKind, selDur);
      host.append(scrCard('🎒 ' + tx('Что ты найдёшь', 'Possible loot'),
        ...rows.map((row) => el('div', { class: 'loot-row' },
          lootIcon(row.cur),
          el('div', { class: 'loot-tx' },
            el('div', { class: 'loot-name', text: tx(DG_CUR_LABEL[row.cur][0], DG_CUR_LABEL[row.cur][1]) }),
            el('div', { class: 'loot-sub' + (row.guar ? '' : ' chance'), style: row.guar && DG_CUR_COLOR[row.cur] ? 'color:' + DG_CUR_COLOR[row.cur] : '', text: row.guar ? tx('Гарантировано', 'Guaranteed') : tx('Шанс', 'Chance') })),
          el('span', { class: 'loot-val', text: num(row.range[0]) + '–' + num(row.range[1]) }))),
        el('p', { class: 'small muted', text: tx('Места с одной главной наградой дают не меньше +20% к ней за счёт остальных.', 'Single-focus places give at least +20% to their main reward from the rest.') })));
      const runs = pick(r, ['recent_runs', 'recentRuns', 'last_runs', 'runs_history', 'history', 'recent']) || [];
      if (Array.isArray(runs) && runs.length) {
        host.append(scrCard('↺ ' + tx('Недавние забеги в подземелье', 'Recent dungeon runs'),
          ...runs.slice(0, 8).map((run) => {
            const durKey = pick(run, ['duration', 'dur', 'key']);
            const durTxt = pick(run, ['duration_label', 'durationLabel']) || ({ '30min': tx('30мин', '30min'), '2hr': tx('2ч', '2h'), '8hr': tx('8ч', '8h') }[durKey]) || tx('30мин', '30min');
            const rk = pick(run, ['kind', 'dungeon_kind', 'type']) || 'crypt';
            const meta = DG_KINDS[rk];
            const gold = pick(run, ['gold', 'gold_earned', 'goldEarned']);
            const rub = pick(run, ['rubies', 'rubies_earned']);
            const eggs = pick(run, ['pet_eggs', 'petEggs', 'eggs']);
            const tsRaw = pick(run, ['finished_at', 'completed_at', 'created_at', 'ended_at', 'timestamp', 'time']);
            const ts = tsRaw != null ? (tsRaw > 1e12 ? tsRaw : tsRaw * 1000) : null;
            return el('div', { class: 'run-row' },
              el('span', { class: 'run-kind', style: '--acc:' + accentOf(rk) }, (meta ? meta.icon + ' ' : '') + durTxt),
              pick(run, ['auto', 'is_auto', 'auto_mode']) ? el('span', { class: 'run-auto', text: '⟳' }) : null,
              gold != null ? el('span', { class: 'run-rw' }, lootIcon('gold'), num(gold)) : null,
              rub != null ? el('span', { class: 'run-rw' }, lootIcon('rubies'), num(rub)) : null,
              eggs != null ? el('span', { class: 'run-rw' }, lootIcon('eggs'), num(eggs)) : null,
              el('span', { class: 'spacer' }),
              ts ? relSpan(ts) : null);
          })));
      }
      if (r.auto_dungeon_enabled) {
        host.append(el('div', { class: 'auto-banner' },
          el('span', { class: 'ab-ic', text: '⟳' }),
          el('div', {},
            el('b', {}, tx('Авторежим активен', 'Auto mode is on')),
            el('div', { class: 'small', style: 'color:#cfc4f5' }, tx('Отключи авторежим ниже, чтобы сражаться вручную.', 'Turn auto mode off below to fight manually.')))));
      }
      const ticketPrice = pick(r, ['ticket_price', 'buy_ticket_cost', 'dungeon_ticket_price']);
      host.append(scrCard(null,
        el('div', { class: 'row' },
          el('span', { class: 'small' }, '🎟 ' + num(r.dungeon_tickets) + ' ' + tx('билетов', 'tickets')),
          el('span', { class: 'small muted' }, tx('Авто сегодня: ', 'Auto today: ') + (r.daily_auto_dungeon_count ?? '—') + '/' + (r.daily_auto_dungeon_cap ?? '—')),
          el('span', { class: 'spacer' }),
          ticketPrice != null ? el('button', { class: 'btn small', onclick: () => confirmAct(tx('Билеты подземелья', 'Dungeon tickets'), tx('Купить билет в подземелье за ◆' + ticketPrice + '?', 'Buy a dungeon ticket for ◆' + ticketPrice + '?'), '/api/dungeon/auto/buy-tickets', null, reopen('acts')) }, tx('Купить', 'Buy') + ' ◆ ' + num(ticketPrice)) : null),
        el('div', { class: 'row', style: 'margin-top:6px' },
          el('button', { class: 'btn small' + (r.auto_dungeon_enabled ? ' primary' : ''), onclick: () => confirmAct(tx('Автоподземелье', 'Auto dungeon'), r.auto_dungeon_enabled ? tx('Выключить автоподземелье?', 'Disable auto dungeon?') : tx('Включить автоподземелье?', 'Enable auto dungeon?'), '/api/dungeon/auto/toggle', { enabled: !r.auto_dungeon_enabled }, reopen('acts')) }, r.auto_dungeon_enabled ? tx('Авторежим: вкл — выключить', 'Auto: on — turn off') : tx('Включить авторежим', 'Enable auto mode'))),
        left > 0 ? el('div', { class: 'row', style: 'margin-top:6px' },
          el('span', { class: 'small' }, tx('Билет через ', 'Next ticket in ')),
          cdInline(r.dungeonCooldownExpirationTime * 1000),
          el('span', { class: 'spacer' }),
          el('button', { class: 'btn small', onclick: () => confirmAct(tx('Подземелье', 'Dungeon'), tx('Сбросить кулдаун билета?', 'Reset the ticket cooldown?'), '/api/dungeon/reset-cooldown', null, reopen('acts')) }, tx('Сбросить', 'Reset'))) : null));
      const durLab = DG_DURS.find(([dk]) => dk === selDur)[2];
      const metaSel = DG_KINDS[selKind] || { name: [selKind, selKind] };
      host.append(scrBig(actBtn(tx('Пойти на ', 'Run ') + tx(durLab[0], durLab[1]) + ' · ' + tx(metaSel.name[0], metaSel.name[1]),
        () => confirmAct(tx('Подземелье', 'Dungeon'), tx('Отправиться в поход на ', 'Start a run for ') + tx(durLab[0], durLab[1]) + '?', '/api/dungeon/go/' + selDur, { kind: selKind }, reopen('acts')), left > 0 || durLocked(selDur))));
      if (left > 0) regActsTimer('dungeon', r.dungeonCooldownExpirationTime * 1000, async () => { const r2 = await L.get('/api/dungeon', 0).catch(() => r0); draw(r2); });
    }
    modal(tx('Подземелье', 'Dungeon'), host);
    draw(r0);
  }

  /* ---------------- Бой с боссом: экран как в актуальной игре ---------------- */
  function bossResultScreen(res, r, practice) {
    const dmg = pick(res, ['total_damage', 'damage', 'dealt', 'total', 'damage_dealt']);
    if (dmg == null) return null;
    const bossName = pick(res, ['boss_name', 'bossName']) || (res.boss && pick(res.boss, ['name'])) || pick(r, ['boss_name', 'bossName']) || (r.boss && pick(r.boss, ['name'])) || tx('Адский владыка', 'Infernal overlord');
    const br = r.brackets || [];
    const hit = br.filter((x) => dmg >= x.min_damage && (x.max_damage == null || dmg <= x.max_damage)).pop();
    const done = el('button', { class: 'btn res-done' }, tx('Готово', 'Done'));
    done.addEventListener('click', () => { const w = done.closest ? done.closest('.gmodal') : null; if (w) w.remove(); });
    return el('div', { class: 'result-screen' },
      scrImg('images/bosses/sanctuary-overlord.webp'),
      el('div', { class: 'res-ol' },
        el('div', { class: 'res-portrait' }, scrImg('images/bosses/overlord.webp')),
        el('div', { class: 'res-name', text: bossName }),
        el('span', { class: 'res-chip' }, practice ? tx('Тренировка: без наград', 'Practice: no rewards') : tx('Бой с боссом', 'Boss fight')),
        el('div', { class: 'res-dmg', text: num(dmg) }),
        el('div', { class: 'res-sub', text: tx('Общий урон', 'Total damage') }),
        hit ? el('div', { class: 'res-badge', text: '🏆 ' + hit.name }) : null,
        done));
  }
  function bossFightPost(title, note, path, r, practice) {
    const go = el('button', { class: 'btn primary', onclick: async () => {
      go.disabled = true;
      try {
        const res = await L.post(path, null);
        if (IA.logAction) IA.logAction(title + ' · ' + path);
        const scr = bossResultScreen(res || {}, r, practice);
        if (scr) modal(title, scr); else showResult(title, res);
        IA.live.dashboard(0).catch(() => {});
      } catch (e) { modal(title, el('div', { class: 'note bad', text: e.message })); }
    } }, tx('Подтвердить', 'Confirm'));
    modal(title, el('p', { text: note }), el('p', { class: 'small muted', text: tx('Действие выполнится на вашем аккаунте.', 'This runs on your real account.') }), go);
  }
  function bossBracketRewards(bx) {
    if (!bx) return {};
    return pick(bx, ['record_reward', 'record_rewards', 'first_clear_reward', 'rewards', 'reward']) || {};
  }
  function bossBracketsModal(r) {
    const br = r.brackets || [];
    modal(tx('Пороги наград', 'Reward brackets'),
      scrCard(null, ...br.map((bx) => {
        const rw = bossBracketRewards(bx);
        const parts = [];
        if (rw.gold != null) parts.push('🪙 ' + num(rw.gold));
        if (rw.rubies != null) parts.push('◆ ' + num(rw.rubies));
        return el('div', { class: 'loot-row' },
          el('span', { class: 'loot-name', text: bx.name || '—' }), el('span', { class: 'spacer' }),
          el('span', { class: 'small muted' }, tx('от ', 'from ') + num(bx.min_damage)),
          parts.length ? el('span', { class: 'small', text: parts.join(' · ') }) : null);
      })));
  }
  function bossBracketDetail(bx) {
    if (!bx) return;
    const rw = bossBracketRewards(bx);
    const lines = Object.entries(rw).filter(([, v]) => v != null && typeof v !== 'object')
      .map(([k, v]) => line(cap(k), typeof v === 'number' ? num(v) : String(v)));
    modal(bx.name || tx('Порог наград', 'Reward bracket'),
      scrCard(null, ...(lines.length ? lines : [el('p', { class: 'small muted' }, '—')])),
      el('p', { class: 'small muted' }, tx('Награда начисляется при достижении порога по лучшему урону.', 'Granted when your best damage reaches this bracket.')));
  }
  function openBoss(r0) {
    const host = el('div', {});
    function draw(r) {
      clear(host);
      const cooling = r.seconds_until_available > 0;
      const ready = !cooling && r.can_fight !== false;
      const br = r.brackets || [];
      const cur = br.find((x) => r.highest_damage >= x.min_damage && (x.max_damage == null || r.highest_damage <= x.max_damage));
      const nxt = cur ? br[br.indexOf(cur) + 1] : null;
      const fightDur = pick(r, ['fight_duration', 'fight_seconds', 'fightDuration']) ?? 30;
      const cdH = pick(r, ['cooldown_hours', 'cooldownHours', 'fight_cooldown_hours']) ?? 3;
      host.append(scrBannerSide({
        art: pick(r, ['boss_image', 'image', 'bossImage']) || 'images/bosses/hydra.webp',
        kicker: '⚔ ' + tx('Лучший урон', 'Best damage'),
        big: num(r.highest_damage),
        sub: tx('Боёв', 'Fights') + ' ' + num(r.total_fights) + ' · ' + fightDur + 'с · ' + tx('Каждые ', 'Every ') + cdH + 'ч',
      }));
      const autoOn = !!r.auto_boss_enabled;
      const buyPrice = pick(r, ['buy_ticket_cost', 'ticket_price', 'auto_ticket_cost']) ?? 25;
      host.append(scrCard(null,
        el('div', { class: 'row' },
          el('b', {}, tx('Автобой с боссом', 'Auto boss')),
          el('span', { class: 'spacer' }),
          el('button', { class: 'btn small toggle-pill' + (autoOn ? ' on' : ''), onclick: () => confirmAct(tx('Автобой', 'Auto boss'), autoOn ? tx('Выключить автобой?', 'Disable auto boss?') : tx('Включить автобой?', 'Enable auto boss?'), '/api/boss-fight/auto/toggle', { enabled: !autoOn }, reopen('acts')) }, autoOn ? tx('Вкл.', 'On') : tx('Выкл.', 'Off'))),
        el('div', { class: 'row' },
          el('span', { class: 'small' }, el('b', { style: 'color:#e8b64c' }, tx('Билетов: ', 'Tickets: ') + num(r.boss_tickets)), ' ' + tx('Использовано сегодня: ', 'Used today: ') + (r.daily_auto_boss_count ?? '—') + '/' + (r.daily_auto_boss_cap ?? '—')),
          el('span', { class: 'spacer' }),
          el('button', { class: 'btn small buy-btn', onclick: () => confirmAct(tx('Билеты босса', 'Boss tickets'), tx('Купить билет за ◆' + buyPrice + '?', 'Buy a ticket for ◆' + buyPrice + '?'), '/api/boss-fight/auto/buy-tickets', null, reopen('acts')) }, tx('Купить', 'Buy') + ' ◆ ' + num(buyPrice))),
        el('div', { class: 'small muted' }, '👑 ' + tx('Премиум: +1 бесплатно в день', 'Premium: +1 free per day')),
        autoOn ? el('p', { class: 'small', style: 'color:#f0a53c;margin:8px 0 0' }, tx('Авторежим включён. Отключи его, чтобы сражаться вручную.', 'Auto mode is on. Turn it off to fight manually.')) : null));
      const recRewards = bossBracketRewards(cur);
      const recParts = [];
      if (recRewards.gold != null) recParts.push(el('span', { class: 'run-rw' }, lootIcon('gold'), num(recRewards.gold)));
      if (recRewards.rubies != null) recParts.push(el('span', { class: 'run-rw' }, lootIcon('rubies'), num(recRewards.rubies)));
      const fightRewardTxt = cur ? pick(cur, ['fight_reward_text', 'per_fight_reward_text', 'fight_reward']) : null;
      host.append(autopresetCard());
      host.append(scrCard(null,
        el('div', { class: 'row' },
          el('b', {}, '🏆 ' + tx('Пороги наград', 'Reward brackets')),
          el('span', { class: 'spacer' }),
          el('button', { class: 'btn small ghost', onclick: () => bossBracketsModal(r) }, tx('Все', 'All') + (br.length ? ' ' + br.length : '') + ' ›')),
        cur ? el('div', {},
          el('div', { class: 'row' }, el('span', { style: 'color:#e8b64c;font-weight:800' }, cur.name), el('span', { class: 'spacer' }), el('span', { class: 'small muted' }, nxt ? nxt.name : '')),
          bar(r.highest_damage - cur.min_damage, (nxt ? nxt.min_damage : cur.max_damage) - cur.min_damage, 'gold'),
          el('div', { class: 'row' }, el('span', { class: 'small muted' }, tx('Рекорд ', 'Record ') + num(r.highest_damage)), el('span', { class: 'spacer' }), el('span', { class: 'small muted' }, tx('Далее ', 'Next ') + (nxt ? num(nxt.min_damage) : '—')))) : null,
        el('div', { class: 'loot-row bd-top' },
          el('span', { class: 'loot-name', text: tx('За рекорд', 'For record') }), el('span', { class: 'spacer' }),
          ...recParts,
          (recRewards.gold != null || recRewards.rubies != null) ? el('button', { class: 'btn small ghost', onclick: () => bossBracketDetail(cur) }, '+ ' + tx('Ещё', 'More') + ' ›') : null),
        el('div', { class: 'loot-row' },
          el('span', { class: 'loot-name', text: tx('За бой', 'Per fight') }),
          typeof fightRewardTxt === 'string' && fightRewardTxt
            ? el('span', { class: 'small', text: fightRewardTxt })
            : el('span', { class: 'small', style: 'color:#b78bf0' }, '◆ +1 Arcstone · 🔮 +1 ' + tx('очко Восхождения', 'ascent point')))));
      const autoUntil = pick(r, ['auto_until', 'auto_expires_at', 'auto_boss_until', 'auto_active_until', 'autoEndsAt', 'auto_ends_at']);
      const autoRemain = pick(r, ['auto_remaining_seconds', 'auto_active_seconds']);
      const autoEndsAt = autoUntil != null ? (autoUntil > 1e12 ? autoUntil : autoUntil * 1000) : (autoRemain != null ? Date.now() + autoRemain * 1000 : null);
      const practiceBtn = el('button', { class: 'btn practice-btn', onclick: () => bossFightPost(tx('Бой с боссом', 'Boss fight'), tx('Тренировочный бой — без наград. Начать?', 'Practice fight — no rewards. Start?'), '/api/boss-fight/practice', r, true) },
        el('b', {}, tx('Тренировка', 'Practice')), el('div', { class: 'small muted' }, tx('Нет наград', 'No rewards')));
      if (autoOn) {
        host.append(el('div', { class: 'bottom-bar cols' },
          practiceBtn,
          el('div', { class: 'auto-active' },
            el('span', { class: 'ab-ic', text: '⟳' }),
            autoEndsAt ? el('span', { class: 'small' }, tx('Авторежим активен ', 'Auto active '), cdInline(autoEndsAt)) : el('span', { class: 'small' }, tx('Авторежим активен', 'Auto active')))));
        if (autoEndsAt) regActsTimer('boss-auto', autoEndsAt, async () => { const r2 = await L.get('/api/boss-fight/status', 0).catch(() => r0); draw(r2); });
      } else if (cooling) {
        const endAt = Date.now() + r.seconds_until_available * 1000;
        host.append(el('div', { class: 'bottom-bar cols' },
          practiceBtn,
          el('div', { class: 'auto-active' }, el('span', { class: 'small' }, tx('Следующий бой через ', 'Next fight in '), cdInline(endAt)))));
        regActsTimer('boss-cd', endAt, async () => { const r2 = await L.get('/api/boss-fight/status', 0).catch(() => r0); draw(r2); });
      } else {
        host.append(el('div', { class: 'bottom-bar cols' }, practiceBtn,
          el('button', { class: 'btn primary bb-fill', onclick: () => bossFightPost(tx('Бой с боссом', 'Boss fight'), tx('Начать бой с боссом?', 'Start boss fight?'), '/api/boss-fight/start', r, false) }, tx('Начать бой', 'Fight'))));
      }
    }
    modal(tx('Бой с боссом', 'Boss fight'), host);
    draw(r0);
  }

  /* ---------------- Босс гильдии: экран как в актуальной игре ---------------- */
  function guildRatingModal(rows) {
    modal(tx('Сегодняшний рейтинг', "Today's rating"),
      scrCard(null, ...(rows.length ? rows.map((row, i) => el('div', { class: 'rate-row' },
        el('span', { class: 'rate-place', text: '#' + (i + 1) }),
        el('span', { class: 'rate-name', text: ((row.tag ? '[' + row.tag + '] ' : '') + (row.name || '—')) }),
        el('span', { class: 'spacer' }),
        el('b', { class: 'rate-dmg', text: '⚑ ' + num(pick(row, ['damage', 'total_damage', 'today_damage'])) })))
        : [el('p', { class: 'small muted' }, tx('Данных пока нет.', 'No data yet.'))])));
  }
  function guildMembersModal(members, fighters) {
    modal(tx('Распределение урона', 'Damage spread'),
      scrCard(null, ...(members.length ? members.map((m) => el('div', { class: 'rate-row' },
        el('span', { class: 'rate-name', text: m.name || '—' }), el('span', { class: 'spacer' }),
        el('b', { class: 'rate-dmg', text: num(pick(m, ['damage', 'today_damage', 'total_damage'])) })))
        : [el('p', { class: 'small muted' }, tx('Бойцов сегодня: ', 'Fighters today: ') + (fighters != null ? num(fighters) : '—') + '. ' + tx('Список появится после боёв дня.', 'The list appears after today fights.'))])));
  }
  function guildRewardsModal(gb) {
    const rw = pick(gb, ['daily_rewards', 'rewards', 'today_rewards']) || {};
    const lines = Object.entries(rw).filter(([, v]) => v != null && typeof v !== 'object')
      .map(([k, v]) => line(cap(k), typeof v === 'number' ? num(v) : String(v)));
    modal(tx('Ежедневные награды', 'Daily rewards'),
      scrCard(null, ...(lines.length ? lines : [el('p', { class: 'small muted' }, tx('Награды за сегодняшний урон гильдии приходят по почте при ежедневном сбросе. Размер зависит от места гильдии в рейтинге дня.', 'Rewards for today guild damage arrive by mail at the daily reset. Size depends on the guild place in the daily rating.'))])));
  }
  function guildPastModal(gb) {
    const past = pick(gb, ['past_results', 'history', 'past']) || [];
    modal(tx('Прошлые результаты', 'Past results'),
      scrCard(null, ...(Array.isArray(past) && past.length ? past.map((p) => el('div', { class: 'rate-row' },
        el('span', { class: 'rate-name', text: num(pick(p, ['damage', 'total_damage'])) + (pick(p, ['place', 'rank']) != null ? ' · #' + pick(p, ['place', 'rank']) : '') }),
        el('span', { class: 'spacer' }),
        el('span', { class: 'small muted' }, String(pick(p, ['date', 'day', 'created_at']) || '—'))))
        : [el('p', { class: 'small muted' }, tx('Прошлые дни появятся здесь после сбросов.', 'Past days will appear here after resets.'))])));
  }
  function openGuildBoss() {
    const host = el('div', {});
    const retryCost = ((IA.data.systems || {}).guild_boss_retry || {}).cost ?? 15;
    async function draw() {
      let g = {};
      try { const r = await L.get('/api/guild', 0); g = r.guild || r || {}; } catch (e) { g = {}; }
      clear(host);
      const gb = pick(g, ['guild_boss', 'guildBoss', 'boss']) || {};
      const myDmg = pick(gb, ['my_damage', 'myDamage', 'personal_damage', 'my_today_damage', 'damage_today', 'today_damage']) ?? pick(g, ['my_guild_boss_damage']);
      const totalToday = pick(gb, ['guild_damage_today', 'total_damage_today', 'today_total_damage', 'guild_today_damage', 'total_today']);
      const fighters = pick(gb, ['fighters', 'participants', 'members_fought', 'fighters_count']) ?? pick(g, ['member_count', 'members_count']);
      const myRank = pick(gb, ['my_rank', 'my_place', 'rank', 'place']);
      const rating = pick(gb, ['rating', 'top_guilds', 'today_rating', 'leaderboard', 'top']) || [];
      const members = pick(gb, ['members', 'distribution', 'member_damage', 'top_members', 'members_damage']) || [];
      const attempted = pick(gb, ['attempted_today', 'fought_today', 'done_today', 'attacked_today']);
      const resetRaw = pick(gb, ['reset_at', 'resets_at', 'next_reset', 'reset_time', 'resetAt']);
      const resetAt = resetRaw != null ? (resetRaw > 1e12 ? resetRaw : resetRaw * 1000) : nextUtcMidnight();
      const myTag = g.tag || gb.my_tag;
      host.append(scrBannerSide({
        cls: 'violet', kicker: '⚑ ' + tx('Урон гильдии за сегодня', 'Guild damage today'),
        big: totalToday != null ? num(totalToday) : '—',
        sub: (myRank != null ? '#' + myRank + ' ' : '') + (myTag ? '[' + myTag + '] ' : '') + (fighters != null ? tx('Бойцов: ', 'Fighters: ') + num(fighters) : ''),
        artEmoji: '💀',
      }));
      host.append(scrCard(null,
        el('div', { class: 'row' }, el('b', {}, 'ⓘ ' + tx('Как это работает', 'How it works')), el('span', { class: 'spacer' }), el('span', { class: 'small', style: 'color:#7bc96f' }, '✓ ' + tx('Понятно', 'Got it'))),
        el('p', { class: 'small muted' }, tx('Сражайся раз в день: урон всех участников гильдии складывается. При ежедневном сбросе участники боя получают награды по почте.', 'Fight once a day: damage of all guild members adds up. At the daily reset, participants receive rewards by mail.'))));
      host.append(autopresetCard());
      const rateKids = (Array.isArray(rating) ? rating : []).slice(0, 3).map((row, i) => {
        const mine = myTag && row.tag === myTag;
        return el('div', { class: 'rate-row' + (mine ? ' me' : '') },
          el('span', { class: 'rate-place', text: '#' + (i + 1) }),
          el('span', { class: 'rate-name', text: ((row.tag ? '[' + row.tag + '] ' : '') + (row.name || '—')) }),
          el('span', { class: 'spacer' }),
          el('b', { class: 'rate-dmg', text: '⚑ ' + num(pick(row, ['damage', 'total_damage', 'today_damage'])) }));
      });
      host.append(scrCard(null,
        el('div', { class: 'row' }, el('b', {}, '📊 ' + tx('Сегодняшний рейтинг', "Today's rating")), el('span', { class: 'spacer' }),
          el('button', { class: 'btn small ghost', onclick: () => guildRatingModal(Array.isArray(rating) ? rating : []) }, tx('Все', 'All') + (Array.isArray(rating) && rating.length ? ' ' + rating.length : '') + ' ›')),
        ...(rateKids.length ? rateKids : [el('p', { class: 'small muted' }, tx('Рейтинг появится после первых боёв дня.', 'The rating appears after the first fights of the day.'))]),
        el('button', { class: 'link-row', onclick: () => guildMembersModal(Array.isArray(members) ? members : [], fighters) },
          el('span', {}, '👥 ' + tx('Распределение урона', 'Damage spread')), el('span', { class: 'spacer' }),
          el('span', { class: 'small muted' }, (fighters != null ? tx('Бойцов: ', 'Fighters: ') + num(fighters) : '') + ' ›'))));
      host.append(scrCard(null,
        el('button', { class: 'link-row', onclick: () => guildRewardsModal(gb) },
          el('span', {}, '🎁 ' + tx('Ежедневные награды', 'Daily rewards')), el('span', { class: 'spacer' }),
          el('span', { class: 'small muted' }, tx('По почте', 'By mail') + ' ›')),
        el('button', { class: 'link-row', onclick: () => guildPastModal(gb) },
          el('span', {}, '🗓 ' + tx('Прошлые результаты', 'Past results')), el('span', { class: 'spacer' }),
          el('span', { class: 'small muted' }, '3' + tx('д', 'd') + ' ›'))));
      const isRepeat = attempted === true;
      host.append(el('div', { class: 'bottom-bar' },
        el('div', { class: 'bb-tx' },
          isRepeat ? el('div', { class: 'small muted' }, tx('Повтор доступен раз в день. Наград за него нет, засчитывается только лучшая попытка.', 'Retry is available once a day. No rewards for it; only the best attempt counts.')) : null,
          el('div', { class: 'small' }, el('b', {}, tx('Твой урон: ', 'Your damage: ') + (myDmg != null ? num(myDmg) : '—'))),
          el('div', { class: 'small muted' }, tx('Сброс через ', 'Reset in '), cdInline(resetAt))),
        isRepeat
          ? el('button', { class: 'btn violet-btn', onclick: () => confirmAct(tx('Босс гильдии', 'Guild boss'), tx('Повторить бой с боссом гильдии за ◆' + retryCost + '?', 'Retry the guild boss fight for ◆' + retryCost + '?'), '/api/guild-boss/retry', null, reopen('acts')) }, tx('Повторить', 'Retry') + ' ◆ ' + num(retryCost))
          : actBtn(tx('Атаковать босса', 'Attack boss'), () => confirmAct(tx('Босс гильдии', 'Guild boss'), tx('Начать ежедневный бой с боссом гильдии?', 'Start the daily guild boss fight?'), '/api/guild-boss/start', null, reopen('acts')))));
      regActsTimer('guild-boss', resetAt, () => draw());
    }
    modal(tx('Босс гильдии', 'Guild boss'), host);
    draw();
  }

  /* ---------------- Рейд Разлома: экран как в актуальной игре ---------------- */
  function raidLootModal() {
    const rd = IA.ref.raidInfo(IA.data.systems);
    modal(tx('Рейд Разлома', 'Rift raid'),
      scrCard(tx('Тиры урона', 'Damage tiers'),
        ...rd.tiers.map((t) => scrRow(tx('Тир', 'Tier') + ' ' + t.tier, '×' + t.mult))),
      scrCard(tx('Баннеры отряда', 'Party banners'),
        ...rd.banners.map((b) => scrRow(cap(b.key.replace(/_/g, ' ')), Object.entries(b.mults).map(([k, v]) => cap(k) + ' ×' + v).join(' · '))),
        scrRow(tx('Полная пати', 'Full party'), tx('×', '×') + (rd.fullParty?.mult ?? '—') + ' · +' + (rd.fullParty?.extra_roll ?? '—') + ' ' + tx('ролл', 'roll'))),
      scrCard(null,
        scrRow(tx('Заходов в день', 'Runs per day'), num(rd.perDay)),
        scrRow(tx('Отряд', 'Party'), (rd.minMembers ?? '—') + '–' + (rd.maxMembers ?? '—')),
        scrRow(tx('Длительность удара', 'Strike duration'), (rd.strikeSec ?? '—') + 'с')),
      el('div', { class: 'note' }, tx('Поиск отряда, создание пати и сам бой Титана проходят в самой игре.', 'Matchmaking, party creation and the Titan fight itself happen in the game.')));
  }
  function raidPowerModal(power) {
    modal(tx('Твоя мощь', 'Your power'),
      scrCard(null,
        el('div', { class: 'scr-big', style: 'color:#b78bf0', text: power != null ? num(power) : '—' }),
        el('p', { class: 'small muted' }, tx('Мощь берётся из живого статуса рейда или снимка героя. Тир рейда подбирается под отряд и формацию.', 'Power comes from live raid status or the hero snapshot. Raid tier is picked for the party and formation.'))));
  }
  function raidHistoryModal() {
    modal(tx('История рейдов', 'Raid history'),
      scrCard(null, el('p', { class: 'small muted' }, tx('История забегов и бой Титана — в самой игре, в разделе рейдов.', 'Run history and the Titan fight are in the game, in the raids section.'))));
  }
  function openRaid() {
    const host = el('div', {});
    const rd = IA.ref.raidInfo(IA.data.systems);
    let runsLeft = rd.perDay;
    let power = null;
    function draw() {
      clear(host);
      const dia = runsLeft != null ? '◆ '.repeat(Math.max(0, Math.min(2, runsLeft))) : '';
      host.append(el('div', { class: 'row raid-top' },
        el('span', { class: 'scr-chip wide' }, dia + tx('Сегодня осталось ', 'Left today ') + num(runsLeft) + ' ' + tx('рейда', 'raids')),
        el('span', { class: 'spacer' }),
        el('button', { class: 'icon-btn raid-ib', onclick: raidHistoryModal, 'aria-label': tx('История', 'History') }, '↺'),
        el('button', { class: 'icon-btn raid-ib', onclick: raidLootModal, 'aria-label': tx('Награды', 'Loot') }, '📊'),
        el('button', { class: 'icon-btn raid-ib', onclick: raidLootModal, 'aria-label': tx('Тиры', 'Tiers') }, '⚙'),
        el('button', { class: 'icon-btn raid-ib', onclick: raidLootModal, 'aria-label': tx('Справка', 'Help') }, '?')));
      host.append(el('div', { class: 'scr-banner raid-banner' }, scrImg('images/bosses/rift-titan-1.webp'), el('div', { class: 'scr-ol raid-ol' })));
      host.append(el('div', { class: 'raid-cards' },
        el('button', { class: 'scr-card raid-card', onclick: () => raidPowerModal(power) },
          el('span', { class: 'rc-ic', text: '◆' }),
          el('span', { class: 'rc-tx' }, el('b', { text: power != null ? num(power) : '—' }), el('span', { class: 'small muted' }, tx('Твоя мощь', 'Your power'))),
          el('span', { class: 'rc-chev', text: '›' })),
        el('button', { class: 'scr-card raid-card', onclick: raidLootModal },
          el('span', { class: 'rc-ic' }, scrImg('images/raid/chest-closed.webp')),
          el('span', { class: 'rc-tx' }, el('b', {}, tx('1–4 награды', '1–4 rewards')), el('span', { class: 'small muted' }, tx('что может выпасть', 'possible loot'))),
          el('span', { class: 'rc-chev', text: '›' }))));
      host.append(el('button', { class: 'btn primary raid-find', onclick: raidLootModal },
        el('b', {}, tx('Найти рейд', 'Find raid')),
        el('div', { class: 'small raid-find-sub' }, tx('Быстрый рейд · отряд примерно через 5 мин', 'Quick raid · party in about 5 min'))));
      host.append(el('div', { class: 'raid-btns' },
        el('button', { class: 'btn', onclick: raidLootModal }, tx('Создать отряд', 'Create party')),
        el('button', { class: 'btn', onclick: raidLootModal }, tx('Открытые отряды', 'Open parties'))));
      host.append(el('p', { class: 'small muted' }, tx('Тиры урона: ', 'Damage tiers: ') + (rd.tiers.map((t) => 'T' + t.tier + ' ×' + t.mult).join(' · ') || '—') + ' · ' + tx('удар ', 'strike ') + (rd.strikeSec ?? '—') + 'с'));
    }
    modal(tx('Рейд Разлома', 'Rift raid'), host);
    (async () => {
      try {
        const st = await L.get('/api/raids/status', 0);
        runsLeft = pick(st, ['runs_left', 'remaining_today', 'today_left', 'raids_left', 'left']) ?? runsLeft;
        power = pick(st, ['power', 'my_power', 'total_power']);
      } catch (e) { /* статус рейда недоступен — справочные данные */ }
      const hero = IA.getJSON ? IA.getJSON('ia3:hero', null) : null;
      if (power == null && hero) power = pick(hero, ['power', 'total_power', 'dps']);
      draw();
    })();
  }
  /* карточка активности в стиле игрового листа: плитка-значок, точка состояния, крупный арт */
  /* Значки активностей — только оригинальные картинки игры (assets/game/ → CDN), без эмодзи и SVG */
  const ACT_IC = {
    tower: ['images/icons/stats/tower-damage.webp', 'images/tower/backgrounds/tower-1.webp'],
    dungeon: ['images/icons/achievements/dungeon-gate.webp', 'images/dungeon/dungeon-normal.webp'],
    boss: ['images/icons/stats/boss.webp', 'images/bosses/hydra.webp'],
    guild: ['images/icons/guildstone.webp', 'images/icons/achievements/guild-gift.webp'],
    quests: ['images/icons/achievements/book.webp'],
    pass: ['images/icons/achievements/star.webp', 'images/season_pass/star-chest.webp'],
    raid: ['images/bosses/rift-titan-1.webp', 'images/raid/lair.webp'],
    events: ['images/icons/achievements/calendar.webp'],
    season: ['images/icons/achievements/calendar.webp', 'images/season_pass/star-chest.webp'],
    shop: ['images/icons/arcstone.webp'],
    ascent: ['images/icons/arcstone-ascent.webp'],
    bad: [],
  };
  const actIc = (kind) => IA.gicon(ACT_IC[kind] || [], 'gicon');
  function actCard(title, sub, kind, onclick, state) {
    return el('button', { class: 'act ' + kind + (state ? ' ' + state : ''), onclick, disabled: !onclick },
      el('span', { class: 'act-dot', 'aria-hidden': 'true' }),
      el('b', { text: title }),
      el('span', { class: 'act-sub' }, el('span', { class: 'k-ic' }, actIc(kind)), (sub && typeof sub === 'object') ? sub : el('span', { text: sub })),
      el('span', { class: 'act-art', 'aria-hidden': 'true' }, actIc(kind)));
  }
  /* Живые таймеры активностей: тик раз в секунду обновляет элементы с data-at;
     завершённые кулдауны перерисовывают экран (реестр actsTimers). */
  const actsTimers = new Map();
  function cdChip(label, endAt, cls) {
    return el('span', { class: 'scr-chip cd' + (cls ? ' ' + cls : ''), dataset: { at: String(Math.round(endAt)) } },
      el('span', { class: 'cd-l', text: label }), ' ', el('span', { class: 'cd-v', text: fmtCountdown(endAt - Date.now()) }));
  }
  function cdInline(endAt, cls) {
    return el('span', { class: 'cd-t' + (cls ? ' ' + cls : ''), dataset: { at: String(Math.round(endAt)) } },
      el('span', { class: 'cd-v', text: fmtCountdown(endAt - Date.now()) }));
  }
  const pick = (o, names) => {
    if (!o || typeof o !== 'object') return undefined;
    for (const n of names) if (o[n] !== undefined && o[n] !== null) return o[n];
    return undefined;
  };
  function relTime(ts) {
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return tx('только что', 'just now');
    const m = Math.floor(s / 60);
    if (m < 60) return m + ' ' + tx('мин назад', 'min ago');
    const h = Math.floor(m / 60);
    if (h < 24) return h + ' ' + tx('ч назад', 'h ago');
    return Math.floor(h / 24) + ' ' + tx('д назад', 'd ago');
  }
  function relSpan(ts) {
    return el('span', { class: 'rel-time', dataset: { rel: String(Math.round(ts)) } },
      el('span', { class: 'rel-v', text: relTime(ts) }));
  }
  function nextUtcMidnight() {
    const d = new Date();
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0);
  }
  function refreshSheet() {
    try {
      if (actsSheetBody && typeof document.contains === 'function' && document.contains(actsSheetBody)) actsRenderImpl(actsSheetBody);
    } catch (e) { /* шторка закрыта */ }
  }
  function regActsTimer(key, endAt, refresh) { actsTimers.set(key, { endAt: Math.round(endAt), refresh }); }
  function fmtCountdown(ms) {
    let s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); const sec = s - m * 60;
    const p2 = (n) => String(n).padStart(2, '0');
    if (d > 0) return d + 'д ' + h + ':' + p2(m) + ':' + p2(sec);
    if (h > 0) return h + ':' + p2(m) + ':' + p2(sec);
    return m + ':' + p2(sec);
  }
  function actsTick() {
    document.querySelectorAll('[data-at],[data-rel]').forEach((n) => {
      if (n.dataset.rel) {
        const v = n.querySelector('.rel-v');
        if (v) v.textContent = relTime(+n.dataset.rel);
        return;
      }
      const at = +n.dataset.at;
      if (!at || isNaN(at)) return;
      const v = n.querySelector('.cd-v');
      if (!v) return;
      const left = at - Date.now();
      v.textContent = left > 0 ? fmtCountdown(left) : '0:00';
      if (n.classList && n.classList.toggle) n.classList.toggle('live', left > 0 && left <= 3600000);
    });
    actsTimers.forEach((rec, key) => {
      if (Date.now() >= rec.endAt) {
        actsTimers.delete(key);
        try { rec.refresh(); } catch (e) { /* экран уже закрыт */ }
      }
    });
  }
  const actsRenderImpl = async (root) => {
    if (!L.hasToken()) return needAccount(root);
    const PATHS = ['/api/tower/status', '/api/dungeon', '/api/boss-fight/status', '/api/season-pass'];
    let lastKey = null;
    const raw = {};
    /* Справочники Фазы 3 (только конфиг, ничего не отправляем): ежедневки с целями
       под ML, достижения по категориям, событийные баффы. */
    const OBJ_RU = {
      kill_any: 'Убить любых монстров', kill_frontier: 'Убить монстров на границе',
      salvage: 'Разобрать предметы', hatch_egg: 'Вылупить яйца питомцев',
      upgrade_item: 'Улучшить предметы', enter_dungeon: 'Сходить в подземелье',
      attack_solo_boss: 'Атаковать соло-босса', attack_guild_boss: 'Атаковать босса гильдии',
      tower_climb: 'Пройти этажи башни', tower_clear: 'Пройти этажи башни',
    };
    function refCards() {
      const sy = IA.data.systems || {};
      const RF = IA.ref;
      const wrap = el('div', {});
      /* --- ежедневные задания --- */
      let dailyMl = Math.max(1, IA.profile().ml || 1);
      const dailyHost = el('div', {});
      const drawDaily = () => {
        clear(dailyHost);
        const d = RF.dailyAt(sy, dailyMl);
        const tiersLine = d.tiers.map((t) => `${tx('Тир', 'Tier')} ${t.tier} ${cap(t.key)}: ML ${t.unlockMl}${t.unlocked ? '' : ' 🔒'}`).join(' · ');
        dailyHost.append(el('p', { class: 'small muted' }, `${tiersLine} · ${tx('слотов', 'slots')}: ${d.slots}`));
        dailyHost.append(el('table', { class: 'tbl' },
          el('thead', {}, el('tr', {}, el('th', {}, tx('Задание', 'Mission')), el('th', { class: 'num' }, tx('Лёгк.', 'Easy')), el('th', { class: 'num' }, tx('Сред.', 'Med')), el('th', { class: 'num' }, tx('Слож.', 'Hard')))),
          el('tbody', {}, d.families.map((f) => el('tr', { style: f.unlocked ? '' : 'opacity:.45' },
            el('td', { class: 'small' }, `${ru() && OBJ_RU[f.objective] ? OBJ_RU[f.objective] : cap(f.slug.replace(/_/g, ' '))}${f.unlocked ? '' : ` · ML ${f.unlockMl}`}`),
            [1, 2, 3].map((t) => el('td', { class: 'num' }, num(f.targets[t] ?? '—'))))))));
        dailyHost.append(el('p', { class: 'small' },
          `${tx('Награда за задание: ', 'Per-mission reward: ')}◆ ${d.rubies[1] ?? '—'}/${d.rubies[2] ?? '—'}/${d.rubies[3] ?? '—'} · arcstone ${d.arcstone[1] ?? '—'}/${d.arcstone[2] ?? '—'}/${d.arcstone[3] ?? '—'} · ${tx('яйца', 'eggs')} ${d.petEggs[1] ?? '—'}/${d.petEggs[2] ?? '—'}/${d.petEggs[3] ?? '—'}`,
          el('br', {}),
          tx(`Мгновенное выполнение: ${d.instant[1] ?? '—'}/${d.instant[2] ?? '—'}/${d.instant[3] ?? '—'} ◆ · реролл: ${d.reroll.free_per_day ?? '—'} бесплатно/день, дальше ${d.reroll.arcstone_cost ?? '—'} arcstone`,
            `Instant finish: ${d.instant[1] ?? '—'}/${d.instant[2] ?? '—'}/${d.instant[3] ?? '—'} ◆ · reroll: ${d.reroll.free_per_day ?? '—'} free/day, then ${d.reroll.arcstone_cost ?? '—'} arcstone`)));
      };
      drawDaily();
      const dailyCard = el('div', { class: 'card' },
        el('h3', {}, tx('Ежедневные задания', 'Daily missions')),
        el('div', { class: 'row' },
          el('label', { class: 'field' }, 'ML', el('input', { type: 'number', min: 1, value: dailyMl, style: 'width:80px', onchange: (e) => { dailyMl = Math.max(1, +e.target.value || 1); drawDaily(); } })),
          el('span', { class: 'muted small' }, tx('цели: ceil(base + coef×ML), с капом из конфига; рубины — скобка по ML', 'targets: ceil(base + coef×ML), capped per config; rubies by ML bracket'))),
        dailyHost);
      wrap.append(el('h4', { class: 'sect', text: tx('Справочники', 'Reference') }), dailyCard);
      /* --- достижения --- */
      const achCard = el('div', { class: 'card' }, el('h3', {}, tx('Достижения', 'Achievements')),
        el('p', { class: 'small muted' }, tx('Справочник по конфигу; живой прогресс отдаёт только сама игра. Очки: common 2 · uncommon 4 · rare 8 · epic 15 · legendary 30 · infernal 50.', 'Config reference; live progress is in the game itself. Points: common 2 · uncommon 4 · rare 8 · epic 15 · legendary 30 · infernal 50.')));
      for (const g of RF.achievementGroups(sy)) {
        const det = el('details', {}, el('summary', {}, `${cap(g.category)} · ${g.items.length} · max ${num(g.totalPoints)} ${tx('очк.', 'pts')}`));
        for (const it of g.items) {
          const nm = it.name[IA.lang] || it.name.en || it.slug;
          const ds = it.desc[IA.lang] || it.desc.en || '';
          det.append(el('div', { class: 'row' },
            el('span', { style: 'flex:1;min-width:180px' }, el('b', { text: nm }), el('span', { class: 'muted small' }, ` — ${ds}`)),
            tag(cap(it.rarity), 'plain'),
            el('span', { class: 'small muted num' }, it.tiers.map((t) => num(t.threshold)).join(' · '))));
        }
        achCard.append(det);
      }
      wrap.append(achCard);
      /* --- события --- */
      const ev = RF.eventInfo(sy);
      const evRow = el('div', { class: 'row' });
      ev.buffTypes.forEach((b) => evRow.append(tag(cap(b.replace(/_/g, ' ')))));
      wrap.append(el('div', { class: 'card' },
        el('h3', {}, tx('События: баффы', 'Events: buffs')),
        evRow,
        el('p', { class: 'small muted' }, tx(`Размер баффа в событиях: ${ev.minPct}–${ev.maxPct}%. Текущая тема: ${ev.themeKey || '—'}. Календарь и анонсы — в игре и официальных анонсах сезона.`, `Event buff size: ${ev.minPct}–${ev.maxPct}%. Current theme: ${ev.themeKey || '—'}. Calendar and announcements are in the game and official season posts.`))));
      /* --- башня --- */
      const tw = RF.towerInfo(sy);
      if (tw.enabled) {
        const samples = [10, 50, 100, 200, 500].map((f) => tx(`этаж ${f}`, `floor ${f}`) + ': ◆' + tw.rubiesAt(f)).join(' · ');
        const weakRow = el('div', { class: 'row' });
        tw.weaknesses.forEach((w) => weakRow.append(tag(cap(w))));
        wrap.append(el('div', { class: 'card' },
          el('h3', {}, tx('Башня', 'Tower')),
          el('p', { class: 'small' }, tx(`Открыта с ML ${tw.unlockLevel} · бой ${tw.fightSec} с · перерыв после смерти ${tw.deathCdMin} мин (пропуск ${tw.skipCost} ◆) · веха каждые ${tw.milestoneEvery} этажей: ${tw.milestone.pet_eggs ?? '—'} ${tx('яйцо', 'egg')}, предмет, руна, +${tw.milestone.bonus_rubies ?? '—'} ◆ и ×${tw.milestone.material_multiplier ?? '—'} материалов.`,
            `Unlocks at ML ${tw.unlockLevel} · fight ${tw.fightSec}s · death cooldown ${tw.deathCdMin} min (skip ${tw.skipCost} ◆) · milestone every ${tw.milestoneEvery} floors: ${tw.milestone.pet_eggs ?? '—'} egg, item, rune, +${tw.milestone.bonus_rubies ?? '—'} ◆ and ×${tw.milestone.material_multiplier ?? '—'} materials.`)),
          el('p', { class: 'small muted' }, `${tx('Рубины за этаж:', 'Rubies per floor:')} ${samples}`),
          el('p', { class: 'small muted' }, tx('Ротация слабостей этажей:', 'Floor weakness rotation:')),
          weakRow));
      }
      /* --- рейды --- */
      const rd = RF.raidInfo(sy);
      if (rd.enabled) {
        const tierRow = el('div', { class: 'row' });
        rd.tiers.forEach((t) => tierRow.append(tag(`${tx('Тир', 'Tier')} ${t.tier} ×${t.mult}`, 'plain')));
        const banRow = el('div', { class: 'row' });
        rd.banners.forEach((b) => banRow.append(tag(cap(b.key.replace(/_/g, ' ')) + ': ' + Object.entries(b.mults).map(([k, v]) => `${k} ×${v}`).join(', '))));
        wrap.append(el('div', { class: 'card' },
          el('h3', {}, tx('Рейды', 'Raids')),
          el('p', { class: 'small' }, tx(`${rd.perDay} захода в день · пати ${rd.minMembers}–${rd.maxMembers} · удар ${rd.strikeSec} с · формаций ${rd.formations} · полная пати: ×${rd.fullParty?.mult ?? '—'}.`,
            `${rd.perDay} runs/day · party ${rd.minMembers}–${rd.maxMembers} · strike ${rd.strikeSec}s · ${rd.formations} formations · full party: ×${rd.fullParty?.mult ?? '—'}.`)),
          tierRow,
          el('p', { class: 'small muted' }, tx('Баннеры:', 'Banners:')),
          banRow));
      }
      /* --- starbreaker --- */
      const sb = RF.starbreakerInfo(sy);
      if (sb.enabled) {
        const charmRow = el('div', { class: 'row' });
        sb.charms.forEach((c) => charmRow.append(tag(cap(c.replace(/_/g, ' ')))));
        wrap.append(el('div', { class: 'card' },
          el('h3', {}, 'Starbreaker'),
          el('p', { class: 'small' }, tx(`Гейт уровня ${sb.levelGate} · бой ${sb.fightSec} с · зарядов: старт ${sb.charges.at_start ?? '—'}, +1 каждые ${sb.charges.every_minutes ?? '—'} мин, кап ${sb.charges.cap ?? '—'} · повтор ${sb.retryCost ?? '—'} ◆ · метеоритов за удар: ${sb.meteoritesPerStrike ?? '—'}. Слабость элемента ×${sb.weakMult ?? '—'}; сопротивления: ${Object.entries(sb.strengths).map(([k, v]) => `${k} ×${v}`).join(' · ')}.`,
            `Level gate ${sb.levelGate} · fight ${sb.fightSec}s · charges: start ${sb.charges.at_start ?? '—'}, +1 every ${sb.charges.every_minutes ?? '—'} min, cap ${sb.charges.cap ?? '—'} · retry ${sb.retryCost ?? '—'} ◆ · meteorites per strike: ${sb.meteoritesPerStrike ?? '—'}. Element weakness ×${sb.weakMult ?? '—'}; strengths: ${Object.entries(sb.strengths).map(([k, v]) => `${k} ×${v}`).join(' · ')}.`)),
          el('table', { class: 'tbl' },
            el('thead', {}, el('tr', {}, el('th', {}, tx('Часть', 'Part')), el('th', { class: 'num' }, tx('Жизнь, %', 'Life %')), el('th', { class: 'num' }, tx('Сундук, %', 'Chest %')), el('th', {}, tx('Ломает', 'Breaker')))),
            el('tbody', {}, sb.parts.map((p) => el('tr', {},
              el('td', { class: 'small' }, cap(p.part)),
              el('td', { class: 'num' }, Math.round((p.lifeShare || 0) * 100)),
              el('td', { class: 'num' }, Math.round((p.chestShare || 0) * 100)),
              el('td', { class: 'small muted' }, cap(String(p.breaker).replace(/_/g, ' '))))))),
          el('p', { class: 'small muted' }, tx('Шармы:', 'Charms:')),
          charmRow));
      }
      return wrap;
    }
    async function build() {
    root.replaceChildren();
    /* секции как в игровом листе: СОЛО / ГРУППА / ЗАДАНИЯ И СОБЫТИЯ / ARCSTONE */
    const solo = el('div', { class: 'acts' });
    const group = el('div', { class: 'acts' });
    const tasks = el('div', { class: 'acts' });
    const arc = el('div', { class: 'acts c3' });
    /* как в игре: сверху широкий баннер сезона, секции — Соло/Группа/Задания/Arcstone */
    const openEvents = () => {
      const ev = IA.ref.eventInfo(IA.data.systems);
      const evRow = el('div', { class: 'row' });
      ev.buffTypes.forEach((b) => evRow.append(tag(cap(b.replace(/_/g, ' ')))));
      return modal(tx('События', 'Events'),
        line(tx('Календарь', 'Calendar'), tx('в игре', 'in game')),
        line(tx('Текущая тема', 'Current theme'), ev.themeKey || '—'),
        el('p', { class: 'small muted' }, tx(`Размеры событийных баффов: ${ev.minPct}–${ev.maxPct}%.`, `Event buff sizes: ${ev.minPct}–${ev.maxPct}%.`)),
        evRow,
        el('div', { class: 'note', text: tx('Анонсы событий публикуются в игре и в официальных анонсах Season 3.', 'Event announcements are published in the game and in official Season 3 announcements.') }));
    };
    const evInfo = IA.ref.eventInfo(IA.data.systems);
    const SEASON_NAME = { winter: [tx('Зимний фестиваль', 'Winter festival')], halloween: [tx('Хэллоуин', 'Halloween')], new_year: [tx('Новый год', 'New Year')], summer: [tx('Летний фестиваль', 'Summer festival')] };
    /* Баннер сезона как в игре: у зимнего фестиваля — зимний арт, чип снежков
       и обратный отсчёт до новогодней части из живого /api/winter/hub. */
    const winterBanner = () => {
      const subEl = el('div', { class: 'scr-sub', text: tx('Событийные баффы ' + evInfo.minPct + '–' + evInfo.maxPct + '%', 'Event buffs ' + evInfo.minPct + '–' + evInfo.maxPct + '%') });
      const snowEl = el('span', { class: 'tag snow-tag', text: '❄ —' });
      const ban = el('div', { class: 'scr-banner act-winter', onclick: () => openEvents() },
        scrImg('images/winter/hub-banner.webp'),
        el('div', { class: 'scr-ol' },
          el('div', { class: 'scr-title', text: tx('Зимний фестиваль', 'Winter Festival') }),
          subEl,
          el('div', { class: 'scr-chips' }, snowEl,
            el('span', { class: 'tag', text: tx('24ч офлайн-прогресс', '24h offline progress') }))));
      try {
        if (L.hasToken && L.hasToken()) {
          L.get('/api/winter/hub', 0).then((h) => {
            if (!h || !h.success) return;
            const bal = h.snowballs && h.snowballs.balance;
            if (bal != null) snowEl.textContent = '❄ ' + num(bal);
            const c = h.clock || {};
            const dates = c.dates || {};
            const leftTo = (iso) => {
              const ms = Date.parse(iso || '') - Date.now();
              if (!(ms > 0)) return '';
              const d = Math.floor(ms / 86400000);
              const hh = Math.floor(ms % 86400000 / 3600000);
              return d > 0 ? d + tx('д ', 'd ') + hh + tx('ч', 'h') : hh + tx('ч', 'h');
            };
            let sub = '';
            if (c.phase === 'christmas') sub = tx('Новогодняя часть через ', 'New Year part in ') + leftTo(dates.new_year_at);
            else if (c.phase === 'newyear' || c.phase === 'new_year') sub = tx('Новогодняя часть · снежки до 3 янв', 'New Year part · snowballs until Jan 3');
            else if (dates.closes_at) sub = tx('Осталось: ', 'Ends in ') + leftTo(dates.closes_at);
            if (sub) subEl.textContent = sub;
          }).catch(() => {});
        }
      } catch (e) { /* без токена баннер статичный */ }
      return ban;
    };
    const banner = evInfo.themeKey === 'winter' ? winterBanner() : (evInfo.themeKey ? actCard((SEASON_NAME[evInfo.themeKey] || [cap(evInfo.themeKey)])[0],
      tx(`Событийные баффы ${evInfo.minPct}–${evInfo.maxPct}%`, `Event buffs ${evInfo.minPct}–${evInfo.maxPct}%`), 'season', openEvents, 'info wide') : null);
    /* Магазин как в игре: вкладки Наборы / Arc Pass / Скины / Имена / Утилиты.
       Покупки в игре доступны только в мобильном приложении — здесь справочник. */
    const openShop = () => {
      const hs = IA.getJSON ? IA.getJSON('ia3:hero', null) : null;
      const host = el('div', {});
      const SHOP_TABS = [['packs', tx('Наборы', 'Packs')], ['pass', 'Arc Pass'], ['skins', tx('Скины', 'Skins')], ['names', tx('Имена', 'Names')], ['utils', tx('Утилиты', 'Utilities')]];
      let shopTab = 'packs';
      const PACKS = [
        { total: '170', base: '100 + 70', rubies: '+20' },
        { total: '935', base: '550 + 385', rubies: '+130' },
        { total: '2 040', base: '1 200 + 840', rubies: '+360' },
        { total: '5 100', base: '3 000 + 2 100', rubies: '+1 100' },
        { total: '14 450', base: '8 500 + 5 950', rubies: '+4 000' },
        { total: '34 000', base: '20 000 + 14 000', rubies: '+10 000', best: true },
      ];
      const drawShop = () => {
        clear(host);
        host.append(el('div', { class: 'scr-tabs' }, SHOP_TABS.map(([k, l]) =>
          el('button', { class: 'btn small' + (k === shopTab ? ' primary' : ''), onclick: () => { shopTab = k; drawShop(); } }, l))));
        if (shopTab === 'packs') {
          host.append(el('div', { class: 'scr-note' }, 'ⓘ ' + tx('Покупки доступны только в мобильном приложении.', 'Purchases are available in the mobile app only.')));
          const grid = el('div', { class: 'pack-grid' });
          for (const pk of PACKS) {
            grid.append(el('div', { class: 'pack' + (pk.best ? ' best' : '') },
              pk.best ? el('span', { class: 'best-tag' }, tx('Выгоднее всего', 'Best value')) : null,
              IA.gicon ? IA.gicon('images/icons/arcstone.webp', 'ico-img') : null,
              el('div', { class: 'amt', text: pk.total }),
              el('div', { class: 'base', text: pk.base }),
              el('div', { class: 'rub', text: '◆ ' + pk.rubies }),
              el('button', { class: 'btn small pbtn', disabled: true }, tx('Только на телефоне', 'Phone only'))));
          }
          host.append(el('h4', { text: 'ARCSTONE' }), grid,
            el('button', { class: 'btn', style: 'width:100%;margin-top:10px', onclick: () => IA.showPremium && IA.showPremium() }, '👑 ' + tx('Бонус Premium: +20% Arcstone ко всем покупкам!', 'Premium bonus: +20% Arcstone on all purchases!')),
            el('p', { class: 'small muted' }, tx('Данные наборов — из игры на момент проверки (декабрь 2025); покупка — в мобильном приложении. Всё в Магазине действует на весь аккаунт.', 'Pack data is from the game as checked (December 2025); buying happens in the mobile app. Shop items apply account-wide.')));
        } else if (shopTab === 'pass') {
          const sp = IA.data.systems.season_pass || {};
          const price = sp.premium_price != null ? num(sp.premium_price) : '3K';
          host.append(el('div', { class: 'pass-card' },
            el('div', { class: 'scr-title', text: 'Arc Pass · Season 3' }),
            el('p', { class: 'small', style: 'color:#e8b64c;margin:2px 0' }, tx('Откройте Arc Pass Премиум', 'Unlock Arc Pass Premium')),
            el('p', { class: 'small muted' }, tx('Одна покупка на весь сезон. Все награды Arc Pass Премиум за уже достигнутые уровни открываются сразу после покупки.', 'One purchase for the whole season. All Premium rewards for already-reached levels unlock right after purchase.')),
            el('div', { class: 'small' }, '✓ ' + tx('Все награды Arc Pass Премиум всех 30 уровней', 'All Premium rewards for all 30 levels')),
            el('div', { class: 'small' }, '✓ ' + tx('+2 дополнительных переброса ежедневных заданий в день', '+2 extra daily rerolls per day')),
            el('div', { class: 'small' }, '✓ ' + tx('20 эксклюзивных обликов снаряжения', '20 exclusive gear skins')),
            el('div', { class: 'small' }, '✓ ' + tx('Эксклюзивное украшение ника Arc Pass Премиум', 'Exclusive Arc Pass Premium name decoration')),
            el('button', { class: 'btn primary', disabled: true }, tx('Открыть', 'Unlock') + ' ◆ ' + price),
            el('button', { class: 'btn', disabled: true }, tx('Подарить', 'Gift') + ' ◆ ' + price),
            el('p', { class: 'small muted', style: 'text-align:center;margin-top:8px' }, tx('Покупка — в мобильном приложении / магазине игры.', 'Purchase happens in the mobile app / game shop.'))));
        } else {
          const notes = {
            skins: [tx('Скины снаряжения', 'Gear skins'), tx('Каталог наборов скинов (Void, Infernal и другие) продаётся за arcstone в мобильном приложении игры. Справочник сетов снаряжения — в «Прогрессе».', 'Skin set catalog (Void, Infernal and more) is sold for arcstone in the mobile app. Gear set reference is in Progress.')],
            names: [tx('Имена', 'Names'), tx('Наборы стилей имени и значков сезона продаются за arcstone в мобильном приложении игры.', 'Season name-style and badge bundles are sold for arcstone in the mobile app.')],
            utils: [tx('Утилиты', 'Utilities'), tx('Расширения хранилищ, сумок и пресетов открываются за arcstone в мобильном приложении игры.', 'Storage, bag and preset expansions unlock for arcstone in the mobile app.')],
          };
          const [tt, body] = notes[shopTab];
          host.append(scrCard(tt, el('p', { class: 'small muted' }, body)));
        }
      };
      drawShop();
      modal(tx('Магазин', 'Shop'),
        el('div', { class: 'row' }, el('b', {}, tx('Магазин', 'Shop')), el('span', { class: 'spacer' }), el('span', { class: 'small muted' }, '◆ ' + (hs && hs.arcstone != null ? num(hs.arcstone) : '—'))),
        host);
    };
    /* Восхождение как экран в игре: текущий тир, вехи и все тиры подъёма. */
    const openAscent = () => {
      const hs = IA.getJSON ? IA.getJSON('ia3:hero', null) : null;
      const asc = IA.ref.ascentAt(IA.data.systems, hs && hs.arcstone);
      const locked = !hs || hs.arcstone == null;
      const bonusShort = (b) => Object.entries(b || {}).map(([k, v]) => `${k.replace(/_pct$/, '')} +${v}%`).join(' · ');
      modal(tx('Восхождение', 'Ascent'),
        scrBanner('images/icons/arcstone-ascent.webp', tx('Восхождение', 'Ascent'), [
          asc.current ? tx(`Ваш тир ${asc.current.tier}`, `Your tier ${asc.current.tier}`) : tx('Тира пока нет', 'No tier yet'),
          '◆ ' + num(asc.balance),
        ], tx('Ежедневный буст за arcstone', 'Daily arcstone boost')),
        locked ? el('div', { class: 'scr-note' }, tx('Баланс arcstone появится после синхронизации аккаунта. Ниже — все тиры подъёма из конфига.', 'Your arcstone balance appears after account sync. All ascent tiers from config are below.')) : null,
        asc.current ? scrCard(tx('Сейчас', 'Now'),
          scrRow(tx('Бонусы тира', 'Tier bonuses'), bonusShort(asc.current.bonuses)),
          scrRow(tx('До следующего тира', 'To next tier'), asc.next ? '◆ ' + num(asc.toNext) + ' (' + num(asc.next.threshold) + ')' : tx('максимум', 'max tier'))) : null,
        scrCard(tx('Вехи arcstone', 'Arcstone milestones'),
          el('div', { class: 'row' }, asc.milestones.map((m) => tag(num(m), asc.balance >= m ? 'good' : 'plain'))),
          el('p', { class: 'small muted' }, `${tx('Перенос между сезонами', 'Season carryover')}: ${asc.carryoverPct ?? '—'}% · ${tx('сброс', 'reset')} ${asc.resetUtc || '—'} UTC`)),
        scrCard(tx('Все тиры подъёма', 'All ascent tiers'),
          asc.tiers.map((t) => el('div', { class: 'scr-row tier-row' + (asc.current && t.tier === asc.current.tier ? ' cur' : ''), style: asc.current && t.tier === asc.current.tier ? '' : (t.threshold > asc.balance ? 'opacity:.6' : '') },
            el('span', { class: 'scr-rl' }, tx(`Тир ${t.tier}`, `Tier ${t.tier}`)),
            el('span', { class: 'small muted' }, '◆' + num(t.threshold)),
            el('span', { class: 'spacer' }),
            el('span', { class: 'small' }, bonusShort(t.bonuses))))),
        scrBig(actBtn(tx('Открыть в «Прогрессе»', 'Open in Progress'), () => { closeActsSheet(); IA.activate('progress'); })));
    };
    /* плитки ряда Arcstone — до живой Arc Pass (порядок как в игре: Магазин / Восхождение / Arc Pass) */
    const heroSnap = IA.getJSON ? IA.getJSON('ia3:hero', null) : null;
    const ascNow = IA.ref.ascentAt(IA.data.systems, heroSnap && heroSnap.arcstone);
    arc.append(
      actCard(tx('Магазин', 'Shop'), heroSnap && heroSnap.arcstone != null ? '◆ ' + num(heroSnap.arcstone) : 'Arcstone', 'shop',
        () => openShop(), 'info'),
      actCard(tx('Восхождение', 'Ascent'), ascNow.current ? tx(`Тир ${ascNow.current.tier}`, `Tier ${ascNow.current.tier}`) : tx('Бонус за arcstone', 'Arcstone bonus'), 'ascent',
        () => openAscent(), 'info'));
    root.append(banner,
      el('h4', { class: 'sect', text: tx('Соло', 'Solo') }), solo,
      el('h4', { class: 'sect', text: tx('Группа', 'Group') }), group,
      el('h4', { class: 'sect', text: tx('Задания и события', 'Tasks & events') }), tasks,
      el('h4', { class: 'sect', text: 'Arcstone' }), arc);
    const add = async (grid, path, make) => {
      const slot = el('div', { class: 'act wait' }, el('span', { text: '…' }));
      grid.append(slot);
      try { const r = await L.get(path, 0); raw[path] = r; slot.replaceWith(make(r)); }
      catch (e) { slot.replaceWith(actCard(path.replace('/api/', ''), e.message, 'bad', null, 'bad')); }
    };
    const jobs = [
      add(solo, '/api/tower/status', (r) => {
        const b = r.boss || {};
        const ready = r.can_attempt !== false && !(r.seconds_until_retry > 0);
        let sub = tx('Этаж ', 'Floor ') + (b.floor ?? r.current_floor);
        if (r.seconds_until_retry > 0) {
          const endAt = Date.now() + r.seconds_until_retry * 1000;
          sub = cdChip('⏳', endAt);
          regActsTimer('sheet-tower', endAt, refreshSheet);
        }
        return actCard(tx('Башня', 'Tower'), sub, 'tower', () => openTower(r), ready ? 'ready' : 'wait');
      }),
      add(solo, '/api/dungeon', (r) => {
        const left = r.isDungeonOnCooldown ? r.dungeonCooldownExpirationTime - Date.now() / 1000 : 0;
        let state = tx('Готово', 'Ready');
        if (left > 0) {
          const endAt = r.dungeonCooldownExpirationTime * 1000;
          state = cdChip('⏳', endAt);
          regActsTimer('sheet-dungeon', endAt, refreshSheet);
        }
        return actCard(tx('Подземелье', 'Dungeon'), state, 'dungeon', () => openDungeon(r), left > 0 ? 'wait' : 'ready');
      }),
      add(solo, '/api/boss-fight/status', (r) => {
        const cooling = r.seconds_until_available > 0;
        const ready = !cooling && r.can_fight !== false;
        let state = tx('Готово', 'Ready');
        if (cooling) {
          const endAt = Date.now() + r.seconds_until_available * 1000;
          state = cdChip('⏳', endAt);
          regActsTimer('sheet-boss', endAt, refreshSheet);
        }
        return actCard(tx('Бой с боссом', 'Boss fight'), state, 'boss', () => openBoss(r), ready ? 'ready' : 'wait');
      }),
      add(arc, '/api/season-pass', (r) => {
        const p = r.pass || {};
        const claim = p.claimable_count > 0;
        return actCard('Arc Pass', tx('Уровень ', 'Level ') + p.level + (p.claimable_count ? ' · ' + tx('наград: ', 'rewards: ') + p.claimable_count : ''), 'pass', () => modal('Arc Pass',
          scrBanner('images/season_pass/star-chest.webp', 'Arc Pass', [
            `${tx('Уровень', 'Level')} ${p.level}/${p.levels}`,
            'Premium: ' + (p.premium ? tx('есть', 'yes') : tx('нет', 'no')),
          ], tx('Пропуск сезона', 'Season pass')),
          scrCard(null,
            bar(p.points_into_level, p.points_per_level, 'teal', num(p.points_into_level) + '/' + num(p.points_per_level)),
            scrRow(tx('Очков всего', 'Total points'), num(p.points)),
            scrRow('Premium', p.premium ? tx('есть', 'yes') : tx('нет', 'no'))),
          claim ? scrBig(actBtn(tx('Забрать награды', 'Claim rewards') + ' (' + p.claimable_count + ')', () => confirmAct('Arc Pass', tx('Забрать все доступные награды пропуска?', 'Claim all available pass rewards?'),
            '/api/season-pass/claim-all', null, reopen('acts')))) : null), claim ? 'ready' : null);
      }),
    ];
    solo.append(actCard(tx('Босс гильдии', 'Guild boss'), tx('Атаковать', 'Attack'), 'guild', () => openGuildBoss()));
    /* ГРУППА — Рейд Разлома: экран как в игре, статус тянется из /api/raids/status */
    group.append(actCard(tx('Рейд Разлома', 'Rift raid'), tx('Кооперативный Титан · 2 раза в день', 'Co-op Titan · 2/day'), 'raid', () => openRaid(), 'info wide'));
    tasks.append(actCard(tx('Задания', 'Goals'), tx('Ежедневные / Еженедельные', 'Daily / Weekly'), 'quests', () => { closeActsSheet(); IA.activate('progress'); }, 'info'));
    tasks.append(actCard(tx('События', 'Events'), tx('Предстоящие события', 'Upcoming events'), 'events', openEvents, 'info'));
    await Promise.all(jobs);
    root.append(refCards());
    lastKey = L.key(PATHS.map((p) => raw[p] || null));
    }
    await build();
  };
  IA.registerView('acts', actsRenderImpl);
  /* Один глобальный тик для всех таймеров активностей, если есть живые элементы. */
  const actsTickTimer = setInterval(() => { if (document.querySelector('[data-at],[data-rel]') || actsTimers.size) actsTick(); }, 1000);
  if (actsTickTimer && actsTickTimer.unref) actsTickTimer.unref();

  /* Всплывающая шторка «Активности» — как в игре: поверх текущего экрана,
     закрывается крестиком, кликом по фону или Escape. Повторное открытие
     при открытой шторке перерисовывает её содержимое (после действий). */
  let actsSheetWrap = null;
  let actsSheetBody = null;
  let actsKeyHandler = null;
  function closeActsSheet() {
    if (actsSheetWrap) { actsSheetWrap.remove(); actsSheetWrap = null; actsSheetBody = null; }
    if (actsKeyHandler) { removeEventListener('keydown', actsKeyHandler); actsKeyHandler = null; }
    document.querySelector('button[data-section="acts"]')?.classList.remove('active');
  }
  IA.closeActsSheet = closeActsSheet;
  IA.openActsSheet = async () => {
    if (actsSheetWrap) { clear(actsSheetBody); await actsRenderImpl(actsSheetBody); return; }
    actsSheetBody = el('div', { class: 'acts-sheet-body' });
    actsKeyHandler = (e) => { if (e.key === 'Escape') closeActsSheet(); };
    actsSheetWrap = el('div', { class: 'acts-sheet-wrap', onclick: (e) => { if (e.target === actsSheetWrap) closeActsSheet(); } },
      el('div', { class: 'acts-sheet', role: 'dialog', 'aria-label': tx('Активности', 'Activities') },
        el('div', { class: 'acts-sheet-head' },
          el('span', { class: 'acts-sheet-grab', 'aria-hidden': 'true' }),
          el('b', {}, tx('Активности', 'Activities')),
          el('button', { class: 'icon-btn', onclick: () => closeActsSheet(), 'aria-label': t('common.close') }, '✕')),
        actsSheetBody));
    document.body.append(actsSheetWrap);
    document.querySelector('button[data-section="acts"]')?.classList.add('active');
    addEventListener('keydown', actsKeyHandler);
    await actsRenderImpl(actsSheetBody);
  };

})();
