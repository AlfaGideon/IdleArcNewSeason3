/* Живой релей-кадр: игра в GitHub Actions пишет frame.jpg + status.json
 * в RELAY_REPO каждые ~2 с; пуш в ветку live-relay делает отдельный
 * шелловый цикл в workflow (механика ui-scan, проверена).
 * Песочница забирает ветку и показывает кадры онлайн.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const REPO = process.env.RELAY_REPO || process.cwd();
const SECONDS = parseInt(process.env.LIVE_SECONDS || '300', 10);

const CLICKS = [
  ['закрыть приветствие', 11, 50],
  ['вкладка БОЙ', 32, 93],
  ['вкладка ПЕРСОНАЖ', 41, 93],
  ['вкладка ГИЛЬДИЯ', 50, 93],
  ['вкладка ПИТОМЦЫ', 59, 93],
  ['вкладка АКТИВНОСТИ', 68, 93],
  ['окно ХАРАКТЕРИСТИКИ', 39, 10],
  ['закрыть окно', 11, 50],
];

function loadLogin() {
  const raw = (process.env.IDLEARC_TOKEN || '').trim();
  if (!raw) throw new Error('IDLEARC_TOKEN is empty');
  try {
    const o = JSON.parse(raw);
    for (const k of ['token', 'auth_token', 'access_token']) {
      if (typeof o[k] === 'string' && o[k].length > 20) {
        return { token: o[k], user: o.user, user_id: o.user_id };
      }
    }
  } catch (e) {}
  return { token: raw };
}

/* Скрипт шагов агента: tools/live-relay/script.json (та же папка в раннере).
 * Формат: { "steps": [ {"click":[x%,y%],"label":"…","wait":с},
 *                      {"scroll":px,"label":"…","wait":с},
 *                      {"label":"осмотр","wait":с} ] }
 * Если файла нет — работает прежний встроенный тур. */
function loadScript() {
  try {
    const p = path.join(__dirname, 'script.json');
    if (!fs.existsSync(p)) return null;
    const s = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Array.isArray(s.steps) && s.steps.length) return s;
  } catch (e) {}
  return null;
}

let action = 'Запуск…';
let frameId = 0;
let pageUrl = '';

function writeStatus() {
  fs.mkdirSync(REPO, { recursive: true });
  fs.writeFileSync(
    path.join(REPO, 'status.json'),
    JSON.stringify({ action, frameId, at: Date.now(), url: pageUrl })
  );
}

function writeFrame(buf) {
  frameId++;
  writeStatus();
  if (buf) fs.writeFileSync(path.join(REPO, 'frame.jpg'), buf);
}

(async () => {
  writeStatus();
  const creds = loadLogin();
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    locale: 'ru-RU',
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript(
    (d) => {
      try {
        localStorage.setItem('flutter.auth_token', JSON.stringify(d.token));
        if (d.user !== undefined)
          localStorage.setItem('flutter.user', JSON.stringify(d.user));
        if (d.user_id !== undefined)
          localStorage.setItem('flutter.user_id', JSON.stringify(d.user_id));
        localStorage.setItem('flutter.email_verified', JSON.stringify(true));
        localStorage.setItem('flutter.remember_me', JSON.stringify(true));
      } catch (e) {}
    },
    creds
  );
  const page = await ctx.newPage();
  await page
    .route(/\/broadcasting\/auth/, (route) =>
      route
        .fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{"auth":"relay-mock"}',
        })
        .catch(() => {})
    )
    .catch(() => {});

  action = 'Открываю idlearc.com/app/…';
  writeStatus();
  await page
    .goto('https://idlearc.com/app/', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    })
    .catch(() => {});
  const sync = () => {
    try {
      pageUrl = page.url();
    } catch (e) {}
  };
  sync();
  action = 'Игра загружается и входит в аккаунт… [' + pageUrl + ']';
  const loadTill = Date.now() + 15000;
  while (Date.now() < loadTill) {
    await page.waitForTimeout(2000);
    try {
      writeFrame(await page.screenshot({ type: 'jpeg', quality: 60 }));
    } catch (e) {}
  }

  const mark = async (x, y) => {
    await page
      .evaluate(
        ({ x, y }) => {
          let d = document.getElementById('relay-dot');
          if (!d) {
            d = document.createElement('div');
            d.id = 'relay-dot';
            d.style.cssText =
              'position:fixed;z-index:2147483647;width:38px;height:38px;' +
              'border:4px solid #ff3b30;border-radius:50%;' +
              'background:rgba(255,59,48,.3);pointer-events:none;' +
              'transform:translate(-50%,-50%);box-shadow:0 0 14px #ff3b30;';
            document.documentElement.appendChild(d);
          }
          d.style.left = x + 'px';
          d.style.top = y + 'px';
        },
        { x, y }
      )
      .catch(() => {});
    await page.waitForTimeout(500);
  };

  const shot = async () => {
    try {
      writeFrame(await page.screenshot({ type: 'jpeg', quality: 60 }));
    } catch (e) {}
  };

  const started = Date.now();
  const script = loadScript();
  const withinBudget = () => Date.now() - started < SECONDS * 1000;

  const runStep = async (st) => {
    sync();
    const at = () => (pageUrl ? ' @' + pageUrl.replace(/^https?:\/\//, '') : '');
    if (Array.isArray(st.click)) {
      const [xp, yp] = st.click;
      const x = Math.round((1366 * xp) / 100);
      const y = Math.round((900 * yp) / 100);
      action = 'Клик: ' + (st.label || '') + at();
      await mark(x, y);
      await shot();
      await page.mouse.click(x, y).catch(() => {});
    } else if (typeof st.scroll === 'number') {
      action = 'Прокрутка: ' + (st.label || '') + at();
      await shot();
      await page.mouse.wheel(0, st.scroll).catch(() => {});
    } else {
      action = (st.label || 'Пауза…') + at();
      await shot();
    }
    sync();
    const till = Date.now() + (st.wait || 4) * 1000;
    while (Date.now() < till && withinBudget()) {
      await page.waitForTimeout(2000);
      sync();
      await shot();
    }
    await shot();
  };

  if (script) {
    action = 'Скрипт: ' + script.steps.length + ' шагов';
    writeStatus();
    for (const st of script.steps) {
      if (!withinBudget()) break;
      await runStep(st);
    }
    action = 'Шаги скрипта завершены — держу финальный кадр';
    writeStatus();
    await shot();
    await page.waitForTimeout(8000);
    await shot();
  } else {
    while (withinBudget()) {
      for (const [label, xp, yp] of CLICKS) {
        if (!withinBudget()) break;
        const x = Math.round((1366 * xp) / 100);
        const y = Math.round((900 * yp) / 100);
        action = 'Клик: ' + label;
        await mark(x, y);
        await shot();
        await page.mouse.click(x, y).catch(() => {});
        const till = Date.now() + 6000;
        while (Date.now() < till && withinBudget()) {
          await page.waitForTimeout(2000);
          await shot();
        }
        await shot();
      }
      action = 'Цикл завершён — повторяю';
      await page.waitForTimeout(4000);
      await shot();
    }
  }

  action = 'Сессия завершена (запустите новый прогон для продолжения)';
  writeStatus();
  await ctx.close().catch(() => {});
  await browser.close().catch(() => {});
  console.log('DONE frames=' + frameId);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
