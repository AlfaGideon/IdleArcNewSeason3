/* Раздел «Трансляция» (кружок уровня в шапке): живой онлайн-сеанс с
   IdleArc.com — статус подключения, авторизация внутри раздела, быстрые
   действия (клики) и журнал кликов: переходы по разделам и все подтверждённые
   действия записываются сюда (IA.logAction, ключ ia3:actionlog:v1). */
(function () {
  'use strict';
  const { el, clear, t, toast, getJSON, setJSON } = IA;
  const AKEY = 'ia3:account:v1';
  const LOGKEY = 'ia3:actionlog:v1';
  const MAXLOG = 100;

  const tx2 = (r, e) => (IA.lang === 'ru' ? r : e);

  function readLog() {
    const a = getJSON(LOGKEY, []);
    return Array.isArray(a) ? a : [];
  }
  /* Старые записи журнала (до человеческих подписей) — сырые id разделов. */
  const LEGACY_LABELS = {
    now: ['Сейчас', 'Now'], battle: ['Бой', 'Battle'], advice: ['Советы', 'Advice'],
    equip: ['Снаряжение', 'Gear'], runes: ['Руны', 'Runes'], storage: ['Хранилище', 'Storage'],
    gems: ['Самоцветы', 'Gems'], materials: ['Материалы', 'Materials'], talents: ['Таланты', 'Talents'],
    classes: ['Классы', 'Classes'], mastery: ['Мастерство', 'Mastery'], skills: ['Навыки', 'Skills'],
    starmap: ['Карта звёзд', 'Star map'], forge: ['Кузница', 'Forge'], gear: ['Подбор снаряжения', 'Gear picker'],
    guild: ['Гильдия', 'Guild'], pets: ['Питомцы', 'Pets'], acts: ['Активности', 'Activities'],
    progress: ['Прогресс', 'Progress'], account: ['Аккаунт', 'Account'], broadcast: ['Трансляция', 'Broadcast'],
  };
  function legacyLabel(text) {
    const m = LEGACY_LABELS[text];
    return m ? tx2(m[0], m[1]) : text;
  }
  function logAction(text) {
    try {
      const txt = String(text);
      const a = readLog();
      if (a[0] && a[0].text === txt) return; // подряд одинаковые клики не дублируем
      a.unshift({ at: Date.now(), text: txt });
      setJSON(LOGKEY, a.slice(0, MAXLOG));
    } catch (e) { /* журнал — не критично */ }
  }
  IA.logAction = logAction;

  function normalizeToken(raw) {
    if (IA.normalizeToken) return IA.normalizeToken(raw);
    return String(raw || '').trim();
  }

  async function render(root) {
    clear(root);
    const ru = IA.lang === 'ru';
    const acc = getJSON(AKEY, null);
    const hero = getJSON('ia3:hero', null) || {};
    const on = !!(acc && acc.token);
    const wrap = el('div', { class: 'bc' });

    /* статус сеанса */
    const ml = hero.ml != null ? hero.ml : (IA.profile ? IA.profile().ml : null);
    wrap.append(el('div', { class: 'card' },
      el('h3', {}, '📡 ' + tx2('Трансляция', 'Broadcast')),
      el('div', { class: 'row' },
        el('span', { class: 'chip ' + (on ? 'good' : 'plain'), text: on ? tx2('● онлайн', '● online') : tx2('○ не подключено', '○ not connected') }),
        on ? el('span', { class: 'chip violet', text: acc.email || 'token' }) : null,
        hero.name ? el('span', { class: 'small muted', text: hero.name + (hero.level != null ? ' · lvl ' + hero.level : '') + (ml != null ? ' · ML ' + ml : '') }) : null),
      el('p', { class: 'small muted' }, tx2(
        'Живой раздел: здесь приложение держит онлайн-сеанс с IdleArc.com по вашему токену, здесь делаются клики-действия, а журнал ниже записывает каждый переход и каждое подтверждённое действие с временем.',
        'Live section: the app keeps an online session with IdleArc.com using your token here, clicks (actions) happen here, and the log below records every navigation and confirmed action with a timestamp.'))));

    /* авторизация внутри раздела */
    if (!on) {
      const inpEmail = el('input', { type: 'email', placeholder: 'you@mail.com', style: 'width:100%' });
      const inpPass = el('input', { type: 'password', placeholder: '••••••••', style: 'width:100%' });
      const loginBtn = el('button', { class: 'btn primary', style: 'width:100%', onclick: onLogin }, t('ac.login'));
      const inpToken = el('input', { type: 'text', placeholder: 'token…', style: 'width:100%' });
      wrap.append(el('div', { class: 'card' },
        el('h4', {}, tx2('Подключение к IdleArc.com', 'Connect to IdleArc.com')),
        el('p', { class: 'small muted', text: t('ac.link_hint') }),
        el('label', { class: 'field' }, t('ac.email'), inpEmail),
        el('label', { class: 'field' }, t('ac.password'), inpPass),
        loginBtn,
        el('label', { class: 'field', style: 'margin-top:10px' }, t('ac.token'), inpToken),
        el('button', { class: 'btn', style: 'width:100%', onclick: () => {
          const v = normalizeToken(inpToken.value);
          if (!v) { toast(tx2('Вставьте токен', 'Paste a token'), 3000); return; }
          setJSON(AKEY, { token: v, at: Date.now() });
          logAction(tx2('Токен сохранён, вход в сеанс', 'Token saved, signed in'));
          afterAuth(tx2('Токен сохранён — сеанс онлайн', 'Token saved — session online'));
        } }, tx2('Сохранить токен', 'Save token')),
        el('p', { class: 'small muted', text: t('ac.token_hint') })));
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
          logAction(tx2('Вход по логину, сеанс онлайн', 'Signed in, session online'));
          afterAuth(tx2('Аккаунт подключён — сеанс онлайн', 'Account linked — session online'));
        } catch (e) {
          toast((ru ? 'Ошибка входа: ' : 'Login failed: ') + e.message + (e.message.includes('Failed to fetch') ? ' (CORS/сеть — попробуйте APK)' : ''), 5000);
        } finally { loginBtn.disabled = false; }
      }
    } else {
      wrap.append(el('div', { class: 'card' },
        el('h4', {}, tx2('Сеанс', 'Session')),
        el('div', { class: 'row' },
          el('button', { class: 'btn primary small', onclick: (e) => syncNow(e) }, '⟳ ' + t('ac.sync')),
          el('button', { class: 'btn small', onclick: () => IA.activate('account') }, tx2('Экран аккаунта', 'Account screen')),
          el('button', { class: 'btn small', onclick: () => {
            try { localStorage.removeItem(AKEY); localStorage.removeItem('ia3:hero'); localStorage.removeItem('ia3:active-char'); localStorage.removeItem('ia3:roster:v2'); } catch {}
            logAction(tx2('Сеанс завершён (выход)', 'Session ended (sign-out)'));
            if (IA.updateHero) IA.updateHero();
            if (IA.updateSeasonBtn) IA.updateSeasonBtn();
            toast(tx2('Аккаунт отключён на этом устройстве', 'Account unlinked on this device'));
            render(root);
          } }, t('ac.logout')))));
    }

    async function syncNow(e) {
      if (e && e.currentTarget) e.currentTarget.disabled = true;
      try {
        if (IA.live.reset) IA.live.reset();
        await IA.live.dashboard(0);
        if (IA.updateHero) IA.updateHero();
        logAction(tx2('Синхронизация с игрой', 'Synced with the game'));
        toast(tx2('Данные обновлены', 'Data synced'));
      } catch (err) {
        toast((ru ? 'Ошибка: ' : 'Error: ') + err.message, 4500);
      }
      render(root);
    }
    async function afterAuth(msg) {
      try { if (IA.live.reset) IA.live.reset(); await IA.live.dashboard(0); } catch (e) { /* токен сохранён, синк позже */ }
      if (IA.updateHero) IA.updateHero();
      toast(msg);
      render(root);
    }

    /* быстрые действия — клики прямо из раздела трансляции */
    wrap.append(el('div', { class: 'card' },
      el('h4', {}, tx2('Действия', 'Actions')),
      el('div', { class: 'row' },
        el('button', { class: 'btn small', onclick: () => IA.activate('now') }, tx2('Сейчас', 'Now')),
        el('button', { class: 'btn small', onclick: () => IA.activate('battle') }, tx2('Бой', 'Battle')),
        el('button', { class: 'btn small', onclick: () => { if (IA.openActsSheet) IA.openActsSheet(); } }, tx2('Активности', 'Activities')),
        on ? el('button', { class: 'btn small', onclick: (e) => syncNow(e) }, '⟳ ' + t('ac.sync')) : null)));

    /* журнал кликов */
    const entries = readLog();
    const timeFmt = (ts) => new Date(ts).toLocaleTimeString(ru ? 'ru-RU' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    wrap.append(el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('h4', { style: 'margin:0' }, tx2('Журнал кликов', 'Click log')),
        el('span', { class: 'spacer' }),
        entries.length ? el('button', { class: 'btn small', onclick: () => { setJSON(LOGKEY, []); logAction(tx2('Журнал очищен', 'Log cleared')); render(root); } }, tx2('Очистить', 'Clear')) : null),
      entries.length
        ? el('div', {}, ...entries.map((en) => el('div', { class: 'bc-log-row' },
            el('time', { text: timeFmt(en.at) }),
            el('span', { text: legacyLabel(en.text) }))))
        : el('p', { class: 'small muted' }, tx2('Пока пусто — кликайте по разделам и действиям приложения: переходы, синхронизации и подтверждённые игровые действия запишутся здесь с временем.', 'Empty for now — click through the app sections and actions: navigations, syncs and confirmed in-game actions will be recorded here with timestamps.'))));

    root.append(wrap);
  }

  IA.registerView('broadcast', render);
})();
