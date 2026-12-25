/* Сервис записи экрана ИГРЫ (idlearc.com/app) нейросетью-агентом.
   Запускается на GitHub Actions (.github/workflows/record-game.yml):
   агент открывает настоящую игру, кликает по её экранам (красная метка
   в точке клика), записывает видео и снимает кадр каждого шага.
   Результат кладётся в www/recordings/: game-tour.webm + game-manifest.json
   (шаги с метками времени и кадрами shots/) + game-poster.jpg — окно
   «Трансляции» в приложении воспроизводит именно эту запись игры.

   Безопасность — как в ui-scan: все не-GET запросы к /api/ игры
   блокируются локально и никогда не уходят на сервер, поэтому ни один
   клик не может выполнить игровое действие (бой, покупка, разбор).
   Токен сессии берётся из секрета IDLEARC_TOKEN (если задан) и никуда
   не печатается: в манифест попадает только флаг authInjected. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'https://idlearc.com/app/';
const OUT = process.env.REC_OUT || 'www/recordings';
const SHOTS = path.join(OUT, 'shots');
const VPW = 430;
const VPH = 932;
const LABEL = process.env.REC_LABEL || 'tour';

/* Шаги обхода игры: клики в % вьюпорта (430x932, нижняя навигация игры:
   Бой 10% · Персонаж 30% · Гильдия 50% · Питомцы 70% · Активности 90%, y≈94%). */
const STEPS = [
  { click: [10, 94], name: 'battle', ru: 'Вкладка «Бой»', en: 'Battle tab', wait: 2800 },
  { click: [50, 42], name: 'target', ru: 'Тап по монстру в бою', en: 'Tap the monster in battle', wait: 2200 },
  { click: [30, 94], name: 'person', ru: 'Персонаж', en: 'Character', wait: 3200 },
  { wheel: [50, 50, 650], name: 'person-scroll', ru: 'Листаю экран персонажа', en: 'Scrolling the character screen', wait: 1800 },
  { click: [33, 17.5], name: 'runes', ru: 'Руны', en: 'Runes', wait: 2800 },
  { wheel: [50, 50, 500], name: 'runes-scroll', ru: 'Листаю руны', en: 'Scrolling runes', wait: 1600 },
  { click: [57, 17.5], name: 'storage', ru: 'Хранилище', en: 'Storage', wait: 2800 },
  { click: [14, 17.5], name: 'equip2', ru: 'Снаряжение', en: 'Gear', wait: 2400 },
  { click: [50, 94], name: 'guild', ru: 'Гильдия', en: 'Guild', wait: 3000 },
  { click: [70, 94], name: 'pets', ru: 'Питомцы', en: 'Pets', wait: 3000 },
  { click: [90, 94], name: 'activities', ru: 'Активности', en: 'Activities', wait: 3200 },
  { click: [94, 31], name: 'sheet-close', ru: 'Закрываю шторку активностей', en: 'Closing the activities sheet', wait: 2200 },
  { click: [30, 94], name: 'person2', ru: 'Персонаж снова', en: 'Character again', wait: 2600 },
  { click: [10, 94], name: 'battle2', ru: 'Возврат в бой', en: 'Back to battle', wait: 2600 },
];

/* Секрет может содержать голый токен или весь JSON ответа логина —
   извлекаем токен и extras (user/user_id) как в ui-scan. Значения не печатаем. */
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

