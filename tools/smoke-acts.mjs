#!/usr/bin/env node
/* DOM-смоук экрана «Активности» (www/view-game.js, view 'acts') без браузера:
   открывает КАЖДУ кликабельную карточку, кликает кнопки в модалках и проверяет,
   что подтверждения уходят на официальные эндпоинты. Запуск: node tools/smoke-acts.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);

class Fake {
  constructor(tag) {
    this.tag = tag; this.nodeType = 1; this.children = []; this.dataset = {};
    this.style = {}; this.attrs = {}; this._text = ''; this._on = {}; this._parent = null;
  }
  get classList() { const s = this.className || ''; return { contains: (c) => s.split(/\s+/).includes(c) }; }
  append(...kids) {
    for (const k of kids.flat(Infinity)) {
      if (k == null || k === false) continue;
      const node = typeof k === 'object' ? k : String(k);
      if (typeof node === 'object') node._parent = this;
      this.children.push(node);
    }
    if (this.tag === 'select' && this.value == null) {
      const first = this.children.find((c) => typeof c === 'object' && c.attrs && c.attrs.value != null);
      if (first) this.value = first.attrs.value;
    }
  }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
  replaceWith(node) {
    const p = this._parent;
    if (!p) return;
    const i = p.children.indexOf(this);
    if (i >= 0) { p.children[i] = node; node._parent = p; }
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener() {}
  querySelectorAll() { return []; }
  closest() { return null; }
  remove() {}
}
function fakeEl(tag, attrs, ...children) {
  const n = new Fake(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n._text = String(v);
    else if (k.startsWith('on')) n._on[k.slice(2)] = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k === 'value') { n.value = v; n.setAttribute(k, String(v)); }
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  n.append(...children);
  return n;
}
const textOf = (node) => typeof node === 'string' ? node
  : (node._text || '') + (node.children || []).map(textOf).join(' ');
const tick = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
function findAll(node, pred, out = []) {
  if (typeof node === 'string' || !node) return out;
  if (pred(node)) out.push(node);
  for (const c of node.children || []) findAll(c, pred, out);
  return out;
}
const findBtn = (root, needle) => findAll(root, (n) => n.tag === 'button' && textOf(n).includes(needle))[0];
async function click(btn, label) {
  assert.ok(btn, `кнопка «${label}» найдена`);
  assert.ok(btn._on.click, `у кнопки «${label}» есть обработчик клика`);
  await btn._on.click({ target: btn });
  await tick();
}

const systems = JSON.parse(readFileSync(new URL('../www/data/systems.json', import.meta.url), 'utf8'));
const store = new Map();
let tokenOn = true;
let failTower = false;
const posts = [];
const activated = [];
let premiumOpened = 0;
const MOCK = {
  '/api/tower/status': { boss: { floor: 12, name: 'Hydra', hp: 1000, weakness: 'fire', image: '', rewards: { gold: 5, rubies: 2, pet_eggs: 0 } }, highest_floor: 20, seconds_until_retry: 0, can_attempt: true },
  '/api/dungeon': {
    isDungeonOnCooldown: false, dungeon_tickets: 3, auto_dungeon_enabled: false,
    daily_auto_dungeon_count: 1, daily_auto_dungeon_cap: 3,
    dungeonPossibleGoldMin30min: 100, dungeonPossibleGoldMax30min: 200,
    dungeonPossibleGoldMin2hr: 300, dungeonPossibleGoldMax2hr: 500,
    dungeonPossibleGoldMin8hr: 900, dungeonPossibleGoldMax8hr: 1500,
    is2hrDungeonLocked: false, is8hrDungeonLocked: true,
    kinds: [{ key: 'normal', locked: false }, { key: 'hard', locked: true }],
  },
  '/api/boss-fight/status': {
    seconds_until_available: 0, can_fight: true, highest_damage: 5000, total_fights: 10,
    boss_tickets: 2, auto_boss_enabled: false, daily_auto_boss_count: 1, daily_auto_boss_cap: 3,
    brackets: [{ name: 'B1', min_damage: 0, max_damage: 10000 }, { name: 'B2', min_damage: 10001, max_damage: 50000 }],
  },
  '/api/season-pass': { pass: { level: 5, levels: 50, points_into_level: 10, points_per_level: 100, points: 510, premium: false, claimable_count: 2 } },
};

globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.document = { body: new Fake('body'), querySelectorAll: () => [], querySelector: () => null, createElement: (t) => new Fake(t) };
const clearModals = () => { globalThis.document.body.children = []; };
const lastModal = () => globalThis.document.body.children.at(-1);

globalThis.IA = {
  lang: 'ru',
  el: fakeEl,
  clear: (n) => { n.children = []; return n; },
  fmtNum: (v) => String(v),
  t: (k) => k,
  titleCase: (s) => String(s || '').replace(/_/g, ' '),
  profile: () => ({ ml: 88, cls: 3, goal: 'attack' }),
  gicon: () => fakeEl('span', { class: 'gicon' }),
  activate: (name) => { activated.push(name); },
  showPremium: () => { premiumOpened++; },
  keepScroll: (fn) => { fn(); return true; },
  lsGet: (k) => store.get(k) ?? null,
  lsSet: (k, v) => store.set(k, v),
  getJSON: (k, def) => { try { const v = store.get(k); return v ? JSON.parse(v) : def; } catch { return def; } },
  setJSON: (k, v) => store.set(k, JSON.stringify(v)),
  data: { systems, forge: { materials: [] } },
  live: {
    hasToken: () => tokenOn,
    img: () => '',
    get: async (path) => {
      if (failTower && path === '/api/tower/status') throw new Error('network down');
      if (MOCK[path]) return MOCK[path];
      throw new Error('no mock for ' + path);
    },
    post: async (path, body) => { posts.push([path, body ?? null]); return { success: true, gold: 123 }; },
    key: (arr) => JSON.stringify(arr),
    dashboard: async () => ({}),
  },
};

require('../www/ref-engine.js');
const views = {};
globalThis.IA.registerView = (name, fn) => { views[name] = fn; };
require('../www/view-game.js');
assert.ok(views.acts, 'view-game зарегистрировал экран acts');

/* --- без токена: карточка подключения --- */
tokenOn = false;
let root = new Fake('div');
await views.acts(root);
await click(findBtn(root, 'Подключить'), 'Подключить (без токена)');
assert.ok(activated.includes('account'), 'без токена кнопка ведёт в аккаунт');
console.log('OK: ветка без токена');

