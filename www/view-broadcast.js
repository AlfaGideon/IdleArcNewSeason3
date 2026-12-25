/* Раздел «Трансляция» (кружок уровня в шапке): окно с настоящими записями
   экрана, которые делает нейросеть-агент из чата (tools/record-tour.mjs:
   агент сам ходит по приложению, кликает и записывает экран; файл записи —
   recordings/tour-main.webm, манифест шагов с метками времени —
   recordings/manifest.json). Здесь же — онлайн-сеанс с IdleArc.com,
   быстрые действия и журнал кликов (IA.logAction, ключ ia3:actionlog:v1). */
(function () {
  'use strict';
  const { el, clear, t, toast, getJSON, setJSON } = IA;
  const AKEY = 'ia3:account:v1';
  const LOGKEY = 'ia3:actionlog:v1';
  const MAXLOG = 100;
  /* Записи агента: сначала ИГРА (record-game сервис), если её ещё нет —
     запись приложения-помощника (record-tour) как запасной вариант. */
  const GAME_VIDEO = 'recordings/game-tour.webm';
  const GAME_MANIFEST = 'recordings/game-manifest.json';
  const GAME_POSTER = 'recordings/game-poster.jpg';
  const APP_VIDEO = 'recordings/tour-main.webm';
  const APP_MANIFEST = 'recordings/manifest.json';
  const APP_POSTER = 'recordings/poster.jpg';
  const SERVICE_URL = 'https://github.com/AlfaGideon/IdleArcNewSeason3/actions/workflows/record-game.yml';
  /* Прямой запуск записи из приложения: кнопка шлёт POST dispatches в
     GitHub API с персональным токеном пользователя (хранится только на
     этом устройстве, уходит только на api.github.com). */
  const GH_REPO = 'AlfaGideon/IdleArcNewSeason3';
  const GH_WORKFLOW = 'record-game.yml';
  const GH_TOKEN_KEY = 'ia3:ghtoken:v1';
  const GH_TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new';
  let ghPollTimer = null;
  let ghPollTimeout = null;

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

  /* ===== Настоящие записи экрана от нейросети-агента =====
     Запись делает агент в чате (tools/record-tour.mjs): сам открывает
     приложение, кликает по разделам и записывает экран в webm. Здесь запись
     только воспроизводится: подписи шагов берутся из манифеста по времени
     видео, кадры таймлайна перематывают видео к нужному шагу. */
  let manifest = null;
  let videoEl = null;
  let captionEl = null;
  let statusEl = null;
  let timelineEl = null;
  let stateEl = null;
  let activeIdx = -1;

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
  function setStatus(txt) { setText(statusEl, txt); }
  function stepLabel(s) {
    if (!s) return '';
    return IA.lang === 'ru' ? (s.ru || s.view || '') : (s.en || s.ru || s.view || '');
  }
  function fmtT(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function paintTimeline() {
    if (!timelineEl) return;
    clearEl(timelineEl);
    if (!manifest) return;
    manifest.steps.forEach((s, i) => {
      const b = el('button', {
        class: 'bc-chip' + (i === activeIdx ? ' on' : ''),
        onclick: () => seekStep(i),
      }, (i + 1) + '. ' + stepLabel(s));
      try { b.dataset.idx = String(i); } catch (e) {}
      try { timelineEl.append(b); } catch (e) {}
    });
  }

  function setCaptionForTime(tsec) {
    if (!captionEl) return;
    let idx = -1;
    if (manifest) {
      manifest.steps.forEach((s, i) => { if ((s.t || 0) <= (tsec || 0) + 0.05) idx = i; });
    }
    if (idx !== activeIdx) {
      activeIdx = idx;
      paintTimeline();
    }
    if (idx >= 0 && manifest) {
      setText(captionEl, tx2('Нейросеть кликает · ', 'Neural agent clicks · ')
        + stepLabel(manifest.steps[idx]) + ' · ' + fmtT(tsec));
    } else {
      setText(captionEl, manifest
        ? tx2('Запись экрана · нажмите ▶', 'Screen recording · press ▶')
        : tx2('Запись экрана загружается…', 'Loading the screen recording…'));
    }
  }

  function seekStep(i) {
    if (!manifest || !videoEl) return;
    const s = manifest.steps[i];
    if (!s) return;
    try { videoEl.currentTime = s.t || 0; } catch (e) {}
    setCaptionForTime(s.t || 0);
    try { if (typeof videoEl.play === 'function') videoEl.play(); } catch (e) {}
  }

  function applyManifest(m) {
    if (!m || !Array.isArray(m.steps) || !m.steps.length) return;
    manifest = m;
    activeIdx = -1;
    if (stateEl) {
      const src = m.source === 'game' ? tx2('игра · ', 'game · ') : tx2('приложение · ', 'app · ');
      setText(stateEl, src + m.steps.length + tx2(' шагов', ' steps')
        + (m.durationSec ? ' · ' + Math.round(m.durationSec) + tx2(' с', ' s') : ''));
    }
    paintTimeline();
    setCaptionForTime(videoEl ? (videoEl.currentTime || 0) : 0);
    if (statusEl) {
      setStatus((m.source === 'game'
        ? tx2('Запись игры готова: ', 'Game recording ready: ')
        : tx2('Запись приложения готова: ', 'App recording ready: '))
        + m.steps.length + tx2(' шагов · ', ' steps · ') + Math.round(m.durationSec || 0) + tx2(' с. Ниже — кадры шагов: клик перематывает запись.',
          ' s. Step frames below seek the recording.')
        + (m.source === 'game' ? tx2(' Кадры шагов также лежат в recordings/shots репозитория — для перепроверки элементов.', ' Step frames are also in recordings/shots in the repo — for element checks.') : ''));
    }
  }

  function loadManifests() {
    try {
      if (typeof fetch !== 'function') return;
      const tryFetch = (url) => fetch(url).then((r) => (r && r.ok ? r.json() : null)).catch(() => null);
      const apply = (m, video, poster) => {
        if (!m) return false;
        try {
          const cur = videoEl && typeof videoEl.getAttribute === 'function' ? videoEl.getAttribute('src') : null;
          if (videoEl && cur !== video) {
            videoEl.setAttribute('src', video);
            if (poster) videoEl.setAttribute('poster', poster);
            if (typeof videoEl.load === 'function') videoEl.load();
          }
        } catch (e) { /* атрибут не обязателен */ }
        applyManifest(m);
        return true;
      };
      Promise.resolve()
        .then(() => tryFetch(GAME_MANIFEST))
        .then((m) => {
          if (apply(m, GAME_VIDEO, GAME_POSTER)) return null;
          return tryFetch(APP_MANIFEST).then((m2) => apply(m2, APP_VIDEO, APP_POSTER));
        })
        .catch(() => { /* офлайн/нет файлов — окно покажет видео или текст ошибки */ });
    } catch (e) { /* манифест не обязателен */ }
  }

  IA._bcApplyManifest = applyManifest;
  IA._bcSeekStep = seekStep;
  IA._bcState = () => ({ steps: manifest ? manifest.steps.length : 0, hasVideo: !!videoEl, activeIdx });

  function normalizeToken(raw) {
    if (IA.normalizeToken) return IA.normalizeToken(raw);
    return String(raw || '').trim();
  }

  function ghToken() {
    try {
      const o = getJSON(GH_TOKEN_KEY, null);
      return o && o.token ? String(o.token).trim() : '';
    } catch (e) { return ''; }
  }
  function ghMask(tok) { return tok.length > 4 ? '••••' + tok.slice(-4) : '••••'; }
  function ghApi(path, method, body, tok) {
    return fetch('https://api.github.com/repos/' + GH_REPO + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + tok,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  function stopGhPoll() {
    if (ghPollTimer) { clearInterval(ghPollTimer); ghPollTimer = null; }
    if (ghPollTimeout) { clearTimeout(ghPollTimeout); ghPollTimeout = null; }
  }
  function pollRecordRun(tok, statusNode, btn, startedAt) {
    stopGhPoll();
    const finish = (txt) => {
      stopGhPoll();
      if (btn) btn.disabled = false;
      setText(statusNode, txt);
    };
    const tickFn = async () => {
      try {
        const r = await ghApi('/actions/workflows/' + GH_WORKFLOW + '/runs?per_page=5', 'GET', null, tok);
        if (!r.ok) return;
        const j = await r.json();
        const runs = j && j.workflow_runs;
        if (!runs || !runs.length) return;
        const run = runs.find((x) => Date.parse(x.created_at || '') >= startedAt - 30000) || runs[0];
        if (!run) return;
        if (run.status === 'completed') {
          finish(run.conclusion === 'success'
            ? tx2('Готово — новая запись игры загружена в окно выше (если нет — обновите страницу).', 'Done — the new game recording is loaded in the window above (refresh the page if not).')
            : tx2('Запись завершилась со статусом: ' + run.conclusion + '. Сервис на GitHub покажет детали.', 'Recording finished with status: ' + run.conclusion + '. The GitHub service page has details.'));
          if (run.conclusion === 'success') loadManifests();
          return;
        }
        setText(statusNode, tx2('Запись запущена и идёт на сервере GitHub (статус: ' + (run.status === 'queued' ? 'в очереди' : 'выполняется') + '). Можно закрыть приложение — запись продолжится.', 'Recording launched and running on GitHub (status: ' + (run.status === 'queued' ? 'queued' : 'running') + '). You can close the app — recording continues.'));
      } catch (e) { /* опрос статуса — best effort */ }
    };
    tickFn();
    ghPollTimer = setInterval(tickFn, 15000);
    ghPollTimeout = setTimeout(() => {
      ghPollTimeout = null;
      if (ghPollTimer) finish(tx2('Запись запущена на сервере — обновите страницу через минуту, новая запись подхватится сама.', 'Recording runs on the server — refresh the page in a minute and the new recording will load.'));
    }, 480000);
  }
  async function startRecord(btn, statusNode) {
    const tok = ghToken();
    if (!tok) {
      setText(statusNode, tx2('Сначала сохраните GitHub-токен в панели ниже — после этого кнопка будет запускать запись сама, без GitHub-страницы.', 'First save the GitHub token in the panel below — after that the button launches recording itself, no GitHub page needed.'));
      toast(tx2('Нужен GitHub-токен (один раз, панель ниже)', 'GitHub token needed (once, panel below)'), 4000);
      return;
    }
    if (btn) btn.disabled = true;
    const startedAt = Date.now();
    setText(statusNode, tx2('Запускаю запись игры на сервере GitHub…', 'Launching the game recording on GitHub…'));
    try {
      const r = await ghApi('/actions/workflows/' + GH_WORKFLOW + '/dispatches', 'POST', { ref: 'main' }, tok);
      if (r.ok) {
        logAction(tx2('Запись игры запущена из приложения', 'Game recording launched from the app'));
        toast(tx2('Запись запущена — идёт на сервере, ~2–3 мин', 'Recording launched — running on the server, ~2–3 min'));
        setText(statusNode, tx2('Запись запущена — идёт на сервере GitHub…', 'Recording launched — running on GitHub…'));
        pollRecordRun(tok, statusNode, btn, startedAt);
      } else {
        let msg = 'HTTP ' + r.status;
        try { const j = await r.json(); if (j && j.message) msg = j.message; } catch (e) {}
        if (btn) btn.disabled = false;
        const hint = (r.status === 401 || r.status === 403)
          ? tx2(' Проверьте токен: нужен доступ Actions: Read and write к этому репозиторию.', ' Check the token: it needs Actions: Read and write access to this repo.')
          : '';
        setText(statusNode, tx2('Не удалось запустить запись: ', 'Could not launch recording: ') + msg + hint);
        toast(tx2('Запуск не удался: ', 'Launch failed: ') + msg, 5000);
      }
    } catch (e) {
      if (btn) btn.disabled = false;
      setText(statusNode, tx2('Ошибка сети при запуске записи: ', 'Network error launching recording: ') + e.message);
    }
  }

  async function render(root) {
    clear(root);
    const ru = IA.lang === 'ru';
    const acc = getJSON(AKEY, null);
    const hero = getJSON('ia3:hero', null) || {};
    const on = !!(acc && acc.token);
    const wrap = el('div', { class: 'bc' });

    /* окно записи экрана: нейросеть-агент сам записал этот экран */
    captionEl = el('div', { class: 'bc-caption-line', text: tx2('Запись экрана загружается…', 'Loading the screen recording…') });
    videoEl = el('video', {
      class: 'bc-video', src: GAME_VIDEO, controls: 'controls', playsinline: '', preload: 'metadata',
      poster: GAME_POSTER,
    });
    try {
      videoEl.addEventListener('loadedmetadata', () => setCaptionForTime(0));
      videoEl.addEventListener('timeupdate', () => setCaptionForTime(videoEl.currentTime || 0));
      videoEl.addEventListener('error', () => {
        setStatus(tx2('Видеозапись не загрузилась — нужен интернет (запись не входит в офлайн-кэш).',
          'The video recording failed to load — internet needed (it is not in the offline cache).'));
      }, true);
    } catch (e) { /* без слушателей окно всё равно работает */ }
    const screenEl = el('div', { class: 'bc-screen' }, videoEl);
    stateEl = el('span', { class: 'chip plain', text: manifest ? tx2('запись загружена', 'recording loaded') : tx2('запись не загружена', 'recording not loaded') });
    statusEl = el('div', { class: 'small muted' });
    timelineEl = el('div', { class: 'bc-timeline' });
    const playBtn = el('button', {
      class: 'btn primary small',
      onclick: () => { try { if (typeof videoEl.play === 'function') videoEl.play(); } catch (e) {} },
    }, '▶ ' + tx2('Играть запись', 'Play recording'));
    const pauseBtn = el('button', {
      class: 'btn small',
      onclick: () => { try { if (typeof videoEl.pause === 'function') videoEl.pause(); } catch (e) {} },
    }, '❚❚ ' + tx2('Пауза', 'Pause'));
    const startBtn = el('button', {
      class: 'btn small',
      onclick: () => {
        try { videoEl.currentTime = 0; } catch (e) {}
        try { if (typeof videoEl.pause === 'function') videoEl.pause(); } catch (e) {}
        setCaptionForTime(0);
      },
    }, '■ ' + tx2('Сначала', 'Restart'));
    /* Кнопка запускает запись САМА через GitHub API (dispatch workflow).
       Нужен персональный токен GitHub — один раз вводится в панели ниже
       и хранится только на этом устройстве. */
    const ghTok = ghToken();
    const ghStatusEl = el('div', { class: 'small muted' }, ghTok
      ? tx2('GitHub-токен сохранён на этом устройстве (' + ghMask(ghTok) + ') — кнопка запускает запись сама. Раз в день запись также обновляется автоматически.',
        'GitHub token saved on this device (' + ghMask(ghTok) + ') — the button launches recording itself. The recording also refreshes daily on its own.')
      : tx2('Кнопка запускает запись сама через GitHub API. Один раз сохраните персональный токен в панели ниже — дальше запуск в один тап прямо отсюда, без перехода на GitHub.',
        'The button launches recording itself via the GitHub API. Save a personal token in the panel below once — then launching is one tap right here, no GitHub page needed.'));
    const launchBtn = el('button', {
      class: 'btn primary small',
      onclick: () => startRecord(launchBtn, ghStatusEl),
    }, '⏺ ' + tx2('Запустить запись игры', 'Record the game'));
    let ghPanelEl;
    if (!ghTok) {
      const inpGh = el('input', { type: 'password', placeholder: 'github_pat_…', style: 'width:100%', autocomplete: 'off' });
      ghPanelEl = el('div', { class: 'gh-panel' },
        el('label', { class: 'field' }, tx2('GitHub-токен для запуска записи', 'GitHub token for launching recordings'), inpGh),
        el('div', { class: 'row' },
          el('button', {
            class: 'btn small',
            onclick: () => {
              const v = String(inpGh.value || '').trim();
              if (v.length < 20) { toast(tx2('Вставьте полный токен GitHub', 'Paste the full GitHub token'), 4000); return; }
              try { setJSON(GH_TOKEN_KEY, { token: v, at: Date.now() }); } catch (e) {}
              logAction(tx2('GitHub-токен сохранён для запуска записи', 'GitHub token saved for launching recordings'));
              toast(tx2('Токен сохранён — теперь кнопка запускает запись сама', 'Token saved — the button now launches recordings itself'));
              render(root);
            },
          }, tx2('Сохранить GitHub-токен', 'Save GitHub token')),
          el('a', { class: 'btn small', href: GH_TOKEN_PAGE, target: '_blank', rel: 'noopener' }, '↗ ' + tx2('Создать токен на GitHub', 'Create token on GitHub'))),
        el('p', { class: 'small muted' }, tx2(
          'Как создать (1 минута): ссылка «Создать токен» → Fine-grained token → только репозиторий AlfaGideon/IdleArcNewSeason3 → права Actions: Read and write → Generate. Вставьте токен сюда. Он хранится только на этом устройстве и уходит только на api.github.com при запуске записи. Никому не передавайте этот токен.',
          'How to create (1 minute): the “Create token” link → Fine-grained token → only the AlfaGideon/IdleArcNewSeason3 repo → Actions permission: Read and write → Generate. Paste it here. It stays only on this device and is sent only to api.github.com when launching a recording. Never share this token.')));
    } else {
      ghPanelEl = el('div', { class: 'row' },
        el('span', { class: 'chip good', text: tx2('запуск из приложения включён', 'in-app launch enabled') }),
        el('button', {
          class: 'btn small',
          onclick: () => {
            try { localStorage.removeItem(GH_TOKEN_KEY); } catch (e) {}
            try { setJSON(GH_TOKEN_KEY, null); } catch (e) {}
            logAction(tx2('GitHub-токен удалён с устройства', 'GitHub token removed from device'));
            toast(tx2('Токен удалён', 'Token removed'));
            render(root);
          },
        }, tx2('Удалить токен', 'Remove token')),
        el('a', { class: 'btn small', href: SERVICE_URL, target: '_blank', rel: 'noopener' }, tx2('Сервис на GitHub', 'Service on GitHub')));
    }
    wrap.append(el('div', { class: 'card bc-screen-card' },
      el('div', { class: 'row' },
        el('h4', { style: 'margin:0' }, '📹 ' + tx2('Экран трансляции', 'Broadcast screen')),
        el('span', { class: 'spacer' }),
        stateEl),
      screenEl,
      captionEl,
      el('div', { class: 'row', style: 'margin-top:8px' }, playBtn, pauseBtn, startBtn, launchBtn),
      statusEl,
      ghStatusEl,
      ghPanelEl,
      timelineEl));
    if (manifest) {
      applyManifest(manifest);
    } else {
      setStatus(tx2('Загружаю запись игры от нейросети-агента (сервис записи — GitHub Actions)…',
        'Loading the game recording from the neural agent (recording service — GitHub Actions)…'));
      loadManifests();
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
        'Живой раздел: в окне выше — записи экрана, которые делает нейросеть-агент из этого чата внутри самой игры на idlearc.com. Сервис записи (GitHub Actions) открывает игру, кликает по её экранам, записывает видео и кадры шагов — их можно перепроверять по файлам recordings/shots. Нужно пройти или проверить место в игре? Напишите в чате — я запущу сервис, и запись появится здесь. Здесь же приложение держит онлайн-сеанс с IdleArc.com по вашему токену, а журнал ниже записывает каждый переход и каждое подтверждённое действие с временем.',
        'Live section: the window above shows screen recordings made by the neural agent from this chat inside the game itself at idlearc.com. The recording service (GitHub Actions) opens the game, clicks through its screens and records video plus step frames — files in recordings/shots let you re-check elements. Need to walk through or verify a place in the game? Write in the chat — I will run the service and the recording will appear here. The app also keeps its online session with IdleArc.com here using your token, and the log below records every navigation and confirmed action with a timestamp.'))));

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
        el('label', { class: 'field' }, t('ac.token'), inpToken),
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
