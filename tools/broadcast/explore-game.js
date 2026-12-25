/* Свободная разведка игры нейросетью-агентом (сервис «Трансляции»).
   Агент проходит idlearc.com/app по всем разделам и кликабельным элементам,
   снимает каждый экран и собирает технические данные: GET-ответы API
   (очищенные от личных полей), ключи localStorage (только длины).
   На выходе: www/recordings/explore/shots/*.jpg + report.json + samples/*.json.
   По этому отчёту агент переносит элементы и визуал в приложение-помощник.

   Только чтение: все не-GET запросы к /api/ блокируются локально
   (как в record-game.js и ui-scan). Токен из секрета IDLEARC_TOKEN
   никуда не печатается. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'https://idlearc.com/app/';
const OUT = process.env.EXPLORE_OUT || 'www/recordings/explore';
const SHOTS = path.join(OUT, 'shots');
const SAMPLES = path.join(OUT, 'samples');
const VPW = 430;
const VPH = 932;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Маршрут разведки: клики в % вьюпорта 430x932.
   Нижняя навигация игры: Бой 10 · Персонаж 30 · Гильдия 50 · Питомцы 70 · Активности 90 (y≈94).
   Вкладки персонажа (калибровано по кадрам): Снаряжение 14 · Руны 33 · Хранилище 57 · Навыки 87 (y≈17.5);
   подвкладки хранилища: Предметы 13 · Самоцветы 50 · Материалы 86 (y≈22). */
const ROUTE = [
  { nav: [10, 94], name: 'battle', ru: 'Бой', en: 'Battle', wait: 2600 },
  { click: [50, 42], name: 'monster', ru: 'Тап по монстру', en: 'Tap monster', wait: 2000 },
  { nav: [30, 94], name: 'person', ru: 'Персонаж · снаряжение', en: 'Character · gear', wait: 3000 },
  { click: [33, 17.5], name: 'runes', ru: 'Руны', en: 'Runes', wait: 2800 },
  { click: [57, 17.5], name: 'storage', ru: 'Хранилище', en: 'Storage', wait: 2800 },
  { click: [50, 22], name: 'storage-gems', ru: 'Хранилище · самоцветы', en: 'Storage · gems', wait: 2400 },
  { click: [86, 22], name: 'storage-mats', ru: 'Хранилище · материалы', en: 'Storage · materials', wait: 2400 },
  { click: [13, 22], name: 'storage-items', ru: 'Хранилище · предметы', en: 'Storage · items', wait: 2400 },
  { click: [87, 17.5], name: 'skills', ru: 'Навыки', en: 'Skills', wait: 3000 },
  { nav: [70, 94], name: 'pets', ru: 'Питомцы', en: 'Pets', wait: 3000 },
  { click: [25, 42], name: 'pet-card', ru: 'Карточка питомца', en: 'Pet card', wait: 2600 },
  { nav: [50, 94], name: 'guild', ru: 'Гильдия', en: 'Guild', wait: 3000 },
  { nav: [90, 94], name: 'activities', ru: 'Активности (шторка)', en: 'Activities sheet', wait: 3000 },
  { click: [25, 44], name: 'tower', ru: 'Активности · Башня', en: 'Activities · Tower', wait: 3000 },
  { key: 'Escape', name: 'back1', ru: 'Назад (Escape)', en: 'Back (Escape)', wait: 1800 },
  { nav: [90, 94], name: 'activities2', ru: 'Активности снова', en: 'Activities again', wait: 2800 },
  { click: [75, 44], name: 'dungeon', ru: 'Активности · Подземелье', en: 'Activities · Dungeon', wait: 3000 },
  { key: 'Escape', name: 'back2', ru: 'Назад (Escape)', en: 'Back (Escape)', wait: 1800 },
  { nav: [10, 94], name: 'battle-final', ru: 'Возврат в бой', en: 'Back to battle', wait: 2600 },
];

function extractToken(raw) {
  const extras = {};
  try {
    const o = JSON.parse(raw);
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      if ('user' in o) extras.user = o.user;
      if ('user_id' in o) extras.user_id = o.user_id;
      const cand = ['token', 'auth_token', 'access_token', 'jwt', 'api_token'];
      for (const k of cand) {
        if (typeof o[k] === 'string' && o[k].length > 20) return { token: o[k], extras };
      }
      if (o.data && typeof o.data === 'object') {
        for (const k of cand) {
          if (typeof o.data[k] === 'string' && o.data[k].length > 20) return { token: o.data[k], extras };
        }
      }
      for (const k of Object.keys(o)) {
        const s = o[k];
        if (typeof s === 'string' && s.length > 40 && !/\s/.test(s)) return { token: s, extras };
      }
      return { token: raw, extras };
    }
  } catch (e) { /* не JSON — голый токен */ }
  return { token: raw, extras };
}

