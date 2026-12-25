/* Данные: обновление с сервера игры, подключение аккаунта (собственный токен), о приложении. */
(function () {
  'use strict';
  const { el, clear, t, toast, getJSON, setJSON } = IA;

  const AKEY = 'ia3:account:v1';

  // Пользователь может вставить либо голый токен, либо весь JSON ответа
  // логина ({"token":...}) — приводим к голому токену.
  function normalizeToken(raw) {
    const v = String(raw || '').trim();
    if (!v) return '';
    try {
      const o = JSON.parse(v);
      if (o && typeof o === 'object' && !Array.isArray(o)) {
        const keys = ['token', 'auth_token', 'access_token', 'jwt', 'api_token'];
        for (const k of keys) if (typeof o[k] === 'string' && o[k].length > 20) return o[k];
        if (o.data && typeof o.data === 'object') {
          for (const k of keys) if (typeof o.data[k] === 'string' && o.data[k].length > 20) return o.data[k];
        }
        for (const k of Object.keys(o)) {
          const s = o[k];
          if (typeof s === 'string' && s.length > 40 && !/\s/.test(s)) return s;
        }
      }
    } catch (e) { /* не JSON — считаем голым токеном */ }
    return v;
  }

  async function render(root) {
    const meta = IA.data.meta || {};
    const live = IA.data.live || null;

    /* ---------- снапшот / live ---------- */
    const dataCard = el('div', { class: 'card' }, el('h3', {}, t('ac.data')));
    const status = el('div', { class: 'row' },
      el('span', { class: 'chip ' + (live ? 'good' : 'plain'), text: (live ? t('live') : t('snap')) + ' · ' + (live ? (live.version || '').slice(0, 40) : new Date(meta.builtAt || Date.now()).toLocaleString()) }),
      meta.seasonVersion ? el('span', { class: 'chip violet', text: 'S' + meta.seasonVersion + ' · android build ' + (meta.androidBuild || '?') }) : null,
      el('span', { class: 'chip plain', text: 'star map rev ' + (meta.starmapRevision || '?') }),
      el('span', { class: 'chip plain', text: 'skills rev ' + (meta.classesRevision || '?') }));
    dataCard.append(status);
    dataCard.append(el('p', { class: 'small muted', text: t('ac.fetch_hint') }));
    const fetchBtn = el('button', { class: 'btn primary', onclick: onFetch }, '⟳ ' + t('ac.fetch'));
    const resetBtn = el('button', { class: 'btn', onclick: () => { IA.clearLiveConfig(); toast(IA.lang === 'ru' ? 'Возврат к встроенным данным' : 'Reverted to bundled data'); location.reload(); } },
      IA.lang === 'ru' ? 'К встроенным' : 'To bundled');
    dataCard.append(el('div', { class: 'row' }, fetchBtn, resetBtn));
        if (live) dataCard.append(el('p', { class: 'small', html: `${t('st.live_updated')} · <code>${String(live.version || '').slice(0, 96)}</code> · ${new Date(live.at).toLocaleString()}` }));
    async function onFetch() {
      fetchBtn.disabled = true;
      try {
        const payload = await IA.fetchLiveConfig();
        await IA.loadData();
        IA.updateSnapshotLine();
        toast(t('st.live_updated') + ' · ' + String(payload.version || '').slice(0, 60));
        clear(root); render(root);
      } catch (e) {
        toast((IA.lang === 'ru' ? 'Не удалось: ' : 'Failed: ') + e.message, 4500);
      } finally { fetchBtn.disabled = false; }
    }

    /* ---------- аккаунт ---------- */
    const accCard = el('div', { class: 'card' }, el('h3', {}, t('ac.account')));
    accCard.append(el('p', { class: 'small muted', text: t('ac.link_hint') }));
    const acc = getJSON(AKEY, null);
    const dashBox = el('div', {});
    let dashKey = null; // объявлено до onSync: вызов ниже иначе ловит TDZ
    if (!acc || !acc.token) {
      const inpEmail = el('input', { type: 'email', placeholder: 'you@mail.com', style: 'width:200px' });
      const inpPass = el('input', { type: 'password', placeholder: '••••••••', style: 'width:170px' });
      const inpToken = el('input', { type: 'text', placeholder: 'token…', style: 'flex:1;min-width:200px' });
      const loginBtn = el('button', { class: 'btn primary', onclick: onLogin }, t('ac.login'));
      const tokenBtn = el('button', { class: 'btn', onclick: () => {
        const v = normalizeToken(inpToken.value);
        if (!v) return;
        setJSON(AKEY, { token: v, at: Date.now() });
        toast(IA.lang === 'ru' ? 'Токен сохранён на устройстве' : 'Token stored on device');
        clear(root); render(root);
      } }, IA.lang === 'ru' ? 'Сохранить токен' : 'Save token');
      accCard.append(el('div', { class: 'grid c2' },
        el('div', { class: 'row' },
          el('label', { class: 'field' }, t('ac.email'), inpEmail),
          el('label', { class: 'field' }, t('ac.password'), inpPass),
          loginBtn),
        el('div', { class: 'row' },
          el('label', { class: 'field', style: 'flex:1' }, t('ac.token'), inpToken),
          tokenBtn)));
      accCard.append(el('p', { class: 'small muted', text: t('ac.token_hint') }));
      async function onLogin() {
        loginBtn.disabled = true;
        try {
          const r = await fetch('https://idlearc.com/api/login', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ email: inpEmail.value.trim(), password: inpPass.value, device_name: 'IdleArc Advisor PWA' }),
          });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const j = await r.json();
          const token = j.token || j.access_token || j.auth_token ||
            (j.data && (j.data.token || j.data.auth_token || j.data.access_token));
          if (!token) throw new Error('no token in response');
          setJSON(AKEY, { token, email: inpEmail.value.trim(), at: Date.now() });
          toast(IA.lang === 'ru' ? 'Аккаунт подключён' : 'Account linked');
          clear(root); render(root);
        } catch (e) {
          toast((IA.lang === 'ru' ? 'Ошибка входа: ' : 'Login failed: ') + e.message + (e.message.includes('Failed to fetch') ? ' (CORS/сеть — попробуйте APK)' : ''), 5000);
        } finally { loginBtn.disabled = false; }
      }
    } else {
      accCard.append(el('div', { class: 'row' },
        el('span', { class: 'chip good', text: '✓ ' + (acc.email || 'token') }),
        el('button', { class: 'btn small', onclick: onSync }, '⟳ ' + t('ac.sync')),
        el('button', { class: 'btn small', onclick: () => { try { localStorage.removeItem(AKEY); localStorage.removeItem('ia3:hero'); localStorage.removeItem('ia3:active-char'); localStorage.removeItem('ia3:roster:v2'); } catch {} IA.updateHero(); if (IA.updateSeasonBtn) IA.updateSeasonBtn(); clear(root); render(root); } }, t('ac.logout'))));
      accCard.append(dashBox);
      await onSync(true);
    }

    async function onSync(silent) {
      const acc2 = getJSON(AKEY, null);
      if (!acc2 || !acc2.token) return;
      if (!silent || dashKey == null) dashBox.replaceChildren(el('p', { class: 'muted small' }, '…'));
      try {
        const dash = await apiGet('/api/dashboard', acc2.token);
        // Остальные официальные read-эндпоинты — параллельно, каждый независимо:
        // сбой одного не ломает синхронизацию.
        const [inv, gems, dungeon, guild, constell, realm] = await Promise.all([
          apiGet('/api/inventory?page=1', acc2.token).catch(() => null),
          apiGet('/api/gems', acc2.token).catch(() => null),
          apiGet('/api/dungeon', acc2.token).catch(() => null),
          apiGet('/api/guild', acc2.token).catch(() => null),
          apiGet('/api/constellations', acc2.token).catch(() => null),
          apiGet('/api/realm/status', acc2.token).catch(() => null),
        ]);
        IA.live.ingest(dash);
        IA.saveRoster(realm);
        const k = IA.live.key([dash, inv, gems, dungeon, guild, constell, realm]);
        if (silent && k === dashKey) return;
        if (IA.keepScroll(() => drawDash(dash, { inv, gems, dungeon, guild, constell, realm }))) dashKey = k;
        if (!silent) toast(IA.lang === 'ru' ? 'Данные обновлены' : 'Data synced');
      } catch (e) {
        if (silent && dashKey != null) return; // поллинг: не затираем хороший экран ошибкой сети
        dashBox.replaceChildren(el('div', { class: 'note bad' },
          (IA.lang === 'ru' ? 'Не удалось прочитать аккаунт: ' : 'Failed to read account: ') + e.message,
          el('div', { class: 'small' }, IA.lang === 'ru'
            ? 'Если браузер блокирует запрос (CORS) — откройте APK: там WebView не ограничивает официальный API.'
            : 'If the browser blocks the request (CORS) — open the APK: WebView does not restrict the official API.')));
      }
    }
    function drawDash(d, extra) {
      const { inv, gems, dungeon, guild, constell, realm } = extra || {};
      const tiles = el('div', { class: 'stat-tiles' });
      const tile = (lbl, val) => el('div', { class: 'stat-tile' }, el('div', { class: 'lbl', text: lbl }), el('div', { class: 'val', text: String(val) }));
      const num = (v) => (v == null ? '—' : IA.fmtNum(+v));
      tiles.append(
        tile('Class', (d.characterClassName || IA.clsName(d.characterClassId || 1)) + (d.characterClassId ? ' (' + d.characterClassId + ')' : '')),
        tile(t('common.level'), num(d.level)),
        tile('Gear score', num(d.gear_score)),
        tile('ML', num(d.monsterLevel)),
        tile('Max HP', num(d.maxHealth)),
        tile('Attack', d.attackDamage ? num(d.attackDamage.min) + '–' + num(d.attackDamage.max) : '—'),
        tile('DR %', num(d.damageReduction)),
        tile('Crit %', num(d.criticalStrikeChance)),
      );
      const bs = d.bonusStats || {};
      const tiles2 = el('div', { class: 'stat-tiles', style: 'margin-top:8px' },
        tile('Crit dmg', num(bs.criticalDamage ?? d.criticalDamage)),
        tile('Double hit %', num(d.doubleHitChance)),
        tile('Double dmg %', num(d.doubleDamageChance)),
        tile('Gold %', num(bs.goldGainPercent)),
        tile('Exp %', num(bs.expGainPercent)),
        tile('Item drop %', num(bs.totalItemDropChance)),
        tile('Life on hit', num(bs.lifeOnHit)),
        tile('Life on kill', num(bs.lifeOnKill)));
      const prim = bs.primaryStats || {};
      const tiles3 = el('div', { class: 'stat-tiles', style: 'margin-top:8px' },
        tile('Str', num(prim.strength?.value)), tile('Dex', num(prim.dexterity?.value)), tile('Int', num(prim.intelligence?.value)),
        tile('Dodge %', num(prim.dexterity?.dodge_chance)));
      dashBox.replaceChildren(
        el('h4', { text: t('ac.dashboard') }),
        el('button', { class: 'btn', style: 'margin:8px 0', onclick: () => IA.showSeasonSwitch() }, '⇄ ' + (IA.lang === 'ru' ? 'Сменить персонажа' : 'Switch character')),
        tiles, tiles2, tiles3,
        inv ? el('p', { class: 'small muted', text: (IA.lang === 'ru' ? 'Инвентарь: ' : 'Inventory: ') + (inv.total_count ?? inv.items?.length ?? '?') + (IA.lang === 'ru' ? ' предметов (стр.1)' : ' items (page 1)') }) : null,
        el('div', { class: 'row' },
          el('span', { class: 'chip ' + (gems ? 'good' : 'plain'), text: '/api/gems' + (gems ? ' ✓' : ' —') }),
          el('span', { class: 'chip ' + (dungeon ? 'good' : 'plain'), text: '/api/dungeon' + (dungeon ? ' ✓' : ' —') }),
          el('span', { class: 'chip ' + (guild ? 'good' : 'plain'), text: '/api/guild' + (guild ? ' ✓' : ' —') }),
          el('span', { class: 'chip ' + (constell ? 'good' : 'plain'), text: '/api/constellations' + (constell ? ' ✓' : ' —') }),
          el('span', { class: 'chip ' + (realm ? 'good' : 'plain'), text: '/api/realm/status' + (realm ? ' ✓' : ' —') })),
        el('p', { class: 'small muted' }, 'Источник: официальные /api/* с Bearer-токеном (только чтение ваших данных).'));
    }

    /* ---------- OTA / APK ---------- */
    const otaCard = el('div', { class: 'card' }, el('h3', {}, 'APK / OTA'));
    otaCard.append(el('p', { class: 'small muted' }, IA.lang === 'ru'
      ? 'APK собирается GitHub Actions и публикуется в Releases. Манифест обновления: releases/ota-manifest.json (ссылка внутри APK проверяется при запуске).'
      : 'The APK is built by GitHub Actions and published to Releases. Update manifest: releases/ota-manifest.json (checked by the APK on start).'));
    const otaBox = el('div', {});
    otaCard.append(otaBox);
    otaBox.append(el('p', { class: 'muted small' }, '…'));
    (async () => {
      try {
        const r = await fetch('https://github.com/AlfaGideon/IdleArcNewSeason3/releases/latest/download/ota-manifest.json', { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const m = await r.json();
        otaBox.replaceChildren(el('div', { class: 'kv' },
          el('span', { class: 'k', text: 'versionName' }), el('span', { text: m.versionName || '—' }),
          el('span', { class: 'k', text: 'versionCode' }), el('span', { text: String(m.versionCode ?? '—') }),
          el('span', { class: 'k', text: 'url' }), el('span', {}, el('a', { href: m.url, target: '_blank', rel: 'noopener', text: m.url || '—' })),
          el('span', { class: 'k', text: 'sha256' }), el('span', { class: 'small', text: (m.sha256 || '—').slice(0, 24) + '…' })));
      } catch (e) {
        otaBox.replaceChildren(el('p', { class: 'muted small' }, (IA.lang === 'ru' ? 'Манифест пока недоступен: ' : 'Manifest not available yet: ') + e.message));
      }
    })();

    /* ---------- о приложении ---------- */
    const about = el('div', { class: 'card' }, el('h3', {}, t('st.about')));
    about.append(el('ul', { class: 'plain small' },
      el('li', { text: IA.lang === 'ru' ? 'Источники: официальный /api/config/game, официальные планировщики idlearc.com/planners/*, официальные патч-ноты Season 3.' : 'Sources: official /api/config/game, official idlearc.com/planners/*, official Season 3 patch notes.' }),
      el('li', { text: IA.lang === 'ru' ? 'Никаких фанатских вики и неофициальных данных. Формулы — только из официального конфига.' : 'No fan wikis or unofficial data. Formulas come from the official config only.' }),
      el('li', { text: IA.lang === 'ru' ? 'Подключение аккаунта читает только ваши данные через официальный API с вашим токеном. Никакой автоматизации.' : 'Account linking only reads YOUR data via the official API with your token. No automation.' }),
      el('li', { text: IA.lang === 'ru' ? 'Неофициальное приложение-помощник. IdleArc — товарный знак Mikhael Studio.' : 'Unofficial helper app. IdleArc is a trademark of Mikhael Studio.' })));
    const langRow = el('div', { class: 'row' },
      el('span', { class: 'muted small', text: t('st.lang') + ':' }),
      el('button', { class: 'btn small' + (IA.lang === 'ru' ? ' primary' : ''), onclick: () => IA.setLang('ru') }, 'RU'),
      el('button', { class: 'btn small' + (IA.lang === 'en' ? ' primary' : ''), onclick: () => IA.setLang('en') }, 'EN'));
    about.append(langRow);

    root.append(dataCard, accCard, otaCard, about);
  }

  async function apiGet(path, token) {
    const r = await fetch('https://idlearc.com' + path, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
    if (r.status === 401) throw new Error('401 — токен истёк');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  /* Панель авторизации на кружке уровня в шапке: вход по email/паролю или
     вставкой токена — та же логика, что на экране аккаунта, но в один тап. */
  IA.openAuthPanel = () => {
    const ru = IA.lang === 'ru';
    if (!IA.ui || !IA.ui.modal) { IA.activate('account'); return; }
    const closePanel = () => { if (document.querySelectorAll) document.querySelectorAll('.gmodal').forEach((m) => m.remove()); };
    const refresh = () => { if (IA.updateHero) IA.updateHero(); if (IA.updateSeasonBtn) IA.updateSeasonBtn(); };
    const afterAuth = async (msg) => {
      try { if (IA.live.reset) IA.live.reset(); await IA.live.dashboard(0); } catch (e) { /* токен сохранён, синк позже */ }
      refresh();
      closePanel();
      toast(msg);
    };
    const acc = getJSON(AKEY, null);
    const hero = getJSON('ia3:hero', null) || {};
    const kids = [];
    if (acc && acc.token) {
      const ml = hero.ml != null ? hero.ml : (IA.profile ? IA.profile().ml : null);
      kids.push(el('div', { class: 'row' },
        el('span', { class: 'chip good', text: '✓ ' + (acc.email || 'token') }),
        hero.name ? el('span', { class: 'small muted', text: hero.name + (hero.level != null ? ' · lvl ' + hero.level : '') + (ml != null ? ' · ML ' + ml : '') }) : null));
      kids.push(el('p', { class: 'small muted', text: ru
        ? 'Аккаунт подключён: приложение читает только ваши данные официальным API по вашему токену. Действия в игре — только по вашим кнопкам.'
        : 'Account linked: the app only reads your data via the official API with your token. In-game actions happen only via your buttons.' }));
      kids.push(el('div', { class: 'row' },
        el('button', { class: 'btn primary small', onclick: async (e) => {
          if (e.currentTarget) e.currentTarget.disabled = true;
          try { await IA.live.dashboard(0); refresh(); toast(ru ? 'Данные обновлены' : 'Data synced'); }
          catch (err) { toast((ru ? 'Ошибка: ' : 'Error: ') + err.message, 4500); }
        } }, '⟳ ' + t('ac.sync')),
        el('button', { class: 'btn small', onclick: () => { closePanel(); IA.activate('account'); } }, ru ? 'Экран аккаунта' : 'Account screen'),
        el('button', { class: 'btn small', onclick: () => {
          try { localStorage.removeItem(AKEY); localStorage.removeItem('ia3:hero'); localStorage.removeItem('ia3:active-char'); localStorage.removeItem('ia3:roster:v2'); } catch {}
          refresh(); closePanel(); toast(ru ? 'Аккаунт отключён на этом устройстве' : 'Account unlinked on this device');
        } }, t('ac.logout'))));
    } else {
      const inpEmail = el('input', { type: 'email', placeholder: 'you@mail.com', style: 'width:100%' });
      const inpPass = el('input', { type: 'password', placeholder: '••••••••', style: 'width:100%' });
      const loginBtn = el('button', { class: 'btn primary', style: 'width:100%', onclick: onLogin }, t('ac.login'));
      const inpToken = el('input', { type: 'text', placeholder: 'token…', style: 'width:100%' });
      kids.push(
        el('p', { class: 'small muted', text: t('ac.link_hint') }),
        el('label', { class: 'field' }, t('ac.email'), inpEmail),
        el('label', { class: 'field' }, t('ac.password'), inpPass),
        loginBtn,
        el('label', { class: 'field' }, t('ac.token'), inpToken),
        el('button', { class: 'btn', style: 'width:100%', onclick: () => {
          const v = normalizeToken(inpToken.value);
          if (!v) { toast(ru ? 'Вставьте токен' : 'Paste a token', 3000); return; }
          setJSON(AKEY, { token: v, at: Date.now() });
          afterAuth(ru ? 'Токен сохранён — аккаунт подключён' : 'Token saved — account linked');
        } }, ru ? 'Сохранить токен' : 'Save token'),
        el('p', { class: 'small muted', text: t('ac.token_hint') }));
      async function onLogin() {
        loginBtn.disabled = true;
        try {
          const r = await fetch('https://idlearc.com/api/login', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ email: inpEmail.value.trim(), password: inpPass.value, device_name: 'IdleArc Advisor PWA' }),
          });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const j = await r.json();
          const token = j.token || j.access_token || j.auth_token ||
            (j.data && (j.data.token || j.data.auth_token || j.data.access_token));
          if (!token) throw new Error('no token in response');
          setJSON(AKEY, { token, email: inpEmail.value.trim(), at: Date.now() });
          afterAuth(ru ? 'Аккаунт подключён' : 'Account linked');
        } catch (e) {
          toast((ru ? 'Ошибка входа: ' : 'Login failed: ') + e.message + (e.message.includes('Failed to fetch') ? ' (CORS/сеть — попробуйте APK)' : ''), 5000);
        } finally { loginBtn.disabled = false; }
      }
    }
    IA.ui.modal(ru ? 'Авторизация IdleArc' : 'IdleArc authorization', ...kids);
  };

  IA.registerView('account', render);
})();
