/* Живой релей-кадр: игра в GitHub Actions → frame.jpg + status.json
 * пушатся каждые ~2 с в ветку live-relay (один коммит, amend+force).
 * Песочница забирает ветку и показывает кадры онлайн на странице-наблюдателе.
 *
 * Скрипт: загрузка игры (токен из секрета), цикл кликов по вкладкам
 * с красной меткой, постоянные кадры. Останавливается по LIVE_SECONDS.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { chromium } = require('playwright');

const REPO = process.env.RELAY_REPO || process.cwd();
const SECONDS = parseInt(process.env.LIVE_SECONDS || '300', 10);
const PUSH_URL = process.env.RELAY_PUSH_URL || '';
const BRANCH = 'live-relay';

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

let action = 'Запуск…';
let frameId = 0;

function initRepo() {
  fs.mkdirSync(REPO, { recursive: true });
  try {
    execSync('git init -q -b main', { cwd: REPO });
    execSync('git config user.email "relay@local" && git config user.name "live-relay"', {
      cwd: REPO,
    });
  } catch (e) {}
  fs.writeFileSync(path.join(REPO, '.keep'), '');
  try {
    execSync('git add -A && git commit -q -m init --allow-empty', { cwd: REPO });
  } catch (e) {}
}

function pushFrame(buf) {
  if (buf) fs.writeFileSync(path.join(REPO, 'frame.jpg'), buf);
  fs.writeFileSync(
    path.join(REPO, 'status.json'),
    JSON.stringify({ action, frameId, at: Date.now() })
  );
  if (!PUSH_URL) return;
  try {
    execSync('git add -A && git commit -q --amend --no-edit --allow-empty', {
      cwd: REPO,
      stdio: 'ignore',
    });
    execSync(`git push -q -f "${PUSH_URL}" HEAD:${BRANCH}`, {
      cwd: REPO,
      stdio: 'ignore',
    });
  } catch (e) {
    console.log('push failed: ' + e.message.slice(0, 120));
  }
}

(async () => {
  initRepo();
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
  pushFrame(null);
  await page
    .goto('https://idlearc.com/app/', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    })
    .catch(() => {});
  action = 'Игра загружается и входит в аккаунт…';
  const loadTill = Date.now() + 15000;
  while (Date.now() < loadTill) {
    await page.waitForTimeout(2000);
    frameId++;
    try {
      pushFrame(await page.screenshot({ type: 'jpeg', quality: 60 }));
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
    frameId++;
    try {
      pushFrame(await page.screenshot({ type: 'jpeg', quality: 60 }));
    } catch (e) {}
  };

  const started = Date.now();
  while (Date.now() - started < SECONDS * 1000) {
    for (const [label, xp, yp] of CLICKS) {
      if (Date.now() - started >= SECONDS * 1000) break;
      const x = Math.round((1366 * xp) / 100);
      const y = Math.round((900 * yp) / 100);
      action = 'Клик: ' + label;
      await mark(x, y);
      await shot();
      await page.mouse.click(x, y).catch(() => {});
      const till = Date.now() + 6000;
      while (Date.now() < till && Date.now() - started < SECONDS * 1000) {
        await page.waitForTimeout(2000);
        await shot();
      }
      await shot();
    }
    action = 'Цикл завершён — повторяю';
    await page.waitForTimeout(4000);
    await shot();
  }

  action = 'Сессия завершена (запустите новый прогон для продолжения)';
  pushFrame(null);
  await ctx.close().catch(() => {});
  await browser.close().catch(() => {});
  console.log('DONE frames=' + frameId);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