/* --- с токеном: структура экрана --- */
tokenOn = true; activated.length = 0; posts.length = 0;
root = new Fake('div');
await views.acts(root);
await tick();
let text = textOf(root);
for (const h of ['Соло', 'Группа', 'Задания и события', 'Arcstone', 'Справочники', 'Хэллоуин', 'Магазин', 'Восхождение', 'Башня', 'Подземелье', 'Бой с боссом', 'Arc Pass', 'Рейд Разлома', 'Задания', 'События', 'Ежедневные задания', 'Достижения', 'Starbreaker'])
  assert.ok(text.includes(h), `экран содержит «${h}»`);
const grids = findAll(root, (n) => (n.className || '').split(/\s+/).includes('acts'));
assert.ok(grids.length >= 4, 'четыре игровые секции активностей');
const gridText = (g) => textOf(g);
assert.ok(gridText(grids[0]).includes('Босс гильдии'), 'босс гильдии — в секции «Соло» (как в игре)');
assert.ok(!gridText(grids[1]).includes('Босс гильдии'), 'босса гильдии нет в «Группе»');
console.log('OK: структура секций (босс гильдии в «Соло», как в игре)');

/* --- кликаем каждую карточку и кнопки внутри --- */
const card = (title) => findBtn(root, title);

// Башня: карточка → модалка → штурм
clearModals();
await click(card('Башня'), 'карточка Башни');
const tm = lastModal();
assert.ok(tm && textOf(tm).includes('Штурмовать этаж'), 'модалка башни со штурмом');
await click(findBtn(tm, 'Штурмовать этаж'), 'Штурмовать этаж');
assert.ok(textOf(lastModal()).includes('Подтвердить'), 'подтверждение штурма');
await click(findBtn(lastModal(), 'Подтвердить'), 'Подтвердить штурм');
assert.ok(posts.some(([p]) => p === '/api/tower/attempt'), 'POST /api/tower/attempt');
console.log('OK: Башня → штурм этажа');

