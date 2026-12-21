/* IdleArc S3 Советник — ядро: данные, i18n, хранилище, роутер. */
window.IA = (function () {
  'use strict';

  /* ============================== i18n ============================== */
  const STR = {
    ru: {
      'app.title': 'IdleArc · Советник S3',
      'tab.advice': 'Советы', 'tab.skills': 'Навыки', 'tab.starmap': 'Карта звёзд',
      'tab.gear': 'Экипировка', 'tab.forge': 'Кузница', 'tab.progress': 'Прогресс',
      'tab.account': 'Данные',
      'foot': 'Данные: официальный конфиг игры idlearc.com/api/config/game и официальные планировщики. Неофициальное приложение-помощник.',
      'snap': 'снапшот', 'live': 'сервер игры',
      'common.level': 'Уровень', 'common.ml': 'Монстр-уровень (ML)',
      'common.class': 'Класс', 'common.build': 'Сборка', 'common.save': 'Сохранить',
      'common.copy': 'Скопировать', 'common.reset': 'Сброс', 'common.undo': 'Отмена',
      'common.auto': 'Авто-заполнение', 'common.points': 'Очков', 'common.left': 'свободно',
      'common.rank': 'Ранг', 'common.tier': 'Тир', 'common.slots': 'Слоты',
      'common.update': 'Обновить данные', 'common.close': 'Закрыть',
      'common.of': 'из', 'common.unlock': 'Открывается', 'common.next': 'Далее',
      'common.gold': 'Золото', 'common.materials': 'Материалы',
      'common.name': 'Название', 'common.effect': 'Эффект', 'common.value': 'Значение',
      'common.chance': 'Шанс', 'common.cost': 'Стоимость', 'common.stats': 'Характеристики',
      'common.recommended': 'Рекомендация', 'common.priority': 'Приоритет',
      'common.sources': 'Источники', 'common.language': 'Язык',
      'adv.choose': 'Выберите класс — появятся приоритеты сборки, звёзд и предметов.',
      'adv.strategy': 'Стратегия и сборка', 'adv.starmap': 'Карта звёзд: официальная сборка',
      'adv.skills': 'Навыки класса: приоритеты', 'adv.gear': 'Предметы и аффиксы',
      'adv.stance': 'Боевая стойка', 'adv.cheatsheet': 'Шпаргалка по ML',
      'adv.open_planner': 'Открыть планировщик',
      'sk.points_budget': 'Очки навыков', 'sk.bonus': 'Бонус «Все навыки»',
      'sk.bonus_hint': 'Питомцы/гемы: +N ко всем обычным навыкам',
      'sk.limits': 'Лимиты статов', 'sk.build_link': 'Ссылка на сборку',
      'sk.import': 'Импорт из ссылки',
      'sm.level': 'Уровень', 'sm.chapter': 'Глава', 'sm.face': 'Лицо карты',
      'sm.powers': 'Силы пересечений', 'sm.totals': 'Итоги сборки',
      'sm.auto': 'Авто-маршрут', 'sm.pack': 'Стая', 'sm.link': 'Ссылка на сборку',
      'sm.stars': 'звёзд', 'sm.beacons': 'маяки', 'sm.gate': 'вход в главу',
      'sm.need_power': 'Нужна сила и ≥25 очков в предыдущей главе',
      'sm.plan': 'План на главу', 'sm.open': 'Глава открыта', 'sm.locked': 'Глава закрыта',
      'ge.for_slot': 'Слот', 'ge.at_ml': 'при ML', 'ge.affixes': 'Аффиксы',
      'ge.affix_advice': 'Какие аффиксы искать', 'ge.drop': 'Дроп-бонусы (Gilded/Radiant)',
      'ge.gems': 'Гемы по семействам', 'ge.trinket': 'Тринкеты', 'ge.socket': 'Сокеты',
      'fo.level_up': 'Прокачка уровня предмета', 'fo.tier_up': 'Повышение тира',
      'fo.awaken': 'Пробуждение (Awaken)', 'fo.eternal': 'Вечные пламена (31–55)',
      'fo.failure': 'Шанс провала', 'fo.table': 'Таблица стоимости',
      'fo.from': 'с', 'fo.to': 'до', 'fo.fill': 'Заполнение слота (fill)',
      'fo.transmute': 'Трансмутация', 'fo.salvage': 'Разбор (salvage)',
      'pr.gates': 'Открытие возможностей (ML-гейты)', 'pr.checklist': 'Чек-лист глав гида',
      'pr.done': 'Готово', 'pr.todo': 'В процессе',
      'ac.data': 'Данные приложения', 'ac.snapshot': 'Снапшот', 'ac.fetch': 'Обновить с idlearc.com',
      'ac.fetch_hint': 'Один запрос к официальному API (лимит 5/мин). Планировщики обновляются вместе с данными в CI.',
      'ac.account': 'Аккаунт игры (необязательно)', 'ac.login': 'Войти', 'ac.logout': 'Выйти',
      'ac.email': 'E-mail', 'ac.password': 'Пароль', 'ac.token': 'Токен API',
      'ac.token_hint': 'Или вставьте токен из официального клиента. Токен хранится только на этом устройстве.',
      'ac.dashboard': 'Живые данные аккаунта', 'ac.not_linked': 'Аккаунт не подключён.',
      'ac.link_hint': 'Подключение читает ВАШИ данные через официальный API с вашими же правами. Без автоматизации.',
      'ac.sync': 'Синхронизировать', 'ac.err': 'Ошибка',
      'ac.roster': 'Персонажи', 'ac.switch': 'Переключить', 'ac.active': 'Активен',
      'ac.seasonal': 'Сезонный', 'ac.permanent': 'Постоянный',
      'ac.switched': 'Персонаж переключён', 'ac.switch_fail': 'Не удалось переключить',
      'ac.ml': 'Уровень монстров', 'ac.playing': 'Играешь', 'ac.play': 'Играть',
      'ac.no_roster': 'Список персонажей не найден в ответе API — показаны ключи ответа.',
      'ac.char_profile': 'Профиль (класс/уровень) переключается вместе с персонажем.',
      'st.offline': 'Офлайн-режим: используются встроенные данные.',
      'st.live_updated': 'Данные обновлены с сервера игры.',
      'st.no_change': 'Уже актуальная версия.', 'st.lang': 'Язык интерфейса',
      'st.ota': 'Проверка обновления APK', 'st.about': 'О приложении',
      'cls.1': 'Воин', 'cls.2': 'Следопыт', 'cls.3': 'Маг', 'cls.4': 'Разбойник', 'cls.5': 'Друид',
    },
    en: {
      'app.title': 'IdleArc · S3 Advisor',
      'tab.advice': 'Advice', 'tab.skills': 'Skills', 'tab.starmap': 'Star Map',
      'tab.gear': 'Gear', 'tab.forge': 'Forge', 'tab.progress': 'Progress',
      'tab.account': 'Data',
      'foot': 'Data: official game config idlearc.com/api/config/game and official planners. Unofficial helper app.',
      'snap': 'snapshot', 'live': 'game server',
      'common.level': 'Level', 'common.ml': 'Monster Level (ML)',
      'common.class': 'Class', 'common.build': 'Build', 'common.save': 'Save',
      'common.copy': 'Copy', 'common.reset': 'Reset', 'common.undo': 'Undo',
      'common.auto': 'Auto route', 'common.points': 'Points', 'common.left': 'left',
      'common.rank': 'Rank', 'common.tier': 'Tier', 'common.slots': 'Slots',
      'common.update': 'Update data', 'common.close': 'Close',
      'common.of': 'of', 'common.unlock': 'Unlocks', 'common.next': 'Next',
      'common.gold': 'Gold', 'common.materials': 'Materials',
      'common.name': 'Name', 'common.effect': 'Effect', 'common.value': 'Value',
      'common.chance': 'Chance', 'common.cost': 'Cost', 'common.stats': 'Stats',
      'common.recommended': 'Recommended', 'common.priority': 'Priority',
      'common.sources': 'Sources', 'common.language': 'Language',
      'adv.choose': 'Pick a class to see build, star map and gear priorities.',
      'adv.strategy': 'Strategy & build', 'adv.starmap': 'Star Map: official build',
      'adv.skills': 'Class skills: priorities', 'adv.gear': 'Items & affixes',
      'adv.stance': 'Combat stance', 'adv.cheatsheet': 'ML cheatsheet',
      'adv.open_planner': 'Open planner',
      'sk.points_budget': 'Skill points', 'sk.bonus': 'All-Skills bonus',
      'sk.bonus_hint': 'Pets/gems: +N to all normal skills',
      'sk.limits': 'Stat caps', 'sk.build_link': 'Build link',
      'sk.import': 'Import from link',
      'sm.level': 'Level', 'sm.chapter': 'Chapter', 'sm.face': 'Map face',
      'sm.powers': 'Crossing powers', 'sm.totals': 'Build totals',
      'sm.auto': 'Auto route', 'sm.pack': 'Pack', 'sm.link': 'Build link',
      'sm.stars': 'stars', 'sm.beacons': 'beacons', 'sm.gate': 'chapter gate',
      'sm.need_power': 'Power + ≥25 points in previous chapter',
      'sm.plan': 'Chapter plan', 'sm.open': 'Chapter open', 'sm.locked': 'Chapter locked',
      'ge.for_slot': 'Slot', 'ge.at_ml': 'at ML', 'ge.affixes': 'Affixes',
      'ge.affix_advice': 'Which affixes to chase', 'ge.drop': 'Drop bonuses (Gilded/Radiant)',
      'ge.gems': 'Gem families', 'ge.trinket': 'Trinkets', 'ge.socket': 'Sockets',
      'fo.level_up': 'Item level upgrade', 'fo.tier_up': 'Tier upgrade',
      'fo.awaken': 'Awaken', 'fo.eternal': 'Eternal flames (31–55)',
      'fo.failure': 'Failure chance', 'fo.table': 'Cost table',
      'fo.from': 'from', 'fo.to': 'to', 'fo.fill': 'Slot fill',
      'fo.transmute': 'Transmutation', 'fo.salvage': 'Salvage',
      'pr.gates': 'Feature unlocks (ML gates)', 'pr.checklist': 'Guide chapter checklist',
      'pr.done': 'Done', 'pr.todo': 'In progress',
      'ac.data': 'App data', 'ac.snapshot': 'Snapshot', 'ac.fetch': 'Fetch from idlearc.com',
      'ac.fetch_hint': 'One request to the official API (limit 5/min). Planner data is refreshed in CI together with the snapshot.',
      'ac.account': 'Game account (optional)', 'ac.login': 'Log in', 'ac.logout': 'Log out',
      'ac.email': 'E-mail', 'ac.password': 'Password', 'ac.token': 'API token',
      'ac.token_hint': 'Or paste a token from the official client. Stored on this device only.',
      'ac.dashboard': 'Live account data', 'ac.not_linked': 'Account not linked.',
      'ac.link_hint': 'Linking reads YOUR data through the official API with your own credentials. No automation.',
      'ac.sync': 'Sync', 'ac.err': 'Error',
      'ac.roster': 'Characters', 'ac.switch': 'Switch', 'ac.active': 'Active',
      'ac.seasonal': 'Seasonal', 'ac.permanent': 'Permanent',
      'ac.switched': 'Character switched', 'ac.switch_fail': 'Switch failed',
      'ac.ml': 'Monster level', 'ac.playing': 'Playing', 'ac.play': 'Play',
      'ac.no_roster': 'Character list not found in API response — response keys shown.',
      'ac.char_profile': 'Profile (class/level) switches together with the character.',
      'st.offline': 'Offline mode: using bundled data.',
      'st.live_updated': 'Data updated from the game server.',
      'st.no_change': 'Already up to date.', 'st.lang': 'Interface language',
      'st.ota': 'Check APK update', 'st.about': 'About',
      'cls.1': 'Warrior', 'cls.2': 'Archer', 'cls.3': 'Mage', 'cls.4': 'Rogue', 'cls.5': 'Druid',
    },
  };

  /* Статы и аффиксы: EN-ключ → RU подпись. Игровые названия предметов/навыков
     остаются английскими (официальный текст) — в RU-режиме рядом показываем перевод
     числовых статов. */
  const STAT_RU = {
    attack_damage_percent: 'Урон', attack_damage_flat: 'Урон (плоский)',
    physical_damage: 'Физический урон', pet_damage: 'Урон питомца', pet_damage_bonus: 'Урон питомца',
    pet_damage_percent: 'Урон питомца %', retaliation: 'Ответный удар',
    critical_strike_chance: 'Шанс крита', crit_damage: 'Крит. урон',
    double_hit_chance: 'Шанс двойного удара', double_damage_chance: 'Шанс двойного урона',
    damage_reduction: 'Снижение урона', dodge_chance: 'Уклонение', block_chance: 'Блок',
    max_health: 'Здоровье', max_health_percent: 'Здоровье %', max_hp_flat: 'Здоровье',
    life_on_hit: 'Здоровье за удар', life_on_kill: 'Здоровье за убийство',
    bloodthirst_percent: 'Кровожадность %', defense: 'Защита', defense_percent: 'Защита %',
    local_flat_defense: 'Защита', local_percent_defense: 'Защита %',
    exp_gain: 'Опыт %', gold_gain: 'Золото %', item_drop_chance: 'Шанс дропа предметов',
    material_drop_chance: 'Шанс дропа материалов', item_quantity: 'Кол-во предметов',
    material_quantity: 'Кол-во материалов', ruby_drops: 'Дроп рубинов', rune_drops: 'Дроп рун',
    strength: 'Сила', dexterity: 'Ловкость', intelligence: 'Интеллект',
    all_skills: 'Все навыки', boss_damage_bonus: 'Урон боссам',
    damage_conversion_fire: 'Конверсия в огонь', damage_conversion_water: 'Конверсия в воду',
    damage_conversion_air: 'Конверсия в воздух', damage_conversion_earth: 'Конверсия в землю',
    damage_conversion_poison: 'Конверсия в яд', damage_conversion_nature: 'Конверсия в природу',
    jewelry_flat_damage: 'Урон (украшения)', extra_kill_chance: 'Шанс доп. убийства',
    lucky_tier_chance: 'Шанс Lucky-тира', elemental_amp: 'Стихийный амплификация',
    thorns_damage: 'Урон шипами', reflecting: 'Отражение', exp_gain_percent: 'Опыт %',
    area_damage_pct: 'Урон по площади', focus_damage_pct: 'Урон по цели',
    gold_gain_pct: 'Золото %', item_drop_chance_pct: 'Дроп предметов %',
  };
  function statName(key) {
    if (!key) return '';
    return (IA.lang === 'ru' && STAT_RU[key]) ? STAT_RU[key] : titleCase(key);
  }
  function titleCase(s) {
    return String(s).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function t(key) {
    const d = STR[IA.lang] || STR.ru;
    return d[key] ?? STR.ru[key] ?? key;
  }
  function clsName(id) {
    return t('cls.' + id);
  }

  /* ============================== storage ============================== */
  const mem = {};
  function lsGet(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; } }
  function getJSON(k, def) { try { const v = lsGet(k); return v ? JSON.parse(v) : def; } catch { return def; } }
  function setJSON(k, v) { lsSet(k, JSON.stringify(v)); }

  /* ============================== helpers ============================== */
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return node;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); return node; }
  let toastTimer = null;
  function toast(msg, ms = 3200) {
    const n = document.getElementById('toast');
    n.textContent = msg; n.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { n.hidden = true; }, ms);
  }
  function fmtNum(n, digits = 2) {
    if (n == null || isNaN(n)) return '—';
    const abs = Math.abs(n);
    if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (abs >= 1e4) return Math.round(n).toLocaleString('en-US');
    if (Number.isInteger(n)) return String(n);
    return String(+n.toFixed(digits));
  }
  function fmtPct(v, digits = 1) {
    if (v == null || isNaN(v)) return '—';
    return (v > 0 ? '+' : '') + (+v.toFixed(digits)) + '%';
  }

  /* ============================== data ============================== */
  const DATA_FILES = ['meta', 'classes', 'starmap', 'gear', 'forge', 'systems'];
  async function loadData() {
    const data = {};
    await Promise.all(DATA_FILES.map(async (name) => {
      // 1) Глобал из <script src="data/X.js"> — работает на file:// (APK WebView).
      const g = window['IA3_DATA_' + name.toUpperCase()];
      if (g && typeof g === 'object') { data[name] = JSON.parse(JSON.stringify(g)); return; }
      // 2) Фолбэк: fetch .json (http/https, PWA).
      try {
        const r = await fetch(`data/${name}.json`, { cache: 'no-cache' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        data[name] = await r.json();
      } catch (e) {
        throw new Error(`data/${name}: нет data-файла (${e.message || e}). Переустановите APK/обновите страницу.`);
      }
    }));
    // Живой конфиг из localStorage (кнопка «Обновить») поверх встроенного.
    const live = getJSON('ia3:live-config', null);
    if (live && live.payload) {
      const bundled = data.systems;
      data.live = { config: live.payload, at: live.at, version: String(live.payload.version || '').slice(0, 120) };
      // Живой конфиг перекрывает gear/forge/systems — те же ключи.
      const c = live.payload;
      if (c.items) data.gear.items = c.items;
      if (c.affixes) data.gear.affixes = c.affixes;
      if (c.itemization) { data.forge.itemization = c.itemization; data.gear.item_floor_tier_by_level = c.itemization.item_floor_tier_by_level || data.gear.item_floor_tier_by_level; }
      if (c.gems) data.systems.gems = c.gems;
      if (c.trinkets) data.systems.trinkets = c.trinkets;
      if (c.class_skill_caps) data.classes.caps = c.class_skill_caps;
      if (c.constellations?.recommended_builds) data.starmap.recommended_builds = c.constellations.recommended_builds;
      void bundled;
    }
    IA.data = data;
    return data;
  }

  /* ============================== профиль ============================== */
  // Профиль хранится по-персонажу (ia3:profile:<id>) после подключения аккаунта;
  // до этого — общий ia3:profile.
  const BASE_PROFILE = { cls: 1, ml: 1, goal: 'attack' };
  function profile() {
    const aid = lsGet('ia3:active-char');
    if (aid) {
      const p = getJSON('ia3:profile:' + aid, null);
      if (p) return p;
    }
    return getJSON('ia3:profile', BASE_PROFILE);
  }
  function setProfile(p) {
    const aid = lsGet('ia3:active-char');
    setJSON(aid ? 'ia3:profile:' + aid : 'ia3:profile', p);
  }

  /* ============================== live fetch ============================== */
  async function fetchLiveConfig() {
    const r = await fetch('https://idlearc.com/api/config/game', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const payload = await r.json();
    setJSON('ia3:live-config', { payload, at: new Date().toISOString() });
    return payload;
  }
  function clearLiveConfig() { try { localStorage.removeItem('ia3:live-config'); } catch {} }

  /* ============================== router ============================== */
  const views = {};
  function registerView(name, render) { views[name] = render; }
  let current = null;
  async function activate(name) {
    if (!views[name]) name = 'advice';
    current = name;
    for (const btn of document.querySelectorAll('#tabs button')) {
      btn.classList.toggle('active', btn.dataset.view === name);
    }
    const root = document.getElementById('view');
    clear(root);
    root.append(el('div', { class: 'boot' }, el('span', { class: 'spin' }, '⏳'), ' …'));
    try {
      await views[name](root);
    } catch (err) {
      clear(root);
      root.append(el('div', { class: 'card' },
        el('h3', { text: '⚠ ' + (IA.t('ac.err') || 'Error') }),
        el('p', { class: 'muted', text: String(err && err.message || err) })));
      console.error(err);
    }
    if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
    window.scrollTo({ top: 0 });
  }

  /* ============================== lang ============================== */
  function applyLang() {
    document.documentElement.lang = IA.lang;
    document.getElementById('app-title').innerHTML = t('app.title') + ' <span class="star">★</span>';
    document.querySelectorAll('#tabs button').forEach((b) => {
      b.textContent = t('tab.' + b.dataset.view);
    });
    document.getElementById('foot-text').textContent = t('foot');
    document.querySelectorAll('.lang-btn').forEach((b) => b.classList.toggle('on', b.dataset.lang === IA.lang));
    updateSnapshotLine();
  }
  function setLang(lang) {
    IA.lang = lang === 'en' ? 'en' : 'ru';
    lsSet('ia3:lang', IA.lang);
    applyLang();
    activate(current || 'advice');
  }
  function updateSnapshotLine() {
    const meta = IA.data && IA.data.meta;
    const live = IA.data && IA.data.live;
    let s = '';
    if (live) {
      const v = String(live.version || '');
      s = `${t('live')} · ${v.length > 72 ? v.slice(0, 72) + '…' : v} · ${new Date(live.at).toLocaleString()}`;
    } else if (meta) s = `${t('snap')} · ${new Date(meta.builtAt).toLocaleString()}`;
    document.getElementById('meta-snapshot').textContent = s;
  }

  /* ============================== boot ============================== */
  async function start() {
    IA.lang = lsGet('ia3:lang') || 'ru';
    applyLang();
    document.querySelectorAll('.lang-btn').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
    document.getElementById('tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-view]');
      if (btn) activate(btn.dataset.view);
    });
    document.getElementById('btn-refresh-top').addEventListener('click', async () => {
      try {
        const payload = await fetchLiveConfig();
        await loadData();
        updateSnapshotLine();
        toast(t('st.live_updated') + ' · ' + String(payload.version || '').slice(0, 60));
        activate(current || 'advice');
      } catch (e) {
        toast((IA.t('ac.err') || 'Error') + ': ' + e.message, 4500);
      }
    });
    const root = document.getElementById('view');
    clear(root);
    root.append(el('div', { class: 'boot' }, el('span', { class: 'spin' }, '⏳'), ' Загрузка данных…'));
    try {
      await loadData();
      updateSnapshotLine();
      registerSW();
      activate((location.hash || '#advice').slice(1));
    } catch (e) {
      clear(root);
      root.append(el('div', { class: 'card' },
        el('h3', { text: '⚠ Данные не загрузились' }),
        el('p', { class: 'muted', text: String(e.message || e) }),
        el('button', { class: 'btn primary', onclick: () => location.reload() }, 'Retry')));
      console.error(e);
    }
  }

  function registerSW() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  return {
    lang: 'ru', data: {}, t, clsName, statName, titleCase,
    el, clear, toast, fmtNum, fmtPct, lsGet, lsSet, getJSON, setJSON,
    profile, setProfile, loadData, fetchLiveConfig, clearLiveConfig,
    registerView, activate, start, applyLang, updateSnapshotLine, setLang,
  };
})();
