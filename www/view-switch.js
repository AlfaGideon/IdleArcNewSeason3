/* «Сменить персонажа» — как в игре, но без переключения на сервере.
   Неактивный персонаж открывается на просмотр через friend-view (только чтение),
   поэтому в официальной игре ничего не меняется. realm/switch не вызывается. */
(function () {
  'use strict';
  const { el, gicon, statName, getJSON, setJSON, toast } = IA;
  const L = IA.live;
  const RKEY = 'ia3:roster:v2';
  const AKEY = 'ia3:account:v1';
  const ru = () => IA.lang === 'ru';
  const tx = (r, e) => (ru() ? r : e);
  const isNum = (v) => v != null && v !== '' && !isNaN(+v);
  const loc = (v, d = 2) => (+v).toLocaleString(ru() ? 'ru-RU' : 'en-US', { maximumFractionDigits: d });
  const big = (v) => {
    for (const [n, x] of [[1e15, 'Qa'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (Math.abs(+v) >= n) return loc(v / n) + x;
    return loc(v);
  };
  const hasToken = () => !!(getJSON(AKEY, null) || {}).token;

  /* ---------- список персонажей из /api/realm/status ---------- */
  function fromRealm(realm) {
    if (!realm) return [];
    return [['seasonal', realm.seasonal_character], ['permanent', realm.permanent_character]]
      .filter(([, c]) => c && c.id != null)
      .map(([kind, c]) => ({
        kind, id: c.id, active: String(c.id) === String(realm.active_character_id),
        cls: c.character_class_id, level: c.level, ml: c.monster_level, gs: c.gear_score,
        gold: c.gold, biome: c.current_biome_id, origin: c.origin_season_version,
        season: realm.current_season_id,
      }));
  }
  function save(realm) {
    const list = fromRealm(realm);
    if (list.length) setJSON(RKEY, { list });
    updateSeasonBtn();
    return list;
  }
  function updateSeasonBtn() {
    const btn = document.getElementById('btn-season');
    if (!btn) return;
    btn.hidden = !hasToken();
    const a = ((getJSON(RKEY, null) || {}).list || []).find((c) => c.active);
    btn.textContent = !a ? '⇄' : a.kind === 'seasonal' ? tx('С3', 'S3') : tx('Пост.', 'Perm.');
    btn.title = tx('Сменить персонажа', 'Switch character');
  }

  /* ---------- окна ---------- */
  function layer(title, body, cls) {
    const close = () => { wrap.remove(); removeEventListener('hashchange', close); };
    const wrap = el('div', { class: 'gmodal ' + (cls || ''), onclick: (e) => { if (e.target === wrap) close(); } },
      el('div', { class: 'gmodal-box', role: 'dialog', 'aria-label': title },
        el('div', { class: 'gmodal-head' }, el('h3', { text: title }),
          el('button', { class: 'icon-btn', 'aria-label': tx('Закрыть', 'Close'), onclick: () => close() }, '✕')),
        body));
    document.body.append(wrap);
    addEventListener('hashchange', close);
    return close;
  }
  const kindName = (c) => (c.kind === 'seasonal' ? tx('Сезонный', 'Seasonal') + (c.season ? ' (S' + c.season + ')' : '') : tx('Постоянный', 'Permanent'));
  const biomeOf = (cfg, id) => (((cfg && cfg.biomes) || (IA.data.systems || {}).biomes || []).find((b) => b.id === id) || {}).name || '';

  function card(c, cfg) {
    const biome = biomeOf(cfg, c.biome);
    const art = el('div', { class: 'sc-art' },
      el('span', { class: 'sc-badge ' + c.kind, text: kindName(c) }),
      gicon(IA.CLASS_IMG[c.cls || 1], 'sc-ava'));
    if (biome) {
      const url = L.img('images/biomes/' + biome.toLowerCase().replace(/^the /, '').replace(/[^a-z]+/g, '_') + '.webp');
      const base = c.kind === 'seasonal' ? '#b45a22, #2a1a14' : '#3f6fa8, #16202f'; // если картинки биома нет
      art.style.backgroundImage = 'linear-gradient(180deg, rgba(0,0,0,.05) 40%, rgba(24,22,30,.95)), url("' + url + '"), linear-gradient(180deg, ' + base + ')';
      art.style.backgroundSize = 'cover';
      art.style.backgroundPosition = 'center';
    }
    return el('div', { class: 'switch-card ' + c.kind + (c.active ? ' active' : '') }, art,
      el('div', { class: 'sc-name', text: IA.clsName(c.cls || 1) }),
      el('div', { class: 'sc-lvl-label', text: tx('УРОВЕНЬ', 'LEVEL') }),
      el('div', { class: 'sc-lvl', text: isNum(c.level) ? String(c.level) : '—' }),
      el('div', { class: 'sc-ml', text: tx('Уровень монстров ', 'Monster level ') + (isNum(c.ml) ? c.ml : '—') }),
      c.kind === 'permanent' && c.origin ? el('div', { class: 'sc-ml', text: tx('Твой навсегда · из S', 'Yours forever · from S') + c.origin }) : null,
      el('button', { class: 'sc-btn ' + (c.active ? 'playing' : 'play'), onclick: () => view(c) },
        c.active ? '✓ ' + tx('Играешь', 'Playing') : '▶ ' + tx('Смотреть', 'View')));
  }

  async function showSeasonSwitch() {
    if (!hasToken()) {
      toast(tx('Подключите аккаунт в «Данных»', 'Link your account in Data'));
      return IA.activate('account');
    }
    let realm, cfg;
    try {
      [realm, cfg] = await Promise.all([L.get('/api/realm/status', 0), L.get('/api/config/game', 3600000).catch(() => null)]);
    } catch (e) { return toast(tx('Не удалось: ', 'Failed: ') + e.message, 4500); }
    const list = save(realm);
    if (!list.length) return toast(tx('Персонажи не найдены', 'No characters found'), 4000);
    layer(tx('Сменить персонажа', 'Switch character'), el('div', {},
      el('div', { class: 'switch-grid' }, list.map((c) => card(c, cfg))),
      el('p', { class: 'small muted', text: tx('Просмотр ничего не меняет в игре: там остаётся тот персонаж, за которого ты играешь.', 'Viewing changes nothing in the game: it stays on the character you are playing.') })));
  }

  /* ---------- просмотр персонажа (только чтение) ---------- */
  const fv = (id, part) => L.get('/api/character/' + encodeURIComponent(id) + '/friend-view/' + part, 30000);
  const line = (k, v) => el('div', { class: 'gsheet-row' }, el('span', { text: k }), el('b', { text: v }));
  const cap = (s) => el('h4', { text: s });

  async function statsTab(c) {
    const [st, star] = await Promise.all([fv(c.id, 'stats'), fv(c.id, 'star-map').catch(() => null)]);
    const d = Object.assign({}, st.equipStats, { bonusStats: st.bonusStats, gear_score: st.gearScore,
      constellationLayer: (star && star.summary && star.summary.layer) || {} });
    return el('div', {},
      line(tx('Уровень', 'Level'), loc(st.level)),
      isNum(c.ml) ? line(tx('Уровень монстров', 'Monster level'), loc(c.ml)) : null,
      isNum(st.gearScore) ? line('Gear score', loc(st.gearScore)) : null,
      isNum(c.gold) ? line(tx('Золото', 'Gold'), big(c.gold)) : null,
      d.attackDamage ? line(tx('Урон атаки', 'Attack damage'), big(d.attackDamage.min) + '–' + big(d.attackDamage.max)) : null,
      isNum(d.maxHealth) ? line(tx('Макс. здоровье', 'Max health'), big(d.maxHealth)) : null,
      el('button', { class: 'btn primary', style: 'margin-top:12px;width:100%', onclick: () => IA.showStats({ data: d }) },
        tx('Все характеристики', 'All stats')));
  }

  async function petsTab(c) {
    const r = await fv(c.id, 'pets');
    const pets = [...(r.pets || [])].sort((a, b) => Number(!!b.is_equipped) - Number(!!a.is_equipped));
    return el('div', {}, isNum(r.pet_mastery_level) ? line(tx('Мастерство питомцев', 'Pet mastery'), loc(r.pet_mastery_level)) : null,
      pets.map((p) => el('div', { class: 'sv-item' },
        el('div', { class: 'sv-head' }, gicon(p.image, 'sv-ic'), el('b', { text: p.custom_name || p.name }),
          p.is_equipped ? el('span', { class: 'gtag', text: tx('В отряде', 'Equipped') }) : null),
        p.damage ? line(tx('Урон', 'Damage'), big(p.damage.min) + '–' + big(p.damage.max)) : null,
        (p.affixes || []).map((a) => line(statName(a.name), '+' + loc(a.value) + (a.value_type === 'percent' ? '%' : ''))))));
  }

  async function runesTab(c) {
    const r = await fv(c.id, 'runes');
    const g = r.grid || {};
    const byId = {};
    (g.runes || []).forEach((x) => { byId[x.id] = x; });
    const cells = (g.cells || []).flat().map((x) => {
      const rune = x && byId[x.rune_id];
      return el('span', { class: 'sv-cell' + (x && x.color ? ' ' + String(x.color).replace(/\W/g, '') : ''), text: x && x.is_origin && rune ? String(rune.level) : '' });
    });
    return el('div', {},
      el('div', { class: 'sv-grid', style: 'grid-template-columns:repeat(' + (+g.width || 6) + ',1fr)' }, cells),
      cap(tx('Рунные слова', 'Rune words')),
      (r.active_rune_words || []).map((w) => el('div', { class: 'sv-item' },
        el('div', { class: 'sv-head' }, el('b', { text: w.name }), isNum(w.multiplier) ? el('span', { class: 'gtag', text: '×' + loc(w.multiplier) }) : null),
        (w.bonuses || []).map((b) => line(statName(b.stat), '+' + loc(b.value) + (b.is_percentage ? '%' : ''))))));
  }

  async function starTab(c) {
    const r = await fv(c.id, 'star-map');
    const powers = (IA.data.starmap || {}).powers || {};
    const flats = (IA.data.starmap || {}).flat_stats || [];
    const sum = r.summary || {}, pts = r.points || {};
    return el('div', {},
      line(tx('Очки', 'Points'), loc(pts.cost || 0) + ' / ' + loc(pts.total || 0)),
      cap(tx('Силы глав', 'Chapter powers')),
      ((r.map && r.map.chapters) || []).map((ch) => line(tx('Глава ', 'Chapter ') + (ch.c + 1),
        ((powers[ch.power] || {}).name || ch.power || '—') + ' · ' + tx('маяков ', 'beacons ') + (ch.beacons || []).length)),
      cap(tx('Бонусы звёзд', 'Star bonuses')),
      Object.entries(sum.bucket || {}).filter(([, v]) => +v).map(([k, v]) => line(statName(k), '+' + loc(v) + (flats.includes(k) ? '' : '%'))));
  }

  function view(c) {
    const TABS = [[tx('Обзор', 'Overview'), statsTab], [tx('Питомцы', 'Pets'), petsTab], [tx('Руны', 'Runes'), runesTab], [tx('Звёзды', 'Stars'), starTab]];
    const content = el('div', {});
    let turn = 0;
    const buttons = TABS.map(([name, fn]) => el('button', { class: 'btn small', onclick: () => open(fn) }, name));
    async function open(fn) {
      const mine = ++turn;
      buttons.forEach((b, i) => b.classList.toggle('primary', TABS[i][1] === fn));
      content.replaceChildren(el('p', { class: 'muted small', text: '…' }));
      let node;
      try { node = await fn(c); } catch (e) { node = el('p', { class: 'note bad', text: tx('Не удалось загрузить: ', 'Failed to load: ') + e.message }); }
      if (mine === turn) content.replaceChildren(node);
    }
    layer(kindName(c) + ' · ' + IA.clsName(c.cls || 1), el('div', {},
      el('p', { class: 'small muted', text: tx('Только просмотр. Снаряжение, инвентарь и бой сервер отдаёт лишь для персонажа, выбранного в игре.', 'View only. The server provides gear, inventory and battle only for the character selected in the game.') }),
      el('div', { class: 'row' }, buttons), content), 'sv');
    open(statsTab);
  }

  IA.saveRoster = save;
  IA.updateSeasonBtn = updateSeasonBtn;
  IA.showSeasonSwitch = showSeasonSwitch;
  updateSeasonBtn();
})();