const SECRET = (process.env.IDLEARC_TOKEN || '').trim();
const EX = SECRET ? extractToken(SECRET) : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  // Старые кадры прошлого запуска не должны попадать в новый коммит.
  for (const f of fs.readdirSync(SHOTS)) {
    if (f.startsWith('shot-')) { try { fs.unlinkSync(path.join(SHOTS, f)); } catch (e) {} }
  }
  const videoTmp = path.join(OUT, 'game-video-tmp');
  fs.mkdirSync(videoTmp, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    viewport: { width: VPW, height: VPH },
    locale: 'ru-RU',
    deviceScaleFactor: 1,
    recordVideo: { dir: videoTmp, size: { width: VPW, height: VPH } },
  });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const elapsed = () => Math.round((Date.now() - t0) / 100) / 10;

  // Реалтайм-чат игры headless не авторизуется — мокаем /broadcasting/auth.
  await page.route(/\/broadcasting\/auth/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"auth":"record-mock"}' }).catch(() => {});
  }).catch(() => {});
  // Сессия из секрета (если задан): официальный клиент хранит токен в
  // localStorage flutter.auth_token JSON-строкой + email_verified/remember_me.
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
  // ТОЛЬКО ЧТЕНИЕ: изменяющие запросы к API игры обрываем локально.
  let blocked = 0;
  await page.route(/idlearc\.com\/api\//, (route) => {
    const m = route.request().method();
    if (m === 'GET' || m === 'OPTIONS') return route.continue().catch(() => {});
    blocked++;
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }).catch(() => {});
  }).catch(() => {});

  const steps = [];
  let shotNo = 0;
  async function shot(name) {
    shotNo++;
    const file = `shot-${String(shotNo).padStart(2, '0')}-${name}.jpg`;
    await page.screenshot({ path: path.join(SHOTS, file), type: 'jpeg', quality: 68 }).catch(() => {});
    return file;
  }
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
    await sleep(600);
  }

  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  } catch (e) {
    console.log('goto warn:', String(e.message).split('\n')[0]);
  }
  await page.waitForSelector('canvas, flutter-view, #host, #app', { timeout: 30000 }).catch(() => {});
  await sleep(9000);
  // Вторая загрузка: приложение восстанавливает сессию из prefs — как старт на устройстве.
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await page.waitForSelector('canvas, flutter-view, #host, #app', { timeout: 30000 }).catch(() => {});
  await sleep(7000);

  /* После обновления игры первым экраном идёт модалка «Список изменений»:
     список длинный, кнопка «Понятно» внизу активируется у конца —
     прокручиваем весь список и жмём её (плюс скрим как запасной вариант),
     иначе все клики обхода уйдут в модалку. */
  const tDismiss = elapsed();
  for (let i = 0; i < 16; i++) {
    await page.mouse.move(VPW / 2, Math.round(VPH * 0.6)).catch(() => {});
    await page.mouse.wheel(0, 700).catch(() => {});
    await sleep(300);
  }
  const dismissShot = await shot('changelog-end');
  steps.push({ t: tDismiss, view: 'changelog', ru: 'Закрываю «Список изменений»', en: 'Closing the changelog', shot: dismissShot });
  for (const [tapY, waitMs] of [[0.93, 1400], [0.93, 1400], [0.08, 1400], [0.93, 1600]]) {
    await mark(VPW / 2, Math.round(VPH * tapY));
    await page.mouse.click(VPW / 2, Math.round(VPH * tapY)).catch(() => {});
    await sleep(waitMs);
  }

  const posterShot = await shot('boot');
  try { fs.copyFileSync(path.join(SHOTS, posterShot), path.join(OUT, 'game-poster.jpg')); } catch (e) {}
  steps.push({ t: elapsed(), view: 'boot', ru: 'Игра загрузилась', en: 'Game loaded', shot: posterShot });
  console.log('boot shot', posterShot, 't=', steps[0].t);

  let prevX = VPW / 2;
  let prevY = VPH / 2;
  for (const s of STEPS) {
    const t = elapsed();
    try {
      if (s.wheel) {
        const x = Math.round(VPW * s.wheel[0] / 100);
        const y = Math.round(VPH * s.wheel[1] / 100);
        await mark(x, y);
        await page.mouse.move(x, y, { steps: 8 });
        await page.mouse.wheel(0, s.wheel[2]);
        prevX = x; prevY = y;
      } else if (s.click) {
        const x = Math.round(VPW * s.click[0] / 100);
        const y = Math.round(VPH * s.click[1] / 100);
        await mark(x, y);
        await page.mouse.move(prevX, prevY, { steps: 2 }).catch(() => {});
        await page.mouse.move(x, y, { steps: 12 });
        await sleep(350);
        await page.mouse.click(x, y);
        prevX = x; prevY = y;
      }
    } catch (e) {
      console.log('step warn', s.name, String(e.message).split('\n')[0]);
    }
    await sleep(s.wait || 2500);
    const file = await shot(s.name);
    steps.push({ t, view: s.name, ru: s.ru, en: s.en, shot: file });
    console.log('step', s.name, 't=', t, 'shot=', file);
  }
  await page.evaluate(() => {
    const d = document.getElementById('agent-dot');
    if (d) d.remove();
  }).catch(() => {});
  await sleep(1200);

  await ctx.close().catch(() => {});
  await browser.close().catch(() => {});

  const videos = fs.readdirSync(videoTmp).filter((f) => f.endsWith('.webm'));
  if (!videos.length) {
    console.error('FAIL: видео не создалось');
    process.exit(1);
  }
  const dest = path.join(OUT, 'game-tour.webm');
  fs.copyFileSync(path.join(videoTmp, videos[0]), dest);
  const manifest = {
    file: 'game-tour.webm',
    source: 'game',
    target: BASE,
    label: LABEL,
    runId: process.env.GITHUB_RUN_ID || 'local',
    recordedAt: new Date().toISOString(),
    durationSec: elapsed(),
    authInjected: !!EX,
    blockedWrites: blocked,
    steps,
  };
  fs.writeFileSync(path.join(OUT, 'game-manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`ГОТОВО: ${dest} (${(fs.statSync(dest).size / 1024).toFixed(0)} КБ), шагов ${steps.length}, заблокировано записей API: ${blocked}`);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