// Подземелье: игровой экран с каруселью, сегментами длительности; 8 ч заблокирована
clearModals();
await click(card('Подземелье'), 'карточка Подземелья');
const dm = lastModal();
assert.ok(textOf(dm).includes('Склеп') && textOf(dm).includes('Что ты найдёшь'), 'экран подземелья: карусель видов и лут');
const segBtn = (label) => findAll(lastModal(), (n) => n.tag === 'button' && textOf(n).trim() === label)[0];
await click(segBtn('8ч'), 'сегмент 8ч');
const run8 = findBtn(lastModal(), 'Пойти на 8ч');
assert.ok(run8 && run8.attrs.disabled === '', 'поход на 8ч заблокирован (disabled)');
await click(segBtn('30мин'), 'сегмент 30мин');
await click(findBtn(lastModal(), 'Пойти на 30м'), 'Пойти на 30м');
await click(findBtn(lastModal(), 'Подтвердить'), 'Подтвердить поход');
assert.ok(posts.some(([p]) => p === '/api/dungeon/go/30min'), 'POST /api/dungeon/go/30min');
console.log('OK: Подземелье → поход 30 мин (8ч заблокировано)');

// Босс: бой и автобой
clearModals();
await click(card('Бой с боссом'), 'карточка Босса');
const bm = lastModal();
assert.ok(textOf(bm).includes('Пороги наград'), 'у босса показан блок порогов наград');
assert.ok(textOf(bm).includes('Тренировка'), 'у босса есть тренировочный бой');
await click(findBtn(bm, 'Выкл'), 'переключатель автобоя (Выкл)');
await click(findBtn(lastModal(), 'Подтвердить'), 'Подтвердить автобой');
assert.ok(posts.some(([p, b]) => p === '/api/boss-fight/auto/toggle' && b && b.enabled === true), 'POST автобой {enabled:true}');
clearModals();
await click(card('Бой с боссом'), 'карточка Босса (бой)');
await click(findBtn(lastModal(), 'Начать бой'), 'Начать бой');
await click(findBtn(lastModal(), 'Подтвердить'), 'Подтвердить бой');
assert.ok(posts.some(([p]) => p === '/api/boss-fight/start'), 'POST /api/boss-fight/start');
clearModals();
await click(card('Бой с боссом'), 'карточка Босса (тренировка)');
await click(findBtn(lastModal(), 'Тренировка'), 'Тренировка');
await click(findBtn(lastModal(), 'Подтвердить'), 'Подтвердить тренировку');
assert.ok(posts.some(([p]) => p === '/api/boss-fight/practice'), 'POST /api/boss-fight/practice');
console.log('OK: Босс → бой, автобой и тренировка');

// Arc Pass: забрать награды
clearModals();
await click(card('Arc Pass'), 'карточка Arc Pass');
await click(findBtn(lastModal(), 'Забрать награды'), 'Забрать награды');
await click(findBtn(lastModal(), 'Подтвердить'), 'Подтвердить получение');
assert.ok(posts.some(([p]) => p === '/api/season-pass/claim-all'), 'POST /api/season-pass/claim-all');
console.log('OK: Arc Pass → забрать награды');

// Босс гильдии: сначала игровой экран, потом подтверждение
clearModals();
await click(card('Босс гильдии'), 'карточка Босса гильдии');
assert.ok(textOf(lastModal()).includes('Атаковать босса'), 'экран босса гильдии с кнопкой атаки');
await click(findBtn(lastModal(), 'Атаковать босса'), 'Атаковать босса');
assert.ok(textOf(lastModal()).includes('Подтвердить'), 'подтверждение босса гильдии');
await click(findBtn(lastModal(), 'Подтвердить'), 'Подтвердить босса гильдии');
assert.ok(posts.some(([p]) => p === '/api/guild-boss/start'), 'POST /api/guild-boss/start');
console.log('OK: Босс гильдии → бой');

