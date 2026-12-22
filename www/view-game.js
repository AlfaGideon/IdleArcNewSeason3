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
  /* Значки активностей — оригинальные картинки игры (assets/game/ → CDN → эмодзи) */
  const ACT_EMOJI = { tower: '\ud83c\udf01', dungeon: '\ud83d\udeaa', boss: '\ud83d\udc09', guild: '\ud83d\udc80', quests: '\ud83d\udcdc',
    pass: '\u2b50', raid: '\u2694', events: '\ud83d\udcc5', bad: '\u26a0' };
  const ACT_ART = {
    tower: ['images/icons/tower.webp', 'images/icons/act-tower.webp', 'images/acts/tower.webp'],
    dungeon: ['images/icons/dungeon.webp', 'images/icons/act-dungeon.webp', 'images/acts/dungeon.webp'],
    boss: ['images/icons/boss.webp', 'images/icons/act-boss.webp', 'images/acts/boss.webp'],
    guild: ['images/icons/guild.webp', 'images/icons/guildstone.webp', 'images/acts/guild.webp'],
    quests: ['images/icons/quests.webp', 'images/icons/quest.webp', 'images/acts/quests.webp'],
    pass: ['images/icons/season-pass.webp', 'images/icons/pass.webp', 'images/acts/pass.webp'],
    raid: ['images/icons/raid.webp', 'images/icons/act-raid.webp', 'images/acts/raid.webp'],
    events: ['images/icons/events.webp', 'images/icons/event.webp', 'images/acts/events.webp'],
    bad: [],
  };
  const actIc = (kind) => IA.gicon(ACT_ART[kind] || [], ACT_EMOJI[kind] || '\ud83c\udfae', 'gicon');
  function actCard(title, sub, kind, onclick, state) {
    return el('button', { class: 'act ' + kind + (state ? ' ' + state : ''), onclick },
      el('span', { class: 'act-dot', 'aria-hidden': 'true' }),
      el('b', { text: title }),
      el('span', { class: 'act-sub' }, el('span', { class: 'k-ic' }, actIc(kind)), el('span', { text: sub })),
      el('span', { class: 'act-art', 'aria-hidden': 'true' }, actIc(kind)));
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
    /* ключ статов → имя файла images/icons/stats/<имя>.webp (как на Звёздной карте) */
    const STAT_ART = { '\u2694': 'attack', '\ud83d\udc3e': 'pet', '\ud83c\udf35': 'thorns', '\ud83c\udfaf': 'crit-chance',
      '\ud83d\udca5': 'crit-damage', '\u2728': 'extra-hit', '\u26a1': 'double-damage', '\ud83c\udf00': 'area', '\ud83d\udd0d': 'focus',
      '\u2764': 'max-life', '\ud83d\udee1': 'defense', '\ud83e\uddf1': 'damage-reduction', '\ud83d\udca8': 'dodge', '\ud83d\udd30': 'block',
      '\ud83d\udc9a': 'life-on-hit', '\u2620': 'life-on-kill', '\ud83d\udcc8': 'experience', '\ud83d\udcb0': 'gold',
      '\ud83d\udce6': 'item-drops', '\ud83e\udea8': 'material-drops', '\ud83d\udd2e': 'rune-drops', '\ud83d\udc8e': 'ruby-drops' };
    const cell = (ic, k, v, wide) => {
      const name = STAT_ART[String(ic).replace(/\ufe0f/g, '')];
      return el('div', { class: 'stat' + (wide ? ' wide' : '') },
        el('span', { class: 's-ic' }, IA.gicon(name ? 'images/icons/stats/' + name + '.webp' : null, ic, 'gicon')),
        el('span', { class: 's-tx' }, el('span', { class: 's-lb', text: k }), el('b', { text: v })));
    };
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