/* Очистка образца ответа: личные поля вырезаем, массивы обрезаем, длинные строки — тоже. */
function clean(o, depth) {
  if (depth > 6) return '…';
  if (Array.isArray(o)) return o.slice(0, 3).map((x) => clean(x, depth + 1));
  if (o && typeof o === 'object') {
    return Object.fromEntries(
      Object.entries(o)
        .filter(([k]) => !/email|token|password|secret|auth|session|cookie|device|referral|^user$|^user_id$|^ip$|guild/i.test(k))
        .map(([k, v]) => [k, clean(v, depth + 1)]),
    );
  }
  if (typeof o === 'string' && o.length > 160) return o.slice(0, 160) + '…';
  return o;
}
function topKeys(o) {
  if (Array.isArray(o)) return [`array(${o.length})`];
  if (o && typeof o === 'object') return Object.keys(o).slice(0, 40);
  return [typeof o];
}

const SECRET = (process.env.IDLEARC_TOKEN || '').trim();
const EX = SECRET ? extractToken(SECRET) : null;

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(SAMPLES, { recursive: true });
  for (const f of fs.readdirSync(SHOTS)) {
    if (f.startsWith('shot-')) { try { fs.unlinkSync(path.join(SHOTS, f)); } catch (e) {} }
  }
  for (const f of fs.readdirSync(SAMPLES)) {
    try { fs.unlinkSync(path.join(SAMPLES, f)); } catch (e) {}
  }
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    viewport: { width: VPW, height: VPH },
    locale: 'ru-RU',
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const elapsed = () => Math.round((Date.now() - t0) / 100) / 10;

  await page.route(/\/broadcasting\/auth/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"auth":"explore-mock"}' }).catch(() => {});
  }).catch(() => {});
  if (EX) {
    await ctx.addInitScript((data) => {
      try {
        window.localStorage.setItem('flutter.auth_token', JSON.stringify(data.token));
        if (data.extras && data.extras.user !== undefined) {
          window.localStorage.setItem('flutter.user', JSON.stringify(data.extras.user));
        }
        if (data.extras && data.extras.user_id !== undefined) {
          window.localStorage.setItem('flutter.user_id', JSON.stringify(data.extras.user_id));
        }
        window.localStorage.setItem('flutter.email_verified', JSON.stringify(true));
        window.localStorage.setItem('flutter.remember_me', JSON.stringify(true));
      } catch (e) {}
    }, { token: EX.token, extras: EX.extras });
  }
  let blocked = 0;
  await page.route(/idlearc\.com\/api\//, (route) => {
    const m = route.request().method();
    if (m === 'GET' || m === 'OPTIONS') return route.continue().catch(() => {});
    blocked++;
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }).catch(() => {});
  }).catch(() => {});

  /* Техническая разведка: GET-ответы официального API (очищенные образцы). */
  const endpoints = [];
  const seenSample = new Set();
  let sampleNo = 0;
  page.on('response', async (r) => {
    try {
      if (r.request().method() !== 'GET') return;
      const u = new URL(r.url());
      if (!/\/api\//.test(u.pathname)) return;
      if (/leaderboard|chat|broadcasting/.test(u.pathname)) return; // чужие данные не собираем
      const pathKey = u.pathname.replace(/\/\d+(\/|$)/g, '/#/');
      let keys = [];
      let sampleFile = null;
      try {
        const body = await r.json();
        keys = topKeys(body);
        if (!seenSample.has(pathKey) && endpoints.length < 80) {
          seenSample.add(pathKey);
          sampleNo++;
          sampleFile = `sample-${String(sampleNo).padStart(2, '0')}-${pathKey.replace(/^\/api\//, '').replace(/[^\w-]+/g, '_')}.json`;
          fs.writeFileSync(path.join(SAMPLES, sampleFile), JSON.stringify(clean(body, 0), null, 1));
        }
      } catch (e) { /* не JSON */ }
      const rec = { path: pathKey, status: r.status(), keys };
      if (sampleFile) rec.sample = sampleFile;
      if (!endpoints.some((e) => e.path === pathKey && e.status === rec.status)) endpoints.push(rec);
    } catch (e) { /* шум сети игнорируем */ }
  });

  async function mark(x, y) {
    await page.evaluate(({ x, y }) => {
      let d = document.getElementById('agent-dot');
      if (!d) {
        d = document.createElement('div');
        d.id = 'agent-dot';
        d.style.cssText = 'position:fixed;z-index:2147483647;width:38px;height:38px;border:4px solid #ff3b30;border-radius:50%;background:rgba(255,59,48,.3);pointer-events:none;transform:translate(-50%,-50%);box-shadow:0 0 14px #ff3b30;';
        document.documentElement.appendChild(d);
      }
      d.style.left = x + 'px';
      d.style.top = y + 'px';
    }, { x, y }).catch(() => {});
    await sleep(550);
  }
  let shotNo = 0;
  async function shot(name) {
    shotNo++;
    const file = `shot-${String(shotNo).padStart(2, '0')}-${name}.jpg`;
    await page.screenshot({ path: path.join(SHOTS, file), type: 'jpeg', quality: 68 }).catch(() => {});
    return file;
  }
  async function tap(xPct, yPct) {
    const x = Math.round(VPW * xPct / 100);
    const y = Math.round(VPH * yPct / 100);
    await mark(x, y);
    await page.mouse.click(x, y).catch(() => {});
    return [x, y];
  }

  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  } catch (e) {
    console.log('goto warn:', String(e.message).split('\n')[0]);
  }
  await page.waitForSelector('canvas, flutter-view, #host, #app', { timeout: 30000 }).catch(() => {});
  await sleep(9000);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await page.waitForSelector('canvas, flutter-view, #host, #app', { timeout: 30000 }).catch(() => {});
  await sleep(7000);

  /* Закрываем «Список изменений» как в record-game.js. */
  for (let i = 0; i < 16; i++) {
    await page.mouse.move(VPW / 2, Math.round(VPH * 0.6)).catch(() => {});
    await page.mouse.wheel(0, 700).catch(() => {});
    await sleep(300);
  }
  for (const tapY of [0.93, 0.93, 0.08, 0.93]) {
    await mark(VPW / 2, Math.round(VPH * tapY));
    await page.mouse.click(VPW / 2, Math.round(VPH * tapY)).catch(() => {});
    await sleep(1400);
  }
  await page.evaluate(() => {
    const d = document.getElementById('agent-dot');
    if (d) d.remove();
  }).catch(() => {});

  const reportSteps = [];
  const bootShot = await shot('boot');
  reportSteps.push({ name: 'boot', ru: 'Игра загрузилась', en: 'Game loaded', shot: bootShot, t: elapsed() });
  console.log('boot', bootShot);

  for (const s of ROUTE) {
    const t = elapsed();
    try {
      if (s.key) {
        await page.keyboard.press(s.key).catch(() => {});
      } else if (s.nav) {
        await tap(s.nav[0], s.nav[1]);
      } else if (s.click) {
        await tap(s.click[0], s.click[1]);
      }
    } catch (e) {
      console.log('step warn', s.name, String(e.message).split('\n')[0]);
    }
    await sleep(s.wait || 2500);
    const file = await shot(s.name);
    reportSteps.push({ name: s.name, ru: s.ru, en: s.en, shot: file, t });
    console.log('step', s.name, file);
  }
  await sleep(2500); // дать последним GET-ответам долететь в перехватчик

  let lsKeys = [];
  try {
    lsKeys = await page.evaluate(() =>
      Object.keys(window.localStorage).slice(0, 80).map((k) => ({ k, len: (window.localStorage.getItem(k) || '').length })));
  } catch (e) { /* localStorage недоступен */ }

  const report = {
    at: new Date().toISOString(),
    target: BASE,
    authInjected: !!EX,
    blockedWrites: blocked,
    durationSec: elapsed(),
    steps: reportSteps,
    endpoints,
    lsKeys,
  };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`ГОТОВО: шагов ${reportSteps.length}, эндпоинтов ${endpoints.length}, образцов ${sampleNo}, заблокировано записей ${blocked}`);
  await ctx.close().catch(() => {});
  await browser.close().catch(() => {});
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
