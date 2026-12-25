/* IdleArc S3 Советник — ядро: данные, i18n, хранилище, роутер. */
window.IA = (function () {
  'use strict';

  /* ============================== i18n ============================== */
  const STR = {
    ru: {
      'app.title': 'IdleArc · Советник S3',
      'tab.advice': 'Советы', 'tab.runes': 'Руны', 'tab.gems': 'Самоцветы', 'tab.materials': 'Материалы', 'tab.items': 'Предметы', 'tab.talents': 'Навыки', 'tab.talents1': 'Звёздная карта', 'tab.classes': 'Класс', 'tab.mastery': 'Мастерство', 'tab.plans': 'Планы', 'tab.skills': 'Навыки', 'tab.starmap': 'Карта звёзд',
      'tab.gear': 'Автоподбор', 'tab.forge': 'Кузница', 'tab.progress': 'Прогресс', 'tab.now': 'Сейчас',
      'tab.account': 'Данные', 'nav.hero': 'Персонаж', 'nav.battle': 'Бой', 'nav.guild': 'Гильдия', 'nav.pets': 'Питомцы', 'nav.acts': 'Активности', 'tab.battle': 'Бой', 'tab.equip': 'Снаряжение', 'tab.storage': 'Хранилище', 'tab.guild': 'Гильдия', 'tab.pets': 'Питомцы', 'tab.acts': 'Обзор', 'nav.stats': 'Характеристики',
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
      'tab.advice': 'Advice', 'tab.runes': 'Runes', 'tab.gems': 'Gems', 'tab.materials': 'Materials', 'tab.items': 'Items', 'tab.talents': 'Skills', 'tab.talents1': 'Star Map', 'tab.classes': 'Class', 'tab.mastery': 'Mastery', 'tab.plans': 'Planners', 'tab.skills': 'Skills', 'tab.starmap': 'Star Map',
      'tab.gear': 'Optimizer', 'tab.forge': 'Forge', 'tab.progress': 'Progress', 'tab.now': 'Now',
      'tab.account': 'Data', 'nav.hero': 'Character', 'nav.battle': 'Battle', 'nav.guild': 'Guild', 'nav.pets': 'Pets', 'nav.acts': 'Activities', 'tab.battle': 'Battle', 'tab.equip': 'Equipment', 'tab.storage': 'Storage', 'tab.guild': 'Guild', 'tab.pets': 'Pets', 'tab.acts': 'Overview', 'nav.stats': 'Stats',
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
      // false тоже пропускаем: setAttribute('selected'|'checked'|'disabled', 'false') включает атрибут
      if (v == null || v === false) continue;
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
  /* Плавная живая перерисовка: не трогаем экран, пока пользователь печатает
     в поле ввода; скролл после перерисовки возвращаем на место. false = отложили. */
  function keepScroll(fn) {
    const ae = document.activeElement;
    if (ae && /INPUT|SELECT|TEXTAREA/.test(ae.tagName || '') && document.contains(ae)) return false;
    const y = window.scrollY;
    fn();
    if (window.scrollY !== y) window.scrollTo(0, y);
    return true;
  }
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
  // разделы нижней панели — как в игре; функции приложения разложены по ним
  const SECTIONS = [
    { id: 'battle', views: ['now', 'battle', 'advice'] },
    // как в игре: 4 вкладки, у «Хранилища» и «Навыков» — второй ряд;
    // наши планировщики — отдельной вкладкой
    { id: 'hero', views: ['equip', 'runes', 'storage', 'gems', 'materials', 'talents', 'classes', 'mastery', 'skills', 'starmap', 'forge', 'gear'],
      tabs: ['equip', 'runes', 'storage', 'talents', 'skills'], groups: [['storage', 'gems', 'materials'], ['talents', 'classes', 'mastery'], ['skills', 'starmap', 'forge', 'gear']] },
    { id: 'guild', views: ['guild'] },
    { id: 'pets', views: ['pets'] },
    { id: 'acts', views: ['acts', 'progress'] },
  ];
  const sectionTab = {}; // последняя вкладка каждого раздела
  /* Человеческие названия разделов для журнала кликов («Трансляция»):
     в журнал пишем не id вида (equip/now), а понятное имя. */
  const VIEW_LABEL = {
    now: ['Сейчас', 'Now'], battle: ['Бой', 'Battle'], advice: ['Советы', 'Advice'],
    equip: ['Снаряжение', 'Gear'], runes: ['Руны', 'Runes'], storage: ['Хранилище', 'Storage'],
    gems: ['Самоцветы', 'Gems'], materials: ['Материалы', 'Materials'], talents: ['Таланты', 'Talents'],
    classes: ['Классы', 'Classes'], mastery: ['Мастерство', 'Mastery'], skills: ['Навыки', 'Skills'],
    starmap: ['Карта звёзд', 'Star map'], forge: ['Кузница', 'Forge'], gear: ['Подбор снаряжения', 'Gear picker'],
    guild: ['Гильдия', 'Guild'], pets: ['Питомцы', 'Pets'], acts: ['Активности', 'Activities'],
    progress: ['Прогресс', 'Progress'], account: ['Аккаунт', 'Account'], broadcast: ['Трансляция', 'Broadcast'],
  };
  function viewLabel(n) {
    const m = VIEW_LABEL[n];
    if (m) return IA.lang === 'ru' ? m[0] : m[1];
    const tk = t('tab.' + n);
    return tk !== 'tab.' + n ? tk : n;
  }
  async function activate(name) {
    if (!views[name]) name = 'advice';
    /* «Активности» в игре — не страница, а всплывающая шторка поверх текущего экрана */
    if (name === 'acts' && IA.openActsSheet) { if (IA.logAction) IA.logAction(viewLabel('acts')); IA.openActsSheet(); return; }
    current = name;
    /* Журнал кликов раздела «Трансляция»: записываем переходы по разделам. */
    if (IA.logAction && name !== 'broadcast') IA.logAction(viewLabel(name));
    const sec = SECTIONS.find((s) => s.views.includes(name));
    if (sec) sectionTab[sec.id] = name;
    const sub = document.getElementById('subtabs');
    const tabs = (sec && (sec.tabs || sec.views)) || [];
    const group = sec && sec.groups && sec.groups.find((g) => g.includes(name));
    const tabBtn = (v, on, label) => el('button', { 'data-view': v, class: on ? 'active' : null, text: label });
    sub.hidden = tabs.length < 2;
    sub.replaceChildren(...(sub.hidden ? [] : tabs.map((v) => tabBtn(v, v === name || !!(group && group[0] === v),
      sec.id === 'hero' && v === 'skills' ? t('tab.plans') : t('tab.' + v)))));
    sub.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const sub2 = document.getElementById('subtabs2');
    sub2.hidden = !group;
    sub2.classList.toggle('lined', !!group && group[0] === 'storage');
    // первая вкладка группы «Навыки» в игре называется «Звёздная карта»
    sub2.replaceChildren(...(group || []).map((v) => tabBtn(v, v === name,
      v === 'talents' ? t('tab.talents1') : v === 'storage' ? t('tab.items') : t('tab.' + v))));
    for (const btn of document.querySelectorAll('#tabs button')) btn.classList.toggle('active', !!sec && btn.dataset.section === sec.id);
    updateHero();
    // Каждый экран рисуется в свой контейнер: поздно ответивший async-view
    // не допишет карточки в уже открытый другой раздел.
    const root = document.getElementById('view');
    clear(root);
    const boot = el('div', { class: 'boot' }, el('span', { class: 'spin' }, '⏳'), ' …');
    const page = el('div', { class: 'page' });
    root.append(boot, page);
    if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
    window.scrollTo({ top: 0 });
    try {
      await views[name](page);
    } catch (err) {
      clear(page);
      page.append(el('div', { class: 'card' },
        el('h3', { text: '⚠ ' + (IA.t('ac.err') || 'Error') }),
        el('p', { class: 'muted', text: String(err && err.message || err) })));
      console.error(err);
    }
    boot.remove();
  }

  /* ============================== шапка персонажа ============================== */
  /* Оригинальные значки игры: локальная копия из AssetManifest (assets/game/),
     при нехватке — адрес игрового CDN. Никаких своих SVG и никаких эмодзи. */
  const CLASS_IMG = {
    1: 'images/icons/achievements/sword-shield.webp',
    2: 'images/icons/achievements/bow.webp',
    3: 'images/icons/achievements/staff.webp',
    4: 'images/icons/achievements/daggers.webp',
    5: 'images/icons/achievements/oak-leaf.webp',
  };
  const RES_IMG = { gold: 'images/coin.png', ruby: 'images/ruby.png', egg: 'images/pet_egg.webp', arc: 'images/icons/arcstone.webp' };
  /* Иконки нижней навигации — как на скриншотах самой игры:
     Бой — дракон, Персонаж — нагрудник, Гильдия — знамя, Питомцы — лапа, Активности — арка портала. */
  const NAV_ICON = {
    battle: 'images/icons/nav-combat.png',
    hero: 'images/icons/achievements/breastplate.webp',
    guild: 'images/icons/achievements/banner.webp',
    pets: 'images/icons/stats/pet.webp',
    acts: 'images/icons/achievements/dungeon-gate.webp',
    settings: 'images/icons/achievements/book.webp',
  };
  /* значки нижней навигации и кнопки настроек — игровые картинки (были свои SVG) */
  function fillNavIcons() {
    for (const btn of document.querySelectorAll('#tabs button[data-section]')) {
      const info = NAV_ICON[btn.dataset.section];
      const pill = btn.querySelector('.pill');
      if (info && pill) pill.replaceChildren(gicon(info, 'ico-img'));
    }
    const st = document.getElementById('btn-settings');
    if (st) st.replaceChildren(gicon(NAV_ICON.settings, 'ico-img'));
  }
  function gicon(paths, cls) {
    if (typeof paths === 'string') paths = paths ? [paths] : [];
    const box = document.createElement('span');
    box.className = 'gicon' + (cls ? ' ' + cls : '');
    const norm = (p) => 'images/' + String(p).replace(/^\/?assets\//, '').replace(/^\/?(static\/)?images\//, '');
    const set = window.IA_GAME_ASSETS;
    const srcs = [];
    for (const p of paths || []) {
      const n = norm(p);
      if (n === 'images/' || n.endsWith('images/')) continue;
      // пути вне манифеста в игре не существуют — не гадаем и не шлём 404
      if (set && !set.has(n)) continue;
      if (set) srcs.push('assets/game/' + n);
      srcs.push((IA.live && IA.live.img ? IA.live.img(n) : '') || '');
    }
    const uniq = [...new Set(srcs.filter(Boolean))];
    // ни картинки, ни эмодзи, ни SVG — просто пустой бокс
    if (!uniq.length) return box;
    const img = document.createElement('img');
    img.alt = ''; img.loading = 'lazy';
    let i = 0;
    img.addEventListener('error', () => {
      if (i < uniq.length) img.src = uniq[i++];
      else box.replaceChildren();
    });
    box.append(img);
    img.src = uniq[i++];
    return box;
  }
  // Шапка повторяет игровую. Числа персонажа — только из ответа вашего аккаунта
  // (ia3:hero пишет view-account), без аккаунта вместо них статус данных.
  function updateHero() {
    const hero = getJSON('ia3:hero', null) || {};
    const p = profile();
    const cls = hero.cls || p.cls || 1;
    document.getElementById('ava-icon').replaceChildren(gicon(CLASS_IMG[cls], 'ico-img'));
    // как в игре: у аватара — уровень персонажа (кольцо = опыт), в бирюзовой плашке — уровень монстров
    document.getElementById('ava-badge').textContent = hero.level != null ? String(hero.level) : '—';
    document.querySelector('.avatar').style.setProperty('--xp', (hero.levelProgress != null ? hero.levelProgress : 0) + '%');
    const title = document.getElementById('app-title');
    const nick = hero.name ? (hero.tag ? '[' + hero.tag + '] ' : '') + hero.name : t('app.title');
    title.replaceChildren(document.createTextNode(nick), el('span', { class: 'star', text: ' ★' }));
    document.getElementById('lvl-chip').textContent = hero.ml ? (IA.lang === 'ru' ? 'Ур. ' : 'Lv. ') + hero.ml : 'S3';
    document.getElementById('xp-fill').style.width = hero.killsReq > 0 ? Math.min(100, (hero.kills / hero.killsReq) * 100) + '%' : '0';
    updateSnapshotLine();
    const row = document.getElementById('res-row');
    clear(row);
    const res = (kind, val) => el('span', { class: 'res res-' + kind }, gicon(RES_IMG[kind], 'ico-img'), val == null ? '—' : fmtShort(val));
    row.append(res('gold', hero.gold), res('ruby', hero.rubies), res('egg', hero.eggs), el('span', { class: 'spacer' }), res('arc', hero.arcstone),
      el('button', { class: 'prem-btn', title: IA.lang === 'ru' ? 'Премиум' : 'Premium', 'aria-label': IA.lang === 'ru' ? 'Премиум' : 'Premium', onclick: () => IA.showPremium && IA.showPremium() }));
  }
  function fmtShort(n) {
    n = +n;
    if (isNaN(n)) return '—';
    for (const [v, s] of [[1e9, 'B'], [1e6, 'M'], [1e3, IA.lang === 'ru' ? 'К' : 'K']]) {
      if (Math.abs(n) >= v * (s === 'B' || s === 'M' ? 1 : 10)) return (n / v).toLocaleString(IA.lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 2 }) + s;
    }
    return String(n);
  }

  /* ============================== lang ============================== */
  function applyLang() {
    document.documentElement.lang = IA.lang;
    document.querySelectorAll('#tabs button').forEach((b) => {
      b.querySelector('.lbl').textContent = t('nav.' + b.dataset.section);
    });
        document.getElementById('btn-stats').textContent = t('nav.stats');
    if (IA.updateSeasonBtn) IA.updateSeasonBtn();
    document.getElementById('foot-text').textContent = t('foot');
    if (IA.data && IA.data.meta) updateHero();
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
    const hero = getJSON('ia3:hero', null);
    const date = (d) => new Date(d).toLocaleDateString(IA.lang === 'ru' ? 'ru-RU' : 'en-GB');
    let text = '';
    if (hero && hero.killsReq > 0) text = fmtShort(hero.kills) + '/' + fmtShort(hero.killsReq);
    else if (live) text = `${t('live')} · ${date(live.at)}`;
    else if (meta) text = `${t('snap')} · ${date(meta.builtAt)}`;
    document.getElementById('meta-snapshot').textContent = text;
  }

  /* ============================== boot ============================== */
  async function start() {
    IA.lang = lsGet('ia3:lang') || 'ru';
    applyLang();
    fillNavIcons();
    document.getElementById('btn-season').addEventListener('click', () => IA.showSeasonSwitch && IA.showSeasonSwitch());
    document.getElementById('btn-settings').addEventListener('click', () => activate('account'));
    document.getElementById('btn-stats').addEventListener('click', () => IA.showStats());
    /* Кружок уровня слева сверху открывает раздел «Трансляция»: живой онлайн-
       сеанс с IdleArc.com (подключение/токен внутри раздела, быстрые действия
       и журнал кликов). */
    const avaEl = document.querySelector('.avatar');
    if (avaEl) {
      const openAuth = () => activate('broadcast');
      avaEl.addEventListener('click', openAuth);
      avaEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAuth(); } });
      avaEl.title = IA.lang === 'ru' ? 'Трансляция' : 'Broadcast';
      avaEl.setAttribute('aria-label', IA.lang === 'ru' ? 'Трансляция (онлайн-сеанс с игрой)' : 'Broadcast (live game session)');
    }
    for (const id of ['subtabs', 'subtabs2']) document.getElementById(id).addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-view]');
      if (btn) activate(btn.dataset.view);
    });
    document.getElementById('tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-section]');
      if (btn) {
        const sec = SECTIONS.find((s) => s.id === btn.dataset.section);
        activate(sectionTab[sec.id] || sec.views[0]);
      }
    });
    document.getElementById('btn-refresh-top').addEventListener('click', async () => {
      try {
        const payload = await fetchLiveConfig();
        await loadData();
        IA.live.reset();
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
      activate(location.hash.slice(1) || (IA.live.hasToken() ? 'now' : 'advice'));
      // Как официальный клиент: dashboard — при старте и при возврате фокуса/видимости
      // (resume), без периодического поллинга. В бою ресурсы шапки обновляет тик (награды).
      const sync = () => { if (IA.live.hasToken() && !document.hidden) IA.live.dashboard(0).catch(() => {}); };
      sync();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
      window.addEventListener('focus', sync);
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
    el, clear, toast, fmtNum, fmtPct, lsGet, lsSet, getJSON, setJSON, keepScroll,
    profile, setProfile, loadData, fetchLiveConfig, clearLiveConfig,
    CLASS_IMG, registerView, activate, updateHero, start, applyLang, updateSnapshotLine, setLang, gicon,
  };
})();
