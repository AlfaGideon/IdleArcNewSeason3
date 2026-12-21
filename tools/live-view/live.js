/* Живая трансляция экрана игры: Chromium + MJPEG-поток.
 *
 * ВАЖНО: сеть песочницы НЕ пропускает на idlearc.com (TLS блокируется),
 * поэтому из песочницы живой поток с игры невозможен — рабочий путь:
 * видео прогона из GitHub Actions (recordVideo в scan.js, метка клика).
 * Этот файл остаётся на случай, если доступ к сайту появится.
 *
 * Зритель открывает http://<host>:8100/ и видит экран в реальном времени.
 * Данные входа — локальный .env.token (JSON ответа логина), в git не попадает.
 *
 * Запуск: node live.js   (порт: LIVE_PORT, по умолчанию 8100)
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const { execSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium').default;

const PORT = parseInt(process.env.LIVE_PORT || '8100', 10);

// Chromium требует libnspr4/libnss3 — они лежат в al2023.tar.br
// внутри пакета @sparticuz/chromium; распаковываем при старте.
function ensureSslLibs() {
  const base = '/tmp/al2023-libs';
  const candidates = [
    base,
    path.join(base, 'lib'),
    path.join(base, 'usr/lib'),
    path.join(base, 'usr/lib64'),
  ];
  const hasAll = ['libnspr4.so', 'libnss3.so', 'libnssutil3.so'].every((n) =>
    candidates.some((d) => fs.existsSync(path.join(d, n)))
  );
  if (!hasAll) {
    fs.mkdirSync(base, { recursive: true });
    const br = fs.readFileSync(
      path.join(__dirname, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br')
    );
    fs.writeFileSync('/tmp/al2023.tar', zlib.brotliDecompressSync(br));
    execSync('tar -xf /tmp/al2023.tar -C ' + base);
  }
  return candidates.filter((d) => fs.existsSync(d)).join(':');
}

function loadLogin() {
  const raw = fs.readFileSync(path.join(__dirname, '.env.token'), 'utf8').trim();
  const o = JSON.parse(raw);
  let token = raw;
  for (const k of ['token', 'auth_token', 'access_token']) {
    if (typeof o[k] === 'string' && o[k].length > 20) {
      token = o[k];
      break;
    }
  }
  return { token, user: o.user, user_id: o.user_id };
}

let status = { action: 'Запуск…', at: Date.now() };
function setAction(a) {
  status = { action: a, at: Date.now() };
  console.log('[live] ' + a);
}

const clients = new Set();
function broadcast(buf) {
  const header = Buffer.from(
    `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${buf.length}\r\n\r\n`
  );
  for (const res of clients) {
    try {
      res.write(header);
      res.write(buf);
      res.write('\r\n');
    } catch (e) {
      clients.delete(res);
    }
  }
}

const VIEWER = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<title>IdleArc — живая трансляция</title>
<style>
 body{background:#0a0a0c;color:#e8e6ee;font:15px system-ui,sans-serif;margin:0;padding:16px}
 h1{font-size:17px;color:#f0a53c;margin:0 0 6px}
 #st{background:#16161c;border:1px solid #2b2b34;border-radius:10px;padding:10px 14px;margin-bottom:10px}
 #st b{color:#8b7bff}
 img{width:100%;max-width:1366px;border:1px solid #2b2b34;border-radius:10px;background:#000;display:block}
 .m{color:#9a97a8;font-size:13px;margin-top:8px}
</style></head><body>
<h1>IdleArc — живая трансляция действий</h1>
<div id="st">Подключение…</div>
<img src="/stream" alt="живой экран игры">
<div class="m">Видно каждый клик по игре в реальном времени (кадр ~в0,7 с). Страница не перезагружается — поток идёт сам.</div>
<script>
 setInterval(async()=>{try{
   const r=await fetch('/status'); const j=await r.json();
   document.getElementById('st').innerHTML='<b>Сейчас:</b> '+j.action;
 }catch(e){document.getElementById('st').textContent='Поток оборвался — обновите страницу';}},1000);
</script>
</body></html>`;

const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(VIEWER);
  } else if (u === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(status));
  } else if (u === '/stream') {
    res.writeHead(200, {
      'Content-Type': 'multipart/x-mixed-replace; boundary=frame',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    clients.add(res);
    req.on('close', () => clients.delete(res));
  } else {
    res.writeHead(404);
    res.end();
  }
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

server.listen(PORT, '0.0.0.0', () => {
  console.log('[live] viewer on http://0.0.0.0:' + PORT + '/');
});

(async () => {
  const creds = loadLogin();
  const libPath = ensureSslLibs();
  const browser = await puppeteer.launch({
    executablePath: await chromium.executablePath(),
    args: [...chromium.args, '--lang=ru-RU'],
    headless: 'shell',
    env: { ...process.env, LD_LIBRARY_PATH: libPath },
    defaultViewport: { width: 1366, height: 900, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();

  // кадры трансляции — сразу после создания страницы
  setInterval(async () => {
    if (clients.size === 0) return;
    try {
      const buf = await page.screenshot({ type: 'jpeg', quality: 55 });
      broadcast(buf);
    } catch (e) {}
  }, 700);

  await page.evaluateOnNewDocument((d) => {
    try {
      localStorage.setItem('flutter.auth_token', JSON.stringify(d.token));
      if (d.user !== undefined)
        localStorage.setItem('flutter.user', JSON.stringify(d.user));
      if (d.user_id !== undefined)
        localStorage.setItem('flutter.user_id', JSON.stringify(d.user_id));
      localStorage.setItem('flutter.email_verified', JSON.stringify(true));
      localStorage.setItem('flutter.remember_me', JSON.stringify(true));
    } catch (e) {}
  }, creds);

  setAction('Открываю idlearc.com/app/…');
  await page
    .goto('https://idlearc.com/app/', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    })
    .catch(() => {});
  setAction('Игра загружается и входит в аккаунт…');
  await sleep(14000);

  const click = async (xp, yp, label) => {
    setAction('Клик: ' + label);
    await page
      .mouse.click(Math.round((1366 * xp) / 100), Math.round((900 * yp) / 100))
      .catch(() => {});
    await sleep(6000);
  };

  for (;;) {
    await click(11, 50, 'закрыть приветствие (клик мимо диалога)');
    await click(32, 93, 'вкладка БОЙ');
    await click(41, 93, 'вкладка ПЕРСОНАЖ');
    await click(50, 93, 'вкладка ГИЛЬДИЯ');
    await click(59, 93, 'вкладка ПИТОМЦЫ');
    await click(68, 93, 'вкладка АКТИВНОСТИ');
    await click(39, 10, 'окно ХАРАКТЕРИСТИКИ');
    await click(11, 50, 'закрыть окно');
    setAction('Цикл завершён — повторяю через10 с');
    await sleep(10000);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