// Рейд Разлома: справочная модалка с конфигом
clearModals();
await click(card('Рейд Разлома'), 'карточка Рейда');
assert.ok(textOf(lastModal()).includes('×'), 'модалка рейда с множителями тиров');
console.log('OK: Рейд Разлома → справочная модалка');

// Задания: переход в «Прогресс»
clearModals(); activated.length = 0;
await click(card('Задания'), 'карточка Заданий');
assert.ok(activated.includes('progress'), '«Задания» ведут в экран progress');
console.log('OK: Задания → экран «Прогресс»');

// События: модалка с баффами из конфига
clearModals();
await click(card('События'), 'карточка Событий');
assert.ok(textOf(lastModal()).toLowerCase().includes('drop'), 'модалка событий содержит типы баффов');
console.log('OK: События → модалка с баффами');

/* --- ежедневки: ввод ML перерисовывает цели --- */
const mlInput = findAll(root, (n) => n.tag === 'input' && n._on.change)[0];
assert.ok(mlInput, 'поле ввода ML в ежедневках');
mlInput.value = '100';
await mlInput._on.change({ target: mlInput });
await tick();
console.log('OK: ежедневки — смена ML без ошибок');

/* --- ошибочная ветка: карточка ошибки не кликабельна --- */
failTower = true;
root = new Fake('div');
await views.acts(root);
await tick();
const badCard = findBtn(root, 'tower/status');
assert.ok(badCard && badCard.attrs.disabled === '', 'карточка ошибки отключена (disabled)');
assert.ok(!badCard._on.click, 'у карточки ошибки нет обработчика клика');
console.log('OK: ошибочная карточка не кликабельна');

/* --- всплывающая шторка «Активности» поверх экрана --- */
clearModals();
await IA.openActsSheet();
const sheet = findAll(globalThis.document.body, (n) => (n.className || '').split(/\s+/).includes('acts-sheet-wrap'))[0];
assert.ok(sheet, 'шторка активностей открыта поверх экрана');
const sheetText = textOf(sheet);
assert.ok(sheetText.includes('Хэллоуин'), 'шторка: сезонный баннер сверху');
await click(findBtn(sheet, 'Магазин'), 'Магазин в шторке');
const shopModal = lastModal();
assert.ok(textOf(shopModal).includes('34 000'), 'магазин: паки arcstone как в игре');
assert.ok(textOf(shopModal).includes('Только на телефоне'), 'магазин: покупка только в приложении');
await click(findBtn(shopModal, 'Бонус Premium'), 'Бонус Premium в магазине');
assert.ok(premiumOpened === 1, 'кнопка Premium открывает премиум');
clearModals();
activated.length = 0;
await click(findBtn(sheet, 'Восхождение'), 'Восхождение в шторке');
assert.ok(textOf(lastModal()).includes('Все тиры подъёма'), 'восхождение: экран со всеми тирами');
await click(findBtn(lastModal(), 'Открыть в «Прогрессе»'), 'Открыть в Прогрессе');
assert.ok(activated.includes('progress'), 'Восхождение ведёт в «Прогресс»');
const closeBtn = findAll(sheet, (n) => n.tag === 'button' && textOf(n).trim() === '✕')[0];
assert.ok(closeBtn && closeBtn._on.click, 'у шторки есть кнопка закрытия');
console.log('OK: всплывающая шторка «Активности» (баннер, магазин, восхождение)');

