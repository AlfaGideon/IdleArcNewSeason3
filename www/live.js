/* Живые данные аккаунта: только чтение официальных /api/* с вашим токеном. */
(function () {
  'use strict';
  const { getJSON, setJSON } = IA;
  const BASE = 'https://idlearc.com';
  const mem = new Map(); // path -> { at, data }
  const token = () => (getJSON('ia3:account:v1', null) || {}).token || '';
  let owner = token();

  // Смена/выход из аккаунта — старые данные не показываем.
  function checkOwner() {
    const now = token();
    if (now === owner) return;
    owner = now; mem.clear();
  }

  async function get(path, maxAge = 20000) {
    checkOwner();
    const tk = token();
    if (!tk) throw new Error('no-token');
    const hit = mem.get(path);
    if (hit && Date.now() - hit.at < maxAge) return hit.data;
    const r = await fetch(BASE + path, { headers: { Authorization: 'Bearer ' + tk, Accept: 'application/json' } });
    if (r.status === 401) throw new Error(IA.lang === 'ru' ? '401 — токен истёк, подключите аккаунт заново' : '401 — token expired, link the account again');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();
    if (tk === token()) mem.set(path, { at: Date.now(), data });
    return data;
  }

  // Действие игры: тот же запрос, что отправляет официальный клиент.
  // Вызывается только по нажатию кнопки; повторов нет.
  async function post(path, body) {
    const tk = token();
    if (!tk) throw new Error('no-token');
    const headers = { Authorization: 'Bearer ' + tk, Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    const r = await fetch(BASE + path, { method: 'POST', headers, body: body ? JSON.stringify(body) : undefined });
    const data = await r.json().catch(() => ({}));
    mem.clear();
    if (!r.ok || data.success === false) throw new Error(data.message || data.error || 'HTTP ' + r.status);
    return data;
  }

  // Поля — по фактическому ответу /api/dashboard.
  function ingest(d) {
    if (!d) return;
    const kp = d.monsterLevelProgress || {};
    setJSON('ia3:hero', {
      name: d.characterName, tag: d.guild && d.guild.tag, cls: d.characterClassId,
      level: d.level, levelProgress: d.levelProgress, ml: d.monsterLevel,
      gold: d.goldAmount, rubies: d.rubyAmount, eggs: d.petEggsAmount,
      arcstone: d.arcstone ?? d.account_arcstone,
      kills: kp.kills, killsReq: kp.kills_required,
    });
    applyProfile(d);
    // История прогресса («Сейчас»): снимок при каждой синхронизации; ошибки не ломают ingest.
    try { if (IA.recordHistory) IA.recordHistory(d); } catch {}
    IA.updateHero();
  }
  // класс и ML для «Советов» и планировщиков — из аккаунта; ручной выбор
  // сохраняется, пока значение в игре не изменилось
  function applyProfile(d) {
    if (d.characterId != null) IA.lsSet('ia3:active-char', String(d.characterId));
    const p = { ...IA.profile() };
    const mark = d.characterClassId + ':' + d.monsterLevel;
    if (p.synced === mark) return;
    if (d.characterClassId && p.cls !== d.characterClassId) { p.cls = d.characterClassId; p.goal = null; }
    if (d.monsterLevel) p.ml = d.monsterLevel;
    p.synced = mark;
    IA.setProfile(p);
  }

  async function dashboard(maxAge) {
    const tk = token();
    const d = await get('/api/dashboard', maxAge);
    if (tk === token()) ingest(d);
    return d;
  }

  // "static/images/items/x.webp" -> адрес картинки веб-клиента игры
  const img = (p) => (p ? BASE + '/app/assets/assets/images/' + String(p).replace(/^\/?(static\/)?images\//, '') : '');

  /* Стабильный ключ ответа (без учёта порядка ключей) — перерисовка только
     когда данные реально изменились, без мигания «кадрами».
     Периодического поллинга экранов нет — как в игре: свежий запрос при входе
     на экран и после действий; живёт только боевой тик по серверному timing. */
  function stable(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  }
  const key = (data) => { try { return stable(data); } catch { return String(Date.now()); } };

  /* Ритм официального клиента (замерено по сетевому логу игры, ui-scan 2026-12-23):
     следующий combat-tick — ровно через серверные ms_until_next_attack,
     фолбэк — attack_interval_ms. Никаких собственных клампов/эпсилонов поверх. */
  function nextTickWait(timing, fallbackMs) {
    const next = timing && +timing.ms_until_next_attack;
    if (next != null && isFinite(next) && next >= 0) return next;
    const iv = timing && +timing.attack_interval_ms;
    if (iv > 0) return iv;
    return fallbackMs > 0 ? fallbackMs : 1000;
  }
  /* Ресурсы в HUD клиент игры обновляет из наград тика, не перечитывая dashboard:
     золото — дельта (gold/goldStr), рубины/яйца — абсолютные балансы из rewards,
     прогресс ML — killProgress. Чистая функция: возвращает новый hero-объект. */
  function applyRewards(heroIn, w) {
    const hero = { ...(heroIn || {}) };
    if (!w) return hero;
    const goldDelta = w.goldStr != null ? Number(w.goldStr) : (+w.gold || 0);
    if (goldDelta) hero.gold = (+hero.gold || 0) + goldDelta;
    if (w.rubyAmount != null) hero.rubies = +w.rubyAmount;
    if (w.petEggsAmount != null) hero.eggs = +w.petEggsAmount;
    const kp = w.killProgress;
    if (kp) {
      if (kp.current_kills != null) hero.kills = +kp.current_kills;
      if (kp.required_kills != null) hero.killsReq = +kp.required_kills;
      if (kp.monster_level != null) hero.ml = +kp.monster_level;
    }
    return hero;
  }
  IA.live = { get, post, dashboard, ingest, img, key, nextTickWait, applyRewards, hasToken: () => !!token(), reset: () => mem.clear() };
})();
