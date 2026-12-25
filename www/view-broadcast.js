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

  /* ===== Запись экрана нейросетью-обходом =====
     Раньше обход приложения с записью экрана делался снаружи (app.webm),
     теперь эта функция живёт прямо в «Трансляции»: приложение само кликает
     по разделам (только навигация внутри помощника — никаких игровых
     действий на сервере), захватывает кадры экранов, а окно трансляции
     воспроизводит запись с метками кликов нейросети и таймлайном кадров. */
  const RECKEY = 'ia3:bcrecord:v1';
  const FRAME_W = 390;
  let lastRecording = null; // {frames:[{view,label,cap,tx,ty,node,off}], durMs}
  let screenEls = null;
  let playTimer = null;
  let playIndex = 0;
  let playing = false;
  let tourRunning = false;
  let tourCancel = false;

  function setText(n, txt) {
    if (!n) return;
    try { n.textContent = txt; } catch (e) {}
    try { n._text = txt; } catch (e) {}
    try { if (Array.isArray(n.children)) n.children = []; } catch (e) {}
  }
  function clearEl(n) {
    if (!n) return;
    try { if (typeof n.replaceChildren === 'function') { n.replaceChildren(); return; } } catch (e) {}
    try { n.innerHTML = ''; } catch (e) {}
  }
  function wait(ms) {
    const t = IA._bcFastTour ? 0 : ms;
    /* Таймер НЕ unref'им: ждущий код может быть единственной ожидающей работой,
       и Node-смоуки тогда завершили бы процесс раньше времени. */
    return new Promise((res) => { setTimeout(res, t); });
  }
  function setStatus(txt) { setText(screenEls && screenEls.status, txt); }

  function tourSteps() {
    return [
      { view: 'now', label: tx2('Сейчас', 'Now'), cap: tx2('Смотрю сводку: уровень монстров, гейты и слабый слот', 'Checking the Now screen: monster level, gates and weakest slot'), tx: 10, ty: 94 },
      { view: 'battle', label: tx2('Бой', 'Battle'), cap: tx2('Открываю боевой экран', 'Opening the battle screen'), tx: 10, ty: 94 },
      { view: 'equip', label: tx2('Снаряжение', 'Gear'), cap: tx2('Листаю снаряжение героя', 'Browsing the hero gear'), tx: 30, ty: 94 },
      { view: 'pets', label: tx2('Питомцы', 'Pets'), cap: tx2('Захожу в питомцев', 'Opening pets'), tx: 70, ty: 94 },
      { view: 'guild', label: tx2('Гильдия', 'Guild'), cap: tx2('Смотрю экран гильдии', 'Opening the guild screen'), tx: 50, ty: 94 },
      { view: 'forge', label: tx2('Кузница', 'Forge'), cap: tx2('Открываю калькулятор кузницы', 'Opening the forge calculator'), tx: 30, ty: 94 },
      { view: 'progress', label: tx2('Обзор', 'Overview'), cap: tx2('Проверяю обзор активностей', 'Checking the activities overview'), tx: 90, ty: 94 },
    ];
  }

  function buildSchematicFrame(step, idx) {
    const hero = getJSON('ia3:hero', null) || {};
    const sub = step.view
      + (hero.level != null ? ' · lvl ' + hero.level : '')
      + (hero.ml != null ? ' · ML ' + hero.ml : '');
    return el('div', { class: 'bc-frame-schematic' },
      el('div', { class: 'bc-frame-top', text: '📹 ' + tx2('Экран приложения', 'App screen') + ' · ' + (idx + 1) }),
      el('div', { class: 'bc-frame-title', text: step.label }),
      el('p', { class: 'bc-frame-cap', text: step.cap || '' }),
      el('div', { class: 'small muted', text: sub }));
  }

  /* Кадр экрана: настоящий снимок текущего раздела приложения (клон DOM
     без id и полей ввода); если DOM недоступен — схематичный кадр шага. */
  function captureFrame(step, idx) {
    try {
      const doc = document;
      const viewEl = doc && typeof doc.getElementById === 'function' ? doc.getElementById('view') : null;
      const page = viewEl
        ? (viewEl.querySelector ? (viewEl.querySelector('.page') || viewEl.firstElementChild) : viewEl.firstElementChild)
        : null;
      if (page && typeof page.cloneNode === 'function') {
        const clone = page.cloneNode(true);
        try { if (clone.removeAttribute) clone.removeAttribute('id'); } catch (e) {}
        try {
          if (clone.querySelectorAll) {
            clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
            clone.querySelectorAll('canvas,video,input,textarea,select').forEach((n) => n.remove());
          }
        } catch (e) {}
        try { clone.style.width = FRAME_W + 'px'; } catch (e) {}
        return clone;
      }
    } catch (e) { /* ниже — схематичный кадр */ }
    return buildSchematicFrame(step, idx);
  }

  function fitScaler() {
    try {
      const w = screenEls && screenEls.screen ? screenEls.screen.clientWidth : 0;
      const s = w ? w / FRAME_W : 1;
      if (screenEls && screenEls.scaler) screenEls.scaler.style.transform = 'scale(' + s + ')';
    } catch (e) {}
  }

  function paintTimeline() {
    if (!screenEls || !screenEls.timeline) return;
    const rec = lastRecording;
    clearEl(screenEls.timeline);
    if (!rec) return;
    rec.frames.forEach((f, i) => {
      const b = el('button', {
        class: 'bc-chip' + (i === playIndex ? ' on' : ''),
        onclick: () => { stopPlayback(); paintFrame(i); },
      }, (i + 1) + '. ' + f.label);
      try { screenEls.timeline.append(b); } catch (e) {}
    });
  }

  function paintFrame(i) {
    const rec = lastRecording;
    if (!rec || !rec.frames.length || !screenEls) return;
    playIndex = Math.max(0, Math.min(i, rec.frames.length - 1));
    const f = rec.frames[playIndex];
    clearEl(screenEls.scaler);
    try { screenEls.scaler.append(f.node); } catch (e) {}
    fitScaler();
    if (typeof requestAnimationFrame === 'function') { try { requestAnimationFrame(fitScaler); } catch (e) {} }
    if (screenEls.layer) {
      clearEl(screenEls.layer);
      const p = el('div', { class: 'bc-pulse' });
      try { p.style.left = f.tx + '%'; p.style.top = f.ty + '%'; } catch (e) {}
      try { screenEls.layer.append(p); } catch (e) {}
    }
    setText(screenEls.caption,
      tx2('Клик нейросети · ', 'Neural click · ') + f.label + ' · ' + f.cap
      + ' · ' + Math.round((f.off || 0) / 1000) + tx2(' c', ' s'));
    try { if (screenEls.fill) screenEls.fill.style.width = ((playIndex + 1) / rec.frames.length * 100) + '%'; } catch (e) {}
    paintTimeline();
  }

  function stopPlayback() {
    playing = false;
    if (playTimer) { try { clearInterval(playTimer); } catch (e) {} playTimer = null; }
  }

  function startPlayback(from) {
    const rec = lastRecording;
    if (!rec || !rec.frames.length) {
      setStatus(tx2('Сначала нажмите «Запись обхода» — приложение само пройдёт по разделам и запишет экран.',
        'First press “Record a tour” — the app will walk through the sections and record the screen.'));
      return;
    }
    stopPlayback();
    playing = true;
    paintFrame(typeof from === 'number' ? from : 0);
    const period = IA._bcFastTour ? 60 : 1600;
    playTimer = setInterval(() => {
      if (playIndex >= rec.frames.length - 1) {
        stopPlayback();
        setStatus(tx2('Запись завершена · ' + rec.frames.length + ' кадров · ' + Math.round(rec.durMs / 1000) + ' с. Нажмите ▶, чтобы посмотреть ещё раз.',
          'Recording finished · ' + rec.frames.length + ' frames · ' + Math.round(rec.durMs / 1000) + ' s. Press ▶ to replay.'));
        return;
      }
      paintFrame(playIndex + 1);
    }, period);
    if (playTimer && playTimer.unref) playTimer.unref();
    setStatus(tx2('▶ Идёт воспроизведение записи экрана…', '▶ Playing the screen recording…'));
  }

  /* Метка клика нейросети на настоящем экране — во время обхода видно,
     куда именно «кликает» приложение (по нижней навигации разделов). */
  function tapPulse(tx, ty) {
    try {
      const doc = document;
      if (!doc || !doc.body) return;
      const W = (typeof window !== 'undefined' && window.innerWidth) || 400;
      const H = (typeof window !== 'undefined' && window.innerHeight) || 700;
      const p = el('div', { class: 'bc-tap' });
      p.style.left = (tx / 100 * W) + 'px';
      p.style.top = (ty / 100 * H) + 'px';
      doc.body.append(p);
      const id = setTimeout(() => { try { p.remove(); } catch (e) {} }, 650);
      if (id && id.unref) id.unref();
    } catch (e) {}
  }

  function showRecBar(text) {
    const txt = el('span', { class: 'bc-rec-text', text });
    const bar = el('div', { class: 'bc-recbar' },
      el('span', { class: 'bc-rec-dot', text: '● REC' }),
      txt,
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn small', onclick: () => { tourCancel = true; } }, tx2('Остановить', 'Stop')));
    try { if (document.body) document.body.append(bar); } catch (e) {}
    return { bar, txt };
  }

  async function runTour() {
    if (tourRunning) return;
    tourRunning = true;
    tourCancel = false;
    stopPlayback();
    const steps = tourSteps();
    const frames = [];
    const t0 = Date.now();
    logAction(tx2('Запись экрана начата: обход разделов', 'Screen recording started: section tour'));
    const rb = showRecBar(tx2('Запись экрана · подготовка…', 'Recording · getting ready…'));
    setStatus(tx2('⏺ Идёт запись: нейросеть кликает по разделам приложения…',
      '⏺ Recording: the neural tour is clicking through the app sections…'));
    try {
      for (let i = 0; i < steps.length; i++) {
        if (tourCancel) break;
        const s = steps[i];
        setText(rb.txt, '● REC · ' + tx2('шаг', 'step') + ' ' + (i + 1) + '/' + steps.length
          + ' · ' + s.label + ' · ' + Math.round((Date.now() - t0) / 1000) + tx2(' c', ' s'));
        tapPulse(s.tx, s.ty);
        await wait(550);
        if (tourCancel) break;
        try { await IA.activate(s.view); } catch (e) {}
        await wait(350);
        frames.push({ view: s.view, label: s.label, cap: s.cap, tx: s.tx, ty: s.ty, node: captureFrame(s, i), off: Date.now() - t0 });
        logAction(tx2('Запись экрана · шаг ' + (i + 1) + ': ', 'Screen recording · step ' + (i + 1) + ': ') + s.label);
        await wait(800);
      }
    } finally {
      try { rb.bar.remove(); } catch (e) {}
    }
    tourRunning = false;
    const durMs = Date.now() - t0;
    if (frames.length) {
      lastRecording = { frames, durMs };
      try { setJSON(RECKEY, { at: Date.now(), durMs, steps: frames.map((f) => f.view), offs: frames.map((f) => f.off) }); } catch (e) {}
      logAction(tx2('Запись экрана завершена: ' + frames.length + ' кадров, ' + Math.round(durMs / 1000) + ' с',
        'Screen recording finished: ' + frames.length + ' frames, ' + Math.round(durMs / 1000) + ' s'));
    }
    try { await IA.activate('broadcast'); } catch (e) {}
    if (lastRecording && lastRecording.frames.length) startPlayback(0);
  }

  /* После перезагрузки кадры-снимки не восстановить, но список шагов
     сохранён — запись пересобирается схематичными кадрами и играет дальше. */
  function loadPersistedRecording() {
    if (lastRecording && lastRecording.frames.length) return;
    const meta = getJSON(RECKEY, null);
    if (!meta || !Array.isArray(meta.steps) || !meta.steps.length) return;
    const defs = {};
    tourSteps().forEach((s) => { defs[s.view] = s; });
    const frames = meta.steps.map((v, i) => {
      const s = defs[v] || { view: v, label: v, cap: '', tx: 50, ty: 94 };
      return { view: v, label: s.label, cap: s.cap, tx: s.tx, ty: s.ty, node: buildSchematicFrame(s, i), off: (meta.offs && meta.offs[i]) || i * 1600 };
    });
    lastRecording = { frames, durMs: meta.durMs || frames.length * 1600 };
  }

  IA._bcRunTour = runTour;
  IA._bcPlay = (i) => startPlayback(i);
  IA._bcStopPlay = () => stopPlayback();
  IA._bcState = () => ({ frames: lastRecording ? lastRecording.frames.length : 0, playing, playIndex, tourRunning });
  try { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', () => fitScaler()); } catch (e) {}

  function normalizeToken(raw) {
    if (IA.normalizeToken) return IA.normalizeToken(raw);
    return String(raw || '').trim();
  }

  async function render(root) {
    clear(root);
    stopPlayback();
    loadPersistedRecording();
    const ru = IA.lang === 'ru';
    const acc = getJSON(AKEY, null);
    const hero = getJSON('ia3:hero', null) || {};
    const on = !!(acc && acc.token);
    const wrap = el('div', { class: 'bc' });

    /* окно записи экрана: сюда приложение-нейросеть записывает свои клики */
    const idleFrame = buildSchematicFrame({
      view: 'broadcast', label: tx2('Трансляция', 'Broadcast'),
      cap: tx2('Нажмите «Запись обхода» — приложение само кликнет по разделам, запишет экран, и запись сыграет в этом окне с метками кликов.',
        'Press “Record a tour” — the app will click through sections by itself, record the screen, and play it back in this window with click marks.'),
      tx: 50, ty: 94,
    }, 0);
    const scalerEl = el('div', { class: 'bc-frame-scale' }, idleFrame);
    const layerEl = el('div', { class: 'bc-click-layer' });
    const captionEl = el('div', { class: 'bc-screen-caption', text: tx2('Окно записи экрана · пока пусто', 'Screen recording window · empty') });
    const screenEl = el('div', { class: 'bc-screen' }, scalerEl, layerEl, captionEl);
    const stateEl = el('span', {
      class: 'chip plain',
      text: lastRecording ? (tx2('запись: ', 'recording: ') + lastRecording.frames.length + tx2(' кадров', ' frames')) : tx2('записи нет', 'no recording'),
    });
    const statusEl = el('div', { class: 'small muted' });
    const fillEl = el('div', { class: 'bc-progress-fill' });
    const timelineEl = el('div', { class: 'bc-timeline' });
    const recBtn = el('button', { class: 'btn primary small', onclick: () => runTour() }, '⏺ ' + tx2('Запись обхода экранов', 'Record a section tour'));
    const playBtn = el('button', { class: 'btn small', onclick: () => startPlayback(0) }, '▶ ' + tx2('Воспроизвести запись', 'Play recording'));
    const stopBtn = el('button', {
      class: 'btn small',
      onclick: () => { tourCancel = true; stopPlayback(); setStatus(tx2('Остановлено.', 'Stopped.')); },
    }, '■ ' + tx2('Стоп', 'Stop'));
    screenEls = { screen: screenEl, scaler: scalerEl, layer: layerEl, caption: captionEl, status: statusEl, fill: fillEl, timeline: timelineEl, state: stateEl };
    wrap.append(el('div', { class: 'card bc-screen-card' },
      el('div', { class: 'row' },
        el('h4', { style: 'margin:0' }, '📹 ' + tx2('Экран трансляции', 'Broadcast screen')),
        el('span', { class: 'spacer' }),
        stateEl),
      screenEl,
      el('div', { class: 'row', style: 'margin-top:8px' }, recBtn, playBtn, stopBtn),
      el('div', { class: 'bc-progress' }, fillEl),
      statusEl,
      timelineEl));
    if (lastRecording && lastRecording.frames.length) {
      paintFrame(0);
      setStatus(tx2('Запись готова: ' + lastRecording.frames.length + ' кадров · ' + Math.round(lastRecording.durMs / 1000) + ' с · нажмите ▶ или кадр ниже.',
        'Recording ready: ' + lastRecording.frames.length + ' frames · ' + Math.round(lastRecording.durMs / 1000) + ' s · press ▶ or a frame below.'));
    } else {
      setText(statusEl, tx2('Записи пока нет. «Запись обхода» сама кликнет по разделам приложения (только навигация внутри помощника, без игровых действий на сервере) и запишет экран в это окно.',
        'No recording yet. “Record a tour” clicks through the app sections by itself (navigation inside the helper only, no in-game server actions) and records the screen into this window.'));
    }

    /* статус сеанса */
    const ml = hero.ml != null ? hero.ml : (IA.profile ? IA.profile().ml : null);
    wrap.append(el('div', { class: 'card' },
      el('h3', {}, '📡 ' + tx2('Трансляция', 'Broadcast')),
      el('div', { class: 'row' },
        el('span', { class: 'chip ' + (on ? 'good' : 'plain'), text: on ? tx2('● онлайн', '● online') : tx2('○ не подключено', '○ not connected') }),
        on ? el('span', { class: 'chip violet', text: acc.email || 'token' }) : null,
        hero.name ? el('span', { class: 'small muted', text: hero.name + (hero.level != null ? ' · lvl ' + hero.level : '') + (ml != null ? ' · ML ' + ml : '') }) : null),
      el('p', { class: 'small muted' }, tx2(
        'Живой раздел: в окне выше приложение само (нейросеть-обход) кликает по разделам и записывает экран — запись воспроизводится в этом окне с метками её кликов. Здесь же приложение держит онлайн-сеанс с IdleArc.com по вашему токену, а журнал ниже записывает каждый переход и каждое подтверждённое действие с временем.',
        'Live section: in the window above the app itself (neural tour) clicks through sections and records the screen — the recording plays back in that window with marks of its clicks. The app also keeps its online session with IdleArc.com here using your token, and the log below records every navigation and confirmed action with a timestamp.'))));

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