/* --- вторая страничка раздела: «Обзор» (progress) и его чекбоксы --- */
require('../www/view-progress.js');
assert.ok(views.progress, 'view-progress зарегистрировал экран progress');
root = new Fake('div');
await views.progress(root);
await tick();
text = textOf(root);
assert.ok(text.includes('Arcstone-подъём'), 'Обзор: карточка arcstone-подъёма');
assert.ok(text.includes('Сеты снаряжения'), 'Обзор: карточка сетов');
assert.ok(text.includes('Факел'), 'Обзор: карточка факела');
const box = findAll(root, (n) => n.tag === 'input' && n.attrs.type === 'checkbox' && n._on.change)[0];
assert.ok(box, 'Обзор: чекбоксы чек-листа глав кликабельны');
box.attrs.checked = true;
await box._on.change({ target: { checked: true } });
await tick();
const saved = JSON.parse(store.get('ia3:progress:v1') || '{}');
assert.ok(Object.values(saved).some(Boolean), 'Обзор: отметка чек-листа сохраняется');
console.log('OK: страничка «Обзор» (progress) — карточки и чекбоксы');
/* --- раздел «Трансляция» (кружок уровня): онлайн-сеанс, токен, журнал кликов --- */
IA.toast = () => {};
IA.updateHero = () => {};
require('../www/view-account.js');
require('../www/view-broadcast.js');
assert.ok(views.broadcast, 'view-broadcast зарегистрировал экран broadcast');
store.delete('ia3:account:v1');
store.delete('ia3:actionlog:v1');
let bRoot = new Fake('div');
await views.broadcast(bRoot);
await tick();
let bText = textOf(bRoot);
assert.ok(bText.includes('Трансляция'), 'раздел трансляции: заголовок');
assert.ok(bText.includes('Сохранить токен'), 'трансляция: поле токена для входа в сеанс');
const tokInp = findAll(bRoot, (n) => n.tag === 'input' && n.attrs.type === 'text')[0];
assert.ok(tokInp, 'поле ввода токена в трансляции');
tokInp.value = 'y'.repeat(48);
await click(findBtn(bRoot, 'Сохранить токен'), 'Сохранить токен в трансляции');
await tick();
const savedAcc = JSON.parse(store.get('ia3:account:v1') || 'null');
assert.ok(savedAcc && savedAcc.token === 'y'.repeat(48), 'токен из трансляции сохранён');
const log1 = JSON.parse(store.get('ia3:actionlog:v1') || '[]');
assert.ok(log1.some((e) => e.text.includes('Токен сохранён')), 'клик записан в журнал трансляции');
IA.logAction('Тестовый клик');
const log2 = JSON.parse(store.get('ia3:actionlog:v1') || '[]');
assert.ok(log2[0] && log2[0].text === 'Тестовый клик', 'журнал кликов: новая запись сверху');
bRoot = new Fake('div');
await views.broadcast(bRoot);
assert.ok(textOf(bRoot).includes('онлайн'), 'трансляция показывает онлайн-статус после входа');
assert.ok(textOf(bRoot).includes('Журнал кликов'), 'трансляция показывает журнал кликов');
/* окно записи экрана: настоящая видеозапись от нейросети-агента + манифест шагов */
assert.ok(findAll(bRoot, (n) => (n.className || '').split(/\s+/).includes('bc-screen')).length === 1, 'трансляция: окно записи экрана есть');
let bcVid = findAll(bRoot, (n) => n.tag === 'video')[0];
assert.ok(bcVid && String(bcVid.attrs.src || '').includes('game-tour.webm'), 'трансляция: видео записи игры нейросетью встроено в окно');
assert.ok(findAll(bRoot, (n) => n.tag === 'button' && textOf(n).includes('Запустить запись игры')).length === 1, 'трансляция: кнопка САМА запускает запись игры из приложения (button, не ссылка на GitHub)');
assert.ok(findAll(bRoot, (n) => n.tag === 'a' && textOf(n).includes('Запустить запись игры')).length === 0, 'трансляция: кнопка запуска НЕ ведёт на страницу GitHub');
assert.ok(findAll(bRoot, (n) => n.tag === 'input' && n.attrs.type === 'password' && String(n.attrs.placeholder || '').includes('github_pat')).length === 1, 'трансляция: панель GitHub-токена для запуска записи есть');
/* Кнопка запускает запись САМА: POST dispatches в GitHub API по сохранённому токену */
store.set('ia3:ghtoken:v1', JSON.stringify({ token: 'github_pat_smoke_token_123456' }));
const ghCalls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  ghCalls.push({ url: String(url), opts });
  if (String(url).includes('/dispatches')) return { ok: true, status: 204, json: async () => ({}) };
  if (String(url).includes('/runs')) return { ok: true, status: 200, json: async () => ({ workflow_runs: [{ status: 'completed', conclusion: 'success', created_at: new Date().toISOString() }] }) };
  return { ok: false, status: 404, json: async () => ({}) };
};
bRoot = new Fake('div');
await views.broadcast(bRoot);
await tick();
const launchBtnSmoke = findBtn(bRoot, 'Запустить запись игры');
assert.ok(launchBtnSmoke, 'трансляция: кнопка запуска записи найдена при сохранённом токене');
await launchBtnSmoke._on.click({ target: launchBtnSmoke });
await tick();
const dispCall = ghCalls.find((c) => c.url.includes('/actions/workflows/record-game.yml/dispatches'));
assert.ok(dispCall, 'трансляция: кнопка сама послала dispatch в GitHub API, без страницы GitHub');
assert.strictEqual(dispCall.opts.method, 'POST', 'трансляция: dispatch уходит POST-запросом');
assert.strictEqual(JSON.parse(dispCall.opts.body).ref, 'main', 'трансляция: dispatch запускает ветку main');
assert.ok(String(dispCall.opts.headers.Authorization).startsWith('Bearer github_pat_'), 'трансляция: dispatch авторизован сохранённым токеном');
globalThis.fetch = realFetch;
store.delete('ia3:ghtoken:v1');
bcVid = findAll(bRoot, (n) => n.tag === 'video')[0];
IA._bcApplyManifest({
  source: 'game',
  durationSec: 20,
  steps: [
    { t: 0, view: 'advice', ru: 'Старт', en: 'Start' },
    { t: 5, view: 'battle', ru: 'Бой', en: 'Battle' },
  ],
});
assert.ok(IA._bcState().steps === 2, 'трансляция: манифест записи применён');
IA._bcSeekStep(1);
await tick();
assert.ok(bcVid.currentTime === 5, 'трансляция: кадр таймлайна перематывает запись');
const capEl = findAll(bRoot, (n) => (n.className || '').split(/\s+/).includes('bc-caption-line'))[0];
assert.ok(capEl && textOf(capEl).includes('Бой'), 'трансляция: подпись шага нейросети в окне');
await click(findBtn(bRoot, '1. Старт'), 'кадр таймлайна «Старт»');
assert.ok(bcVid.currentTime === 0, 'трансляция: клик по кадру перематывает к началу');
console.log('OK: раздел «Трансляция» (онлайн-сеанс, токен, журнал кликов)');
console.log('OK: трансляция — окно с видео, манифест шагов и перемотка по кадрам');

