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
    const src = L.img(path);
    const fb = () => box.replaceChildren(el('span', { class: 'art-fb', text: (fallback || '?').slice(0, 2) }));
    if (!src) fb(); else box.append(el('img', { src, alt: '', loading: 'lazy', onerror: fb }));
    return box;
  }
  const bar = (value, max, kind, label) => el('div', { class: 'gbar ' + kind },
    el('i', { style: 'width:' + (max > 0 ? Math.min(100, value / max * 100) : 0) + '%' }),
    label != null ? el('span', { text: label }) : null);
  const tag = (text, kind) => el('span', { class: 'gtag' + (kind ? ' ' + kind : ''), text });
  const line = (k, v, cls) => el('div', { class: 'gline' }, el('span', { class: 'muted', text: k }), el('b', { class: cls || null, text: v }));
  const card = (...kids) => el('div', { class: 'card' }, ...kids);

  function needAccount(root) {
    root.append(card(
      el('h3', { text: tx('Подключите аккаунт', 'Link your account') }),
      el('p', { class: 'muted', text: tx('Этот экран показывает ваши игровые данные из официального API.', 'This screen shows your game data from the official API.') }),
      el('button', { class: 'btn primary', onclick: () => IA.activate('account') }, tx('Подключить', 'Link'))));
  }
  // общий каркас живого экрана: загрузка, ошибка, кнопка «обновить»
  function liveView(name, paths, draw, every) {
    IA.registerView(name, async (root) => {
      if (!L.hasToken()) return needAccount(root);
      const body = el('div', { class: 'live' });
      root.append(body);
      const load = async (maxAge) => {
        try {
          const data = await Promise.all(paths.map((p) => (p === '/api/dashboard' ? L.dashboard(maxAge) : L.get(p, maxAge))));
          const next = el('div', {});
          draw(next, ...data);
          next.append(el('button', { class: 'btn small refresh', onclick: () => load(0) }, '⟳ ' + tx('Обновить', 'Refresh')));
          body.replaceChildren(next);
        } catch (e) {
          body.replaceChildren(card(el('div', { class: 'note bad', text: e.message }),
            el('button', { class: 'btn', onclick: () => load(0) }, tx('Повторить', 'Retry'))));
        }
      };
      await load();
      if (every) {
        const timer = setInterval(() => {
          if (!body.isConnected) return clearInterval(timer);
          if (!document.hidden) load(every / 2);
        }, every);
      }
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
    root.append(doll(d.characterEquippedItems || []),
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
      el('div', { class: 'pets' }, rest.map(petCard)));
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
    if (g.announcement) root.append(card(el('div', { class: 'announce', text: g.announcement })));
    root.append(
      card(el('h3', { text: (g.tag ? '[' + g.tag + '] ' : '') + g.name }),
        el('div', { class: 'row' }, el('span', { class: 'big', text: tx('Уровень ', 'Level ') + g.level }), tag(g.member_count + '/' + g.max_members)),
        el('h4', { text: tx('Следующий уровень: ', 'Next level: ') + (g.level + 1) }),
        need(tx('Золото', 'Gold'), g.gold_pool, nx.gold, 'gold'),
        need(tx('Рубины', 'Rubies'), g.ruby_pool, nx.rubies, 'ruby'),
        need(tx('Камни гильдии', 'Guildstones'), g.guildstone_pool, nx.guildstone, 'violet')),
      card(el('h4', { text: tx('Ваши бонусы гильдии', 'Your guild bonuses') }),
        boost.remaining_seconds > 0 ? tag('⚡ +' + Math.round((boost.multiplier - 1) * 100) + '% · ' + dur(boost.remaining_seconds), 'teal') : null,
        GB.filter(([k]) => +b[k]).map(([k, r_, e]) => line(tx(r_, e), '+' + pct(Math.round(b[k] * 100) / 100), 'good-t'))),
      card(el('h4', { text: tx('Ваш вклад', 'Your donations') }),
        line(tx('Золото', 'Gold'), num(g.my_gold_donated)), line(tx('Рубины', 'Rubies'), num(g.my_rubies_donated)),
        line('Arcstone', num(g.my_arcstone_donated)), line(tx('Камни гильдии', 'Guildstones'), num(g.my_guildstone_earned))));
  });

  /* ------------------------------ Активности ------------------------------ */
  function dungeonRun(r, left) {
    const kinds = (r.kinds || []).filter((k) => !k.locked);
    const sel = el('select', {}, kinds.map((k) => el('option', { value: k.key, text: cap(k.key) })));
    return el('div', {}, el('label', { class: 'field' }, tx('Подземелье', 'Kind'), sel),
      el('div', { class: 'row' }, [['30min', '30' + tx('м', 'm'), false], ['2hr', '2' + tx('ч', 'h'), r.is2hrDungeonLocked], ['8hr', '8' + tx('ч', 'h'), r.is8hrDungeonLocked]].map(([k, l, locked]) =>
        actBtn(tx('Пойти на ', 'Run ') + l, () => confirmAct(tx('Подземелье', 'Dungeon'), tx('Отправиться в поход на ', 'Start a run for ') + l + '?',
          '/api/dungeon/go/' + k, sel.value ? { kind: sel.value } : null, reopen('acts')), locked || left > 0))));
  }
  /* карточка активности в стиле игрового листа: плитка-значок, точка состояния, крупный арт */
  const ACT_ICON = {
    tower: '<path d="M5 21V8h2V5h2v3h2V5h2v3h2V5h2v3h2v13H5zm5-8h4v3h-4v-3z"/>',
    dungeon: '<path d="M4 21V11a8 8 0 0 1 16 0v10h-4v-6a4 4 0 0 0-8 0v6H4zm6-7h4v7h-4v-7z"/>',
    boss: '<path d="M12 2c1.52 0 2.9.8 3.7 2.1l.81.1.5-.8A6.99 6.99 0 0 1 21 10c0 1.3-.4 2.5-1 3.6l1.6 2.2-2.4.5-.9 1.6-2.7-.7A7 7 0 0 1 12 22a7 7 0 0 1-3.6-4.8l-2.7.7-.9-1.6-2.4-.5L4 13.6A6.99 6.99 0 0 1 7.7 3.4l.5.8.81-.1C9.1 2.8 10.48 2 12 2zm-2.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/>',
    guild: '<path d="M12 2a8 8 0 0 0-8 8v4a3 3 0 0 0 2 2.8V19a2 2 0 0 0 2 2h1v-2h2v2h2v-2h2v2h1a2 2 0 0 0 2-2v-2.2A3 3 0 0 0 20 14v-4a8 8 0 0 0-8-8zM9 12a1.7 1.7 0 1 1 0 3.4A1.7 1.7 0 0 1 9 12zm6 0a1.7 1.7 0 1 1 0 3.4A1.7 1.7 0 0 1 15 12zm-3 4.5-1.5-2h3L12 16.5z"/>',
    quests: '<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2 4v2h7V7H8zm0 4v2h7v-2H8zm0 4v2h4v-2H8z"/>',
    pass: '<path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.55 1.1 6.45L12 17.4l-5.8 3.0 1.1-6.45L2.6 9.35l6.5-.95L12 2.5z"/>',
    raid: '<path d="M12 2l7 3v6c0 5-3 8.5-7 10-4-1.5-7-5-7-10V5l7-3zm0 4.2L8 8v3.7c0 2.71.64.54 2.93 2.3H12V8.2zM14 14v1.8h1.07c2.29-1.762.93-4.632.93-7.3V8L14 6.2V14z"/>',
    events: '<path d="M72h2v2h2V2h2v2h2V2h2v2h2V2h2v2h1a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1V2zm-16v6h18V8H6zm0 8v6h6v-6H6zm80v2h2v-2h-2zm40v2h2v-2h-2zm-44v2h2v-2H10zm40v2h2v-2h-2z"/>',
    bad: '<path d="M12214.2.1-12L27.821.1H12zM118.5h2v6h-2v-6zm07.5h2v2h-2v-2z"/>',
  };
  /* значки статов: рисованные силуэты вместо системных эмодзи (по ключу-эмодзи из cell) */
  const STAT_SVG = {
    '\u2694': '<path d="M212h2v6.2l1.233.9-2.214V9H21V2h2v5.1h1.4V2zM818l2.42.5.6-2.4L5.414.2 313l1.4 1.4z"/>',
    '\ud83d\udc3e': '<circle cx="6.5" cy="9" r="2.4"/><circle cx="11" cy="6.4" r="2.4"/><circle cx="16" cy="8" r="2.4"/><path d="M1213c-2.4 0-6.6 2.6-6.65.9 022.5 1.64.21.74.2 2.30 4.4-1.75.7-8.60-8-8.6C6 7.38.9 5.71.2 5.7A4.54.5 0 016 8.1c01.4.82.6.82.6C6.86 6.68.95.28.95.2A4.54.5 0 011213z"/>',
    '\ud83c\udf35': '<path d="M122c1.2 3.4.6 5.6-1.4 7.6.9-.31.9-1.41.9-2.4-2.21.2-43.3-54.9C8.2117.213 122zm-8.33.6c1.81.83.31.34.8 1.1 1.22.43.5 5.7.5 7.5 02.7-1.64.6-4.34.6-2.60-4.7-2.3-6.5-5.3-1.6-1-2.5-2.4-2.9-4-1.3-2.6-.6-5.7 1.4-8.1zm12.74.4c1.51.5 2.62.23.5 4.71.91.43.3 4.5.3 7.60 2.4-1.94.7-4.94.7-6.8-1.4-2-3.3-3.3-5.5-3.8-1.7-1.3-2.7-3.3-3-5.7-1.2-2.6-.3-5.6 1.6-7.8z"/>',
    '\ud83c\udfaf': '<circle cx="12" cy="12" r="9.2"/><circle cx="12" cy="12" r="5.8"/><circle cx="12" cy="12" r="2.4"/>',
    '\ud83d\udca5': '<path d="M122l1.84.9 1.2-3.2 1.33.6-.83.1-1.14.9 3.41.2-3.63.6.63.5 1.61.3-3.12.3-1.11 3.2-1.8-4.9-1.74.5-1.13.6.74-3.6-3.62.1 3.3-3.2-1.6-1.43.5-1.6 3.61.9z"/>',
    '\u2728': '<path d="M122l1.64.2-1.65.3-1.6-.3zM126l1.33.1-1.34.3-1.3-.3zM1210l1.74.4-1.75.4-1.7-.4zM1214l1.33.1-1.34.3-1.3-.3zM1218l1.53.1-1.54.3-1.5-.3z"/>',
    '\u26a1': '<path d="M131L514h5l-28 9-1.4-6L17 8h-5l1-7z"/>',
    '\ud83c\udf00': '<path d="M18.58.5A8.58.5 0 0010 9a8.58.5 0 007.777.5A6.66.6 0 011814.6 6.66 0 0111.36 13.2 6.66.6 0 014.66 19.9 6.66.6 0 011226.56 6.66 0 0118.66 20a6.66.6 0 014.67-4.67A6.66.6 0 01131.9 6.66 0 0118.58.5z" transform="scale(.75) translate(44)"/>',
    '\ud83d\udd0d': '<path d="M10.52A7.57.5 0 1017.19 12h-2.05a5.55.5 0 11-1.37-3.66L127.554.55h-2.1L13.58.34A5.55.5 0 018.459.95H6.4A7.57.5 0 0110.52zM411.5h5.5V14H4v-2.5z"/>',
    '\u2764\ufe0f': '<path d="M1220.6l-1.3-1.2C5.414.916110.413.21212 1.2c1.5-.73.2-1.27.4z"/>',
    '\ud83d\udee1': '<path d="M122l73v6c04.8-38.4-710.5-710.5S515.8516122z"/>',
    '\ud83e\uddf1': '<path d="M45h13v4H4V5zm06h6v4H4v-4zm86h8v4h-8v-4zM417h16v2H4v-2z"/>',
    '\ud83d\udca8': '<path d="M183a77 0 01-9.56.5l-2.33A4.54.5 0 0010.513a4.54.5 0 00-4.43.7L3.814.6A77 0 01143a77 0 01-9.56.5l-2.33A4.54.5 0 0010.513a4.54.5 0 00-4.43.7L3.814.6z" transform="translate(3 -1) scale(.85)"/>',
    '\ud83d\udd30': '<path d="M124C9.86.87.65 124 148.8c1.41 1.4.8 1.5z" transform="rotate(45 12 12)"/><path d="M124C9.86.87.65 124 148.8c1.41 1.4.8 1.5z" transform="rotate(-45 12 12)"/><circle cx="12" cy="12" r="1.6"/>',
    '\ud83d\udc9a': '<path d="M1220.6l-1.3-1.2C5.414.916110.413.21212 1.2c1.5-.73.2-1.27.4z"/>',
    '\u2620\ufe0f': '<path d="M122a88 0 0 0-88v4.5A3.53.5 0 006.614H7.4V17a22 0 0022h1.1v-2h1v2H13v-2h1.1a22 0 002-2v-3h.8A3.53.5 0 002016.5V10a88 0 0 0-8-8zM912.2a1.81.8 0 110 3.6 1.81.8 0 010-3.6zm60a1.81.8 0 110 3.6 1.81.8 0 010-3.6zm-34.4L10.617h2.8L1215.8z"/>',
    '\ud83d\udcc8': '<path d="M416l5-53.63.5L119.51212l3-3.5L1914h1.5L147.518 214.5v2H4v-2z"/>',
    '\ud83d\udcb0': '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M59.5c.51.731.62.71.734.74.41.4 1.1.8 1.3.9.3.3 2.2.62.7.63.40 1.7-.23-3.6-.23-6-.3-2.5-1.3-4.4-3-5.3.2 2.4-.4 4.7-1.6 6.6-.4.6-1.5 1.1-2.2 1.3z" opacity=".85"/><ellipse cx="12" cy="16.5" rx="8" ry="3.2"/><path d="M419.4c.5.81.41.81.63.9.4.4 1.1.7 1.4.8.3.32.1.52.7.53.40 1.8-.2-4.1-.2-6.6-.3-2.7-1.4-4.8-3.2-5.8.22.7-.45.1-1.77.2-.5.7-1.61.2-2.41.4z" opacity=".85"/>',
    '\ud83d\udce6': '<path d="M56.5C554.66.84 10.84h14C24.84 20.6618.66 14.66 14.5A4.54.5 0 0010.119H8.5A4.54.5 0 00519.46.5 0 0156.5zM1214.5v5h-1.5v-6h1.5zm1.50v6h-1.5v-5h1.5z"/>',
    '\ud83e\udea8': '<path d="M123l53.53 1.5L16.521H7.5l-4-2.5L67.553 123z"/>',
    '\ud83d\udd2e': '<path d="M122.5l2.44.9.52.9-.61.8-1.8.1-1.9-.8-1.8-.1-.6-.8.5-.9zM1210.5l1.32.3.41.3-.21.3-.9.1-1-.3-.9-.1-.2-.3.4-.3zm-4.54.5a4.54.5 0 1090 0 4.54.5 0 10-90 0zm1050a5.55.5 0 10110 0 5.55.5 0 10-11 0z"/>',
    '\ud83d\udc8e': '<path d="M79h10l34-87-812-812-8-7z"/>',
  };
  const statIc = (emoji) => STAT_SVG[emoji]
    ? '<svg viewBox="0 0 2424" fill="currentColor" aria-hidden="true">' + STAT_SVG[emoji] + '</svg>'
    : emoji;
  const actIc = (kind) => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + (ACT_ICON[kind] || ACT_ICON.events) + '</svg>';
  function actCard(title, sub, kind, onclick, state) {
    return el('button', { class: 'act ' + kind + (state ? ' ' + state : ''), onclick },
      el('span', { class: 'act-dot', 'aria-hidden': 'true' }),
      el('b', { text: title }),
      el('span', { class: 'act-sub' }, el('span', { class: 'k-ic', html: actIc(kind) }), el('span', { text: sub })),
      el('span', { class: 'act-art', 'aria-hidden': 'true', html: actIc(kind) }));
  }
  IA.registerView('acts', async (root) => {
    if (!L.hasToken()) return needAccount(root);
    /* секции как в игровом листе: СОЛО / ГРУППА / ЗАДАНИЯ И СОБЫТИЯ / ARCSTONE */
    const solo = el('div', { class: 'acts' });
    const group = el('div', { class: 'acts' });
    const tasks = el('div', { class: 'acts' });
    const arc = el('div', { class: 'acts' });
    root.append(
      el('h4', { class: 'sect', text: tx('Соло', 'Solo') }), solo,
      el('h4', { class: 'sect', text: tx('Группа', 'Group') }), group,
      el('h4', { class: 'sect', text: tx('Задания и события', 'Tasks & events') }), tasks,
      el('h4', { class: 'sect', text: 'Arcstone' }), arc);
    const add = async (grid, path, make) => {
      const slot = el('div', { class: 'act wait' }, el('span', { text: '…' }));
      grid.append(slot);
      try { slot.replaceWith(make(await L.get(path))); }
      catch (e) { slot.replaceWith(actCard(path.replace('/api/', ''), e.message, 'bad', null, 'bad')); }
    };
    const jobs = [
      add(solo, '/api/tower/status', (r) => {
        const b = r.boss || {};
        const ready = r.can_attempt !== false && !(r.seconds_until_retry > 0);
        return actCard(tx('Башня', 'Tower'), tx('Этаж ', 'Floor ') + (b.floor ?? r.current_floor), 'tower', () => modal(tx('Башня', 'Tower'),
          el('div', { class: 'mon-art' }, art(b.image, b.name)),
          line(tx('Этаж', 'Floor'), String(b.floor)), line(tx('Босс', 'Boss'), b.name || '—'), line('HP', num(b.hp)),
          line(tx('Слаб к', 'Weak to'), elem(b.weakness)), line(tx('Рекорд', 'Best floor'), String(r.highest_floor)),
          el('h4', { text: tx('Награды этажа', 'Floor rewards') }),
          line(tx('Золото', 'Gold'), '+' + num(b.rewards && b.rewards.gold)), line(tx('Рубины', 'Rubies'), '+' + num(b.rewards && b.rewards.rubies)),
          line(tx('Яйца питомцев', 'Pet eggs'), '+' + num(b.rewards && b.rewards.pet_eggs)),
          r.seconds_until_retry > 0 ? line(tx('Повтор через', 'Retry in'), dur(r.seconds_until_retry)) : null,
          actBtn(tx('Штурмовать этаж', 'Attempt floor'), () => confirmAct(tx('Башня', 'Tower'), tx('Начать бой на этаже ', 'Fight floor ') + b.floor + '?',
            '/api/tower/attempt', null, reopen('acts')), !ready)), ready ? 'ready' : 'wait');
      }),
      add(solo, '/api/dungeon', (r) => {
        const left = r.isDungeonOnCooldown ? r.dungeonCooldownExpirationTime - Date.now() / 1000 : 0;
        const state = left > 0 ? '⏳ ' + dur(left) : tx('Готово', 'Ready');
        return actCard(tx('Подземелье', 'Dungeon'), state, 'dungeon', () => modal(tx('Подземелье', 'Dungeon'),
          line(tx('Состояние', 'State'), state), line(tx('Билеты', 'Tickets'), num(r.dungeon_tickets)),
          line(tx('Автоподземелье', 'Auto dungeon'), r.auto_dungeon_enabled ? tx('вкл', 'on') : tx('выкл', 'off')),
          line(tx('Сегодня', 'Today'), (r.daily_auto_dungeon_count ?? '—') + '/' + (r.daily_auto_dungeon_cap ?? '—')),
          el('h4', { text: tx('Золото за поход', 'Gold per run') }),
          [['30min', '30 ' + tx('мин', 'min')], ['2hr', '2 ' + tx('ч', 'h')], ['8hr', '8 ' + tx('ч', 'h')]].map(([k, l]) =>
            line(l, num(r['dungeonPossibleGoldMin' + k]) + '–' + num(r['dungeonPossibleGoldMax' + k]))),
          dungeonRun(r, left)), left > 0 ? 'wait' : 'ready');
      }),
      add(solo, '/api/boss-fight/status', (r) => {
        const cooling = r.seconds_until_available > 0;
        const state = cooling ? '⏳ ' + dur(r.seconds_until_available) : tx('Готово', 'Ready');
        const ready = !cooling && r.can_fight !== false;
        const br = r.brackets || [];
        const cur = br.find((x) => r.highest_damage >= x.min_damage && r.highest_damage <= x.max_damage);
        return actCard(tx('Бой с боссом', 'Boss fight'), state, 'boss', () => modal(tx('Бой с боссом', 'Boss fight'),
          line(tx('Лучший урон', 'Best damage'), num(r.highest_damage)), line(tx('Боёв', 'Fights'), num(r.total_fights)),
          line(tx('Билеты', 'Tickets'), num(r.boss_tickets)), line(tx('Автобой', 'Auto boss'), r.auto_boss_enabled ? tx('вкл', 'on') : tx('выкл', 'off')),
          line(tx('Сегодня', 'Today'), r.daily_auto_boss_count + '/' + r.daily_auto_boss_cap),
          cur ? el('div', {}, el('h4', { text: cur.name }), bar(r.highest_damage - cur.min_damage, cur.max_damage - cur.min_damage, 'gold'),
            line(tx('Следующий порог', 'Next bracket'), num(cur.max_damage))) : null,
          el('div', { class: 'row' },
            actBtn(tx('Начать бой', 'Fight'), () => confirmAct(tx('Бой с боссом', 'Boss fight'), tx('Начать бой с боссом?', 'Start boss fight?'),
              '/api/boss-fight/start', null, reopen('acts')), !ready),
            el('button', { class: 'btn', onclick: () => confirmAct(tx('Автобой', 'Auto boss'), r.auto_boss_enabled ? tx('Выключить автобой?', 'Disable auto boss?') : tx('Включить автобой?', 'Enable auto boss?'),
              '/api/boss-fight/auto/toggle', { enabled: !r.auto_boss_enabled }, reopen('acts')) }, r.auto_boss_enabled ? tx('Выключить автобой', 'Auto off') : tx('Включить автобой', 'Auto on')))), ready ? 'ready' : 'wait');
      }),
      add(arc, '/api/season-pass', (r) => {
        const p = r.pass || {};
        const claim = p.claimable_count > 0;
        return actCard('Arc Pass', tx('Уровень ', 'Level ') + p.level + (p.claimable_count ? ' · ' + tx('наград: ', 'rewards: ') + p.claimable_count : ''), 'pass', () => modal('Arc Pass',
          line(tx('Уровень', 'Level'), p.level + '/' + p.levels),
          bar(p.points_into_level, p.points_per_level, 'teal', num(p.points_into_level) + '/' + num(p.points_per_level)),
          line(tx('Очков всего', 'Total points'), num(p.points)), line('Premium', p.premium ? tx('есть', 'yes') : tx('нет', 'no'))), claim ? 'ready' : null);
      }),
    ];
    solo.append(actCard(tx('Босс гильдии', 'Guild boss'), tx('Атаковать', 'Attack'), 'guild', () => confirmAct(tx('Босс гильдии', 'Guild boss'),
      tx('Начать ежедневный бой с боссом гильдии?', 'Start the daily guild boss fight?'), '/api/guild-boss/start')));
    /* ГРУППА — Рейд Разлома (живого API рида нет; подпись как в игре) */
    group.append(actCard(tx('Рейд Разлома', 'Rift raid'), tx('Кооперативный Титан ·2 рида в день', 'Co-op Titan ·2 raids per day'), 'raid', () => modal(tx('Рейд Разлома', 'Rift raid'),
      line(tx('Тип', 'Type'), tx('Кооперативный Титан', 'Co-op Titan')),
      line(tx('Раз в день', 'Per day'), '2'),
      el('div', { class: 'note', text: tx('Живой статус рида и вход в бой — в самой игре. Здесь — справка по активности.', 'Live raid status and joining are in the game itself. This is a reference card.') })), 'info wide'));
    tasks.append(actCard(tx('Задания', 'Goals'), tx('Открытия по ML и чек-лист', 'ML unlocks & checklist'), 'quests', () => IA.activate('progress'), 'info'));
    tasks.append(actCard(tx('События', 'Events'), tx('Предстоящие события', 'Upcoming events'), 'events', () => modal(tx('События', 'Events'),
      line(tx('Календарь', 'Calendar'), tx('в игре', 'in game')),
      el('div', { class: 'note', text: tx('Анонсы событий публикуются в игре и в официальных анонсах Season 3.', 'Event announcements are published in the game and in official Season 3 announcements.') })), 'info'));
    await Promise.all(jobs);
  });

  /* ------------------------------ Характеристики ------------------------------ */
  async function statsModal() {
    if (!L.hasToken()) return IA.activate('account');
    let d;
    try { d = await L.dashboard(); } catch (e) { return IA.toast(e.message, 4500); }
    const bs = d.bonusStats || {}, a = d.attackDamage || {};
    const srow = (k, v, hint) => el('div', { class: 'srow' },
      el('span', { class: 'srow-k' }, el('span', { text: k }),
        hint ? el('span', { class: 'srow-q', title: hint, text: '?' }) : null),
      el('b', { class: 'srow-v', text: v }));
    const firstVal = (...vals) => vals.find((x) => x != null && x !== '' && !isNaN(+x));
    const cell = (ic, k, v, wide) => el('div', { class: 'stat' + (wide ? ' wide' : '') },
      el('span', { class: 's-ic', html: statIc(ic) }), el('span', { class: 's-tx' }, el('span', { class: 's-lb', text: k }), el('b', { text: v })));
    const grid = (...c) => el('div', { class: 'stats' }, ...c);
    const trkObj = d.trinketBonuses || d.trinket_bonuses || bs.trinketBonuses || bs.trinket_bonuses || null;
    const trkRows = [['trinketBonusPercent', 'trinket_bonus', tx('Бонус безделушек', 'Trinket bonus')],
      ['trinketAttackDamage', 'trinket_attack_damage', tx('Урон атаки', 'Attack damage')],
      ['trinketPetDamage', 'trinket_pet_damage', tx('Урон питомца', 'Pet damage')],
      ['trinketRetaliation', 'trinket_retaliation', tx('Возмездие', 'Retaliation')],
      ['trinketMaxHealth', 'trinket_max_health', tx('Макс. здоровье', 'Max health')]]
      .map(([k, sk, lbl]) => {
        const v = firstVal(bs[k], d[k], trkObj && (trkObj[sk] ?? trkObj[k]));
        return v != null ? srow(lbl, '+' + pct(v)) : null;
      })
      .filter(Boolean);
    modal(tx('Характеристики персонажа', 'Character stats'),
      el('span', { class: 'gtag head-tag', text: 'GS ' + num(d.gear_score) }),
      el('h4', { text: tx('Урон', 'Damage') }),
      grid(cell('⚔', tx('Урон атаки', 'Attack damage'), num(a.min) + '–' + num(a.max), true),
        cell('🐾', tx('Урон питомца', 'Pet damage'), '×' + num(bs.petDamageTrueMultiplier)), cell('🌵', tx('Шипы', 'Thorns'), num(d.thornsDamage)),
        cell('🎯', tx('Шанс крита', 'Crit chance'), pct(d.criticalStrikeChance)), cell('💥', tx('Крит. урон', 'Crit damage'), pct(d.criticalDamage)),
        cell('✨', tx('Шанс доп. удара', 'Double hit'), pct(d.doubleHitChanceExact ?? d.doubleHitChance)), cell('⚡', tx('Шанс двойного урона', 'Double damage'), pct(d.doubleDamageChanceExact ?? d.doubleDamageChance)),
        cell('🌀', tx('Урон по области', 'Area damage'), pct(d.areaDamage)), cell('🔍', tx('Фокусный урон', 'Focus damage'), pct(d.focusDamage))),
      el('h4', { text: tx('Защита', 'Defense') }),
      grid(cell('❤️', tx('Макс. здоровье', 'Max health'), num(d.maxHealth), true),
        cell('🛡', tx('Защита', 'Defense'), num(d.defense)), cell('🧱', tx('Снижение урона', 'Damage reduction'), pct(d.damageReduction)),
        cell('💨', tx('Уклонение', 'Dodge'), pct(bs.primaryStats?.dexterity?.dodge_chance)), cell('🔰', tx('Шанс блока', 'Block'), pct(d.blockChance)),
        cell('💚', tx('Здоровье за удар', 'Life on hit'), num(bs.lifeOnHit)), cell('☠️', tx('Здоровье за убийство', 'Life on kill'), num(bs.lifeOnKill))),
      el('h4', { text: tx('Добыча', 'Loot') }),

      grid(cell('📈', tx('Опыт', 'XP'), '+' + pct(bs.expGainPercent)), cell('💰', tx('Золото', 'Gold'), '+' + pct(bs.goldGainPercent)),
        cell('📦', tx('Предметы', 'Items'), '+' + pct(bs.totalItemDropChance)), cell('🪨', tx('Материалы', 'Materials'), '+' + pct(bs.totalMaterialDropChance)),
        cell('🔮', tx('Руны', 'Runes'), '+' + pct(bs.totalRuneDropChance)), cell('💎', tx('Рубины', 'Rubies'), '+' + pct(bs.totalRubyDropChance))),
      el('h4', { text: tx('Звёздная карта', 'Star Map') }),
      el('div', { class: 'srows' },
        srow(tx('Бонус золота', 'Gold bonus'), '+' + pct(bs.goldGainPercent), tx('Итоговый бонус золота: навыки, руны, карта звёзд.', 'Total gold bonus: skills, runes, star map.')),
        srow(tx('Бонус опыта', 'XP bonus'), '+' + pct(bs.expGainPercent), tx('Итоговый бонус опыта.', 'Total XP bonus.')),
        srow(tx('Выпадение предметов', 'Item drop'), '+' + pct(bs.totalItemDropChance), tx('Шанс выпадения предметов.', 'Item drop chance.')),
        srow(tx('Выпадение материалов', 'Material drop'), '+' + pct(bs.totalMaterialDropChance), tx('Шанс выпадения материалов.', 'Material drop chance.')),
        srow(tx('Выпадение рун', 'Rune drop'), '+' + pct(bs.totalRuneDropChance), tx('Шанс выпадения рун.', 'Rune drop chance.')),
        srow(tx('Крит. урон', 'Crit damage'), pct(firstVal(bs.criticalDamage, d.criticalDamage)), tx('Фиксированное значение критического урона.', 'Fixed critical damage value.')),
        firstVal(d.attackDamageMultiplier, bs.attackDamageMultiplier) != null
          ? srow(tx('Урон атаки', 'Attack damage'), '×' + num(firstVal(d.attackDamageMultiplier, bs.attackDamageMultiplier)), tx('Множитель урона атаки.', 'Attack damage multiplier.')) : null,
        firstVal(d.petDamageMultiplier, bs.petDamageStarMultiplier) != null
          ? srow(tx('Урон питомца', 'Pet damage'), '×' + num(firstVal(d.petDamageMultiplier, bs.petDamageStarMultiplier)), tx('Множитель урона питомца.', 'Pet damage multiplier.')) : null),
      ...(trkRows.length ? [
        el('h4', { text: tx('Безделушки', 'Trinkets') }),
        el('div', { class: 'srows' }, ...trkRows),
      ] : []),
    );
  }

  IA.showStats = statsModal;
})();
