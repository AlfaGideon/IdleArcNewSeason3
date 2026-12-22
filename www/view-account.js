/* Данные: обновление с сервера игры, подключение аккаунта (собственный токен), о приложении. */
(function () {
  'use strict';
  const { el, clear, t, toast, getJSON, setJSON } = IA;

  const AKEY = 'ia3:account:v1';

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
    // объявлено до первого onSync: иначе TDZ «Cannot access 'first' before initialization»
    const first = (...vals) => vals.find((v) => v != null && v !== '');
    const accCard = el('div', { class: 'card' }, el('h3', {}, t('ac.account')));
    accCard.append(el('p', { class: 'small muted', text: t('ac.link_hint') }));
    const acc = getJSON(AKEY, null);
    const dashBox = el('div', {});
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
        el('button', { class: 'btn small', onclick: () => { try { localStorage.removeItem(AKEY); localStorage.removeItem('ia3:hero'); localStorage.removeItem('ia3:active-char'); localStorage.removeItem('ia3:roster:v1'); } catch {} IA.updateHero(); if (IA.updateSeasonBtn) IA.updateSeasonBtn(); clear(root); render(root); } }, t('ac.logout'))));
      accCard.append(dashBox);
      await onSync(true);
    }

    async function onSync(silent) {
      const acc2 = getJSON(AKEY, null);
      if (!acc2 || !acc2.token) return;
      dashBox.replaceChildren(el('p', { class: 'muted small' }, '…'));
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
        applyActiveProfile(dash, realm);
        IA.live.ingest(dash);
        saveRoster(dash, realm);
        drawDash(dash, { inv, gems, dungeon, guild, constell, realm });
        if (!silent) toast(IA.lang === 'ru' ? 'Данные обновлены' : 'Data synced');
      } catch (e) {
        dashBox.replaceChildren(el('div', { class: 'note bad' },
          (IA.lang === 'ru' ? 'Не удалось прочитать аккаунт: ' : 'Failed to read account: ') + e.message,
          el('div', { class: 'small' }, IA.lang === 'ru'
            ? 'Если браузер блокирует запрос (CORS) — откройте APK: там WebView не ограничивает официальный API.'
            : 'If the browser blocks the request (CORS) — open the APK: WebView does not restrict the official API.')));
      }
    }
    async function onSwitch(charId, btn) {
      btn.disabled = true;
      try {
        await switchTo(charId);
        toast(t('ac.switched'));
        clear(root); render(root);
      } catch (e) {
        toast(t('ac.switch_fail') + ': ' + e.message, 5500);
        btn.disabled = false;
      }
    }
    function rosterSection(d, realm) {
      const list = rosterOf(d, realm);
      if (!list.length) {
        const keys = Object.keys(d || {}).slice(0, 50);
        return el('details', { class: 'small muted', style: 'margin:6px 0' },
          el('summary', { text: t('ac.no_roster') }),
          el('pre', { style: 'white-space:pre-wrap;font-size:11px', text: 'dashboard: ' + keys.join(', ') }));
      }
      const box = el('div', { style: 'margin:8px 0' },
        el('div', { class: 'small muted', text: t('ac.roster') + ' · ' + t('ac.char_profile') }));
      const grid = el('div', { class: 'roster-cards' });
      const mlActive = d.monster_level || d.monsterLevel || null;
      for (const c of list) {
        const kind = c.kind === 'seasonal' || c.kind === 'permanent' ? c.kind : null;
        const card = el('div', { class: 'char-card' + (kind ? ' ' + kind : '') + (c.active ? ' active' : '') });
        if (kind) {
          card.append(el('span', { class: 'char-badge ' + kind,
            text: (kind === 'seasonal' ? '🔥 ' + t('ac.seasonal') : '⚙ ' + t('ac.permanent')) }));
        }
        card.append(
          el('div', { class: 'char-cls', text: c.clsName || IA.clsName(c.cls || 1) }),
          c.name ? el('div', { class: 'char-sub', text: c.name }) : null,
          el('div', { class: 'char-lvl-label', text: t('common.level') }),
          el('div', { class: 'char-lvl', text: c.level != null ? String(c.level) : '—' }),
          (c.monster_level || (c.active && mlActive))
            ? el('div', { class: 'char-ml', text: t('ac.ml') + ' ' + (c.monster_level || mlActive) }) : null,
        );
        const btns = el('div', { class: 'char-btns' });
        if (c.active) {
          btns.append(el('span', { class: 'btn', style: 'cursor:default;color:#ffd493;border-color:rgba(240,165,60,.55)',
            text: '✓ ' + t('ac.playing') }));
        } else if (c.id != null) {
          const b = el('button', { class: 'btn primary', onclick: (ev) => onSwitch(c.id, ev.currentTarget) },
            '▶ ' + t('ac.play'));
          btns.append(b);
        }
        card.append(btns);
        grid.append(card);
      }
      box.append(grid);
      return box;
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
        rosterSection(d, realm),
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

  /* ================= Смена персонажа: кнопка сезона в топбаре ================= */
  const RKEY = 'ia3:roster:v1';
  // объявлено до первого onSync: иначе TDZ «Cannot access 'first' before initialization»
  const first = (...vals) => vals.find((v) => v != null && v !== '');
  async function apiGet(path, token) {
    const r = await fetch('https://idlearc.com' + path, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
    if (r.status === 401) throw new Error('401 — токен истёк');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
    /* ---------- персонажи (сезонный + постоянный) ---------- */
    function activeCharId(dash, realm) {
      return first(dash && (dash.character_id ?? dash.characterId ?? dash.active_character_id),
        realm && (realm.active_character_id ?? realm.character_id ?? realm.active_character?.id ?? realm.active?.id));
    }
    function normChar(x, activeId) {
      if (x == null) return null;
      if (typeof x === 'number' || typeof x === 'string') {
        return { id: x, name: null, cls: null, clsName: null, level: null, active: activeId != null && String(x) === String(activeId), kind: null };
      }
      if (typeof x !== 'object') return null;
      const inner = (x.character && typeof x.character === 'object') ? x.character : null;
      const s = inner || x;
      const id = first(s.character_id, s.characterId, s.id, x.character_id, x.id);
      const name = first(s.name, s.character_name, s.characterName, s.nick, x.name);
      const cls = first(s.class_id, s.classId, s.character_class_id, s.characterClassId, s.cls, x.class_id);
      const clsName = first(s.class_name, s.characterClassName, x.class_name);
      const level = first(s.level, s.character_level, s.characterLevel, x.level);
      const ml = first(s.monster_level, s.monsterLevel, x.monster_level);
      if (id == null && name == null && cls == null) return null;
      let kind = null;
      if (s.seasonal === true || s.type === 'seasonal' || s.realm === 'seasonal') kind = 'seasonal';
      else if (s.permanent === true || s.type === 'permanent' || s.realm === 'permanent') kind = 'permanent';
      const active = s.active ?? s.is_active ?? s.isActive
        ?? (activeId != null && id != null && String(id) === String(activeId));
      return { id, name, cls, clsName, level: level ?? null, monster_level: ml ?? null, active: !!active, kind };
    }
    function rosterOf(dash, realm) {
      const aid = activeCharId(dash, realm);
      const out = []; const seen = new Set();
      /* тип мира: из полей объекта, иначе — по источнику: официальные ключи
         seasonal_characters_* = сезонные; остальные списки = постоянные,
         если в ответе вообще есть сезонные слоты. */
      const hadSeasonal = [dash, realm].some((src) => src && typeof src === 'object'
        && ['seasonal_characters_current', 'seasonal_characters_archived']
          .some((k) => Array.isArray(src[k]) && src[k].length));
      const push = (x, srcKey) => {
        const c = normChar(x, aid);
        if (!c) return;
        if (!c.kind && srcKey && srcKey.startsWith('seasonal_')) c.kind = 'seasonal';
        else if (!c.kind && hadSeasonal && srcKey && !srcKey.startsWith('seasonal_')) c.kind = 'permanent';
        const key = c.id != null ? 'id:' + c.id : `${c.name}|${c.cls}`;
        if (seen.has(key)) return;
        seen.add(key); out.push(c);
      };
      for (const src of [dash, realm]) {
        if (!src || typeof src !== 'object') continue;
        for (const k of ['seasonal_characters_current', 'seasonal_characters_archived',
          'roster', 'characters', 'character_list']) {
          if (Array.isArray(src[k])) src[k].forEach((x) => push(x, k));
        }
        if (Array.isArray(src.slots)) src.slots.forEach((x) => push(x, 'slots'));
      }
      // Если активный персонаж есть в dashboard, а списка нет — покажем его одного.
      if (!out.length) {
        const single = normChar({
          character_id: dash && (dash.character_id ?? dash.characterId),
          name: dash && (dash.character_name ?? dash.characterName),
          class_id: dash && dash.characterClassId, class_name: dash && dash.characterClassName,
          level: dash && dash.level, active: true,
        }, aid);
        if (single && (single.id != null || single.name)) out.push(single);
      }
      return out;
    }
    function applyActiveProfile(dash, realm) {
      const aid = activeCharId(dash, realm);
      if (aid == null) return;
      IA.lsSet('ia3:active-char', String(aid));
      const cls = first(dash && (dash.characterClassId ?? dash.class_id));
      // ML — уровень монстров; уровень персонажа берём, только если ML не пришёл
      const lvl = first(dash && (dash.monster_level ?? dash.monsterLevel), dash && dash.level);
      const np = { ...IA.profile() };
      if (cls) np.cls = cls;
      if (lvl) np.ml = lvl;
      setJSON('ia3:profile:' + aid, np);
    }
    function switchErr(j, status) {
      const msg = String((j && (j.message || j.error || j.code)) || '');
      const ru = IA.lang === 'ru';
      const map = {
        'error.swap_cooldown_active': ru ? 'кулдаун переключения — подождите' : 'switch cooldown — wait a bit',
        'error.swap_already_active': ru ? 'этот персонаж уже активен' : 'this character is already active',
        'error.swap_character_not_found': ru ? 'персонаж не найден' : 'character not found',
        'error.no_active_season': ru ? 'нет активного сезона' : 'no active season',
        'error.seasonal_reset_cooldown': ru ? 'кулдаун сброса сезона' : 'seasonal reset cooldown',
        'error.character_slots_disabled': ru ? 'слоты персонажей отключены' : 'character slots disabled',
        'error.no_free_slot': ru ? 'нет свободного слота' : 'no free slot',
        'error.character_slot_cap_reached': ru ? 'достигнут лимит слотов' : 'slot cap reached',
        'error.character_slot_no_permanent': ru ? 'нужен постоянный персонаж' : 'permanent character required',
        'error.parked_character_not_found': ru ? 'припаркованный персонаж не найден' : 'parked character not found',
        'error.character_missing': ru ? 'персонаж не найден' : 'character missing',
      };
      for (const k of Object.keys(map)) if (msg.includes(k)) return map[k];
      return msg || ('HTTP ' + status);
    }

  /* ——— переключение (и кнопка в топбаре, и ростер в «Данных») ——— */
  async function switchTo(charId) {
    const acc2 = getJSON(AKEY, null);
    if (!acc2 || !acc2.token) throw new Error('no-token');
    const r = await fetch('https://idlearc.com/api/realm/switch', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + acc2.token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ character_id: charId }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(switchErr(j, r.status));
    IA.live.reset();
    const rc = getJSON(RKEY, null);
    if (rc && Array.isArray(rc.list)) {
      rc.activeId = String(charId);
      rc.list = rc.list.map((c) => ({ ...c, active: c.id != null && String(c.id) === String(charId) }));
      setJSON(RKEY, rc);
    }
    updateSeasonBtn();
  }
  function saveRoster(dash, realm) {
    try {
      const list = rosterOf(dash, realm);
      const activeId = activeCharId(dash, realm);
      // не затираем непустой кэш пустым ответом — кнопка не должна пропадать
      if (!list.length) {
        const old = getJSON(RKEY, null);
        if (old && Array.isArray(old.list) && old.list.length) { updateSeasonBtn(); return; }
      }
      setJSON(RKEY, { at: Date.now(), list, activeId: activeId != null ? String(activeId) : '' });
      updateSeasonBtn();
    } catch (e) { /* кэш ростера не критичен */ }
  }
  function activeKind() {
    const r = getJSON(RKEY, null);
    if (!r || !Array.isArray(r.list) || !r.list.length) return null;
    const c = r.list.find((x) => x.id != null && String(x.id) === String(r.activeId));
    return (c && c.kind) || null;
  }
  function updateSeasonBtn() {
    const btn = document.getElementById('btn-season');
    if (!btn) return;
    const acc = getJSON(AKEY, null);
    const r = getJSON(RKEY, null);
    if (!acc || !acc.token || !r || !Array.isArray(r.list) || !r.list.length) { btn.hidden = true; return; }
    const kind = activeKind();
    const ru = IA.lang === 'ru';
    btn.hidden = false;
    btn.textContent = kind === 'seasonal' ? '🔥 ' + (ru ? 'С3' : 'S3')
      : kind === 'permanent' ? '⚙ ' + (ru ? 'Пост.' : 'Perm.') : '👤';
    btn.title = ru ? 'Сменить персонажа' : 'Switch character';
  }
  /* ——— модалка «Сменить персонажа» (игровой эталон: две карточки) ——— */
  function drawSeasonModal(r) {
    const ru = IA.lang === 'ru';
    const cards = r.list.map((c) => {
      const kind = c.kind === 'seasonal' || c.kind === 'permanent' ? c.kind : null;
      const card = el('div', { class: 'switch-card' + (kind ? ' ' + kind : '') + (c.active ? ' active' : '') });
      const art = el('div', { class: 'sc-art' });
      if (kind) art.append(el('span', { class: 'sc-badge ' + kind,
        text: kind === 'seasonal' ? '🔥 ' + (ru ? 'Сезонный · S3' : 'Seasonal · S3') : '⚙ ' + (ru ? 'Постоянный' : 'Permanent') }));
      art.append(el('span', { class: 'sc-ava', text: '🌙' }));
      card.append(art,
        el('div', { class: 'sc-name', text: c.clsName || IA.clsName(c.cls || 1) }),
        el('div', { class: 'sc-lvl-label', text: ru ? 'УРОВЕНЬ' : 'LEVEL' }),
        el('div', { class: 'sc-lvl', text: c.level != null ? String(c.level) : '—' }),
        el('div', { class: 'sc-ml', text: (ru ? 'Уровень монстров ' : 'Monster level ') + (c.monster_level != null ? c.monster_level : '—') }),
        c.id != null ? (c.active
          ? el('button', { class: 'sc-btn playing', disabled: true, text: '✓ ' + (ru ? 'Играешь' : 'Playing') })
          : el('button', { class: 'sc-btn play', onclick: (ev) => onPick(c, ev.currentTarget) }, '▶ ' + (ru ? 'Играть' : 'Play')))
          : null);
      return card;
    });
    IA.ui.modal(ru ? 'Сменить персонажа' : 'Switch character', el('div', { class: 'switch-grid' }, ...cards));
    async function onPick(c, btn) {
      btn.disabled = true;
      try {
        await switchTo(c.id);
        toast(ru ? 'Играешь' : 'Now playing');
        const rc = getJSON(RKEY, null);
        if (rc) drawSeasonModal(rc);
      } catch (e) {
        toast((ru ? 'Не удалось: ' : 'Failed: ') + e.message, 5500);
        btn.disabled = false;
      }
    }
  }
  IA.showSeasonSwitch = async function () {
    const acc = getJSON(AKEY, null);
    if (!acc || !acc.token) {
      toast(IA.lang === 'ru' ? 'Подключите аккаунт в «Данных»' : 'Link your account in Data');
      return IA.activate('account');
    }
    let r = getJSON(RKEY, null);
    if (!r || !Array.isArray(r.list) || !r.list.length) {
      try {
        const dash = await apiGet('/api/dashboard', acc.token);
        const realm = await apiGet('/api/realm/status', acc.token).catch(() => null);
        saveRoster(dash, realm);
        r = getJSON(RKEY, null);
      } catch (e) {
        toast((IA.lang === 'ru' ? 'Не удалось: ' : 'Failed: ') + e.message, 4500);
        return;
      }
    }
    if (!r || !Array.isArray(r.list) || !r.list.length) {
      toast(IA.lang === 'ru' ? 'Персонажи не найдены' : 'No characters found', 4000);
      return;
    }
    drawSeasonModal(r);
  };
  IA.updateSeasonBtn = updateSeasonBtn;

  IA.registerView('account', render);
})();