/* --- «Подбор снаряжения»: автоподбор офлайн (каталог + аффиксы цели) --- */
IA.clsName = (id) => 'Class ' + id;
IA.statName = (k) => String(k);
IA.setProfile = (p) => { IA._profile = p; };
IA.data.gear = JSON.parse(readFileSync(new URL('../www/data/gear.json', import.meta.url), 'utf8'));
IA.data.forge = JSON.parse(readFileSync(new URL('../www/data/forge.json', import.meta.url), 'utf8'));
require('../www/opt-engine.js');
require('../www/view-gear.js');
assert.ok(views.gear, 'view-gear зарегистрировал экран gear');
tokenOn = false;
let gRoot = new Fake('div');
await views.gear(gRoot);
await tick();
const gText = textOf(gRoot);
assert.ok(gText.includes('Автоподбор'), 'автоподбор: вкладка открыта по умолчанию в подборе снаряжения');
assert.ok(gText.includes('Аффиксы под цель'), 'автоподбор офлайн: аффиксы по слотам из каталога');
assert.ok(gText.includes('Подключить аккаунт'), 'автоподбор офлайн: приглашение подключить аккаунт для личных предметов');
console.log('OK: автоподбор снаряжения (офлайн-каталог)');
/* автоподбор онлайн: dashboard-заглушка пустая, но /api/runes отдаёт мок сетки */
MOCK['/api/runes'] = {
  grid: { width: 2, height: 2, runes: [{
    id: 901, level: 10, grid_x: 0, grid_y: 0, is_equipped: true, locked: false,
    type: { slug: 'fury', name: 'Fury', primary_stat: 'attack_damage_percent' },
    shape: { name: 'Single', width: 1, height: 1 },
    bonus: { primary_value: 12, secondary_stat: null, secondary_value: 0 },
    upgrade_cost: 100, awaken: { rank: 0 },
  }] },
  equipped_runes: [], rune_dust: 500, runic_cores: 1, active_rune_words: [],
  inventory_runes: [{
    id: 902, level: 3, grid_x: null, grid_y: null, is_equipped: false, locked: false,
    type: { slug: 'wisdom', name: 'Wisdom', primary_stat: 'exp_gain' },
    shape: { name: 'Single', width: 1, height: 1 },
    bonus: { primary_value: 8, secondary_stat: null, secondary_value: 0 },
    upgrade_cost: 50, awaken: { rank: 0 },
  }],
};
tokenOn = true;
let gLive = new Fake('div');
await views.gear(gLive);
await tick();
await tick();
const glText = textOf(gLive);
assert.ok(glText.includes('Что надеть из ваших предметов'), 'автоподбор онлайн: таблица надевания по своим предметам');
assert.ok(glText.includes('Куда вкладывать пыль'), 'автоподбор онлайн: план прокачки рун пылью');
assert.ok(glText.includes('Поставить в пустые клетки'), 'автоподбор онлайн: постановка рун в пустые клетки');
console.log('OK: автоподбор снаряжения (онлайн по аккаунту)');
/* явная кнопка автоподбора на экране «Снаряжение» (иначе не найти) */
MOCK['/api/dashboard'] = {};
tokenOn = true;
let eqRoot = new Fake('div');
await views.equip(eqRoot);
await tick();
assert.ok(textOf(eqRoot).includes('Автоподбор вещей и рун'), 'снаряжение: явная кнопка автоподбора есть на экране экипировки');
assert.ok(findAll(eqRoot, (n) => n.tag === 'button' && textOf(n).includes('Автоподбор')).length === 1, 'снаряжение: кнопка автоподбора — настоящая кнопка');
console.log('OK: кнопка автоподбора на экране снаряжения');
/* «Применить автоподбор»: свежий план -> окно -> «Выполнить» -> official POSTs */
IA.ui = { modal: (title, ...kids) => { const box = new Fake('div'); box.append(...kids); document.body.children.push(box); return box; } };
IA.live.dashboard = async () => ({
  characterClassId: 1, goldAmount: 1000000, craftingMaterials: {},
  characterEquippedItems: [{ id: 31, name: 'Old Chest', slot: 'chest', type: 'chest_armor', tier: 2, level: 2, awaken_level: 0, tier_level: 0, affixes: [], affix_slots: 2, affix_slots_filled: 0 }],
});
MOCK['/api/items-page/1'] = { data: [{ id: 41, name: 'New Chest', slot: 'chest', type: 'chest_armor', tier: 5, level: 50, awaken_level: 0, tier_level: 0, affixes: [{ name: 'of Crit Chance', value: 2, range_max: 2, readable_bonus_name: 'Critical Chance' }], affix_slots: 4, affix_slots_filled: 1 }], last_page: 1 };
posts.length = 0;
clearModals();
await click(findBtn(gLive, 'Применить автоподбор'), 'кнопка применения автоподбора');
await tick(); await tick(); await tick();
const execBtn = findBtn(document.body, 'Выполнить');
assert.ok(execBtn, 'автоподбор: окно плана с кнопкой «Выполнить» открыто');
await execBtn._on.click({ target: execBtn });
await tick(); await tick(); await tick(); await tick();
assert.ok(posts.some(([p]) => p.includes('/api/equip-item/41')), 'автоподбор применил: лучший предмет надет официальным запросом');
assert.ok(posts.some(([p]) => p.includes('/api/runes/bulk-upgrade')), 'автоподбор применил: пыль вложена в руну');
assert.ok(textOf(document.body).includes('Готово: выполнено'), 'автоподбор: журнал применения показал итог');
console.log('OK: автоподбор применяет изменения по кнопке пользователя');
tokenOn = false;

console.log('SMOKE ACTS OK');
