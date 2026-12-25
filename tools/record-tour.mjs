/* Запись экрана нейросетью-агентом (сервис «Трансляции»).
   Агент (этот скрипт в чате) сам открывает приложение, кликает по разделам
   реальным браузером, ставит видимые курсор и метки кликов и записывает
   экран в www/recordings/tour-main.webm + манифест шагов manifest.json.
   Окно «Трансляции» в приложении воспроизводит эту запись и подсвечивает
   подписи шагов по манифесту.

   Запуск (браузер: playwright-core + @sparticuz/chromium из npm):
     node tools/record-tour.mjs
   Зависимости ищутся в ./node_modules, иначе в /tmp/rec/node_modules. */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, copyFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WWW = join(ROOT, 'www');
const OUT_DIR = '/tmp/rec-video';
const SHOT_DIR = '/tmp/rec-shots';

const recRequire = createRequire('/tmp/rec/package.json');
function req(name, fallback) {
  try { return require(name); } catch { /* ниже */ }
  try { return recRequire(name); } catch { return require(fallback); }
}
const { chromium: pw } = req('playwright-core', '/tmp/rec/node_modules/playwright-core');
const spMod = req('@sparticuz/chromium', '/tmp/rec/node_modules/@sparticuz/chromium');
const spart = spMod.default || spMod;

/* --- статика www локально --- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
  '.webm': 'video/webm', '.ico': 'image/x-icon',
};
function serveWWW() {
  return new Promise((res) => {
    const srv = createServer((rq, rs) => {
      try {
        let p = decodeURIComponent(new URL(rq.url, 'http://x').pathname);
        if (p === '/') p = '/index.html';
        const file = join(WWW, p.replace(/^\/+/, ''));
        if (!file.startsWith(WWW) || !existsSync(file)) { rs.writeHead(404).end('nf'); return; }
        rs.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
        rs.end(readFileSync(file));
      } catch (e) { rs.writeHead(500).end(String(e)); }
    });
    srv.listen(0, '127.0.0.1', () => res({ srv, port: srv.address().port }));
  });
}

/* --- библиотеки NSS для chromium из пакета sparticuz (al2023) --- */
function ensureLibs() {
  if (existsSync('/tmp/al2023/lib/libnss3.so')) return '/tmp/al2023/lib';
  let pkgJson = '/tmp/rec/node_modules/@sparticuz/chromium/package.json';
  try { pkgJson = recRequire.resolve('@sparticuz/chromium/package.json'); } catch { /* fallback выше */ }
  const tarPath = join(dirname(pkgJson), 'bin', 'al2023.tar.br');
  const data = readFileSync(tarPath);
  writeFileSync('/tmp/al2023.tar', zlib.brotliDecompressSync(data));
  mkdirSync('/tmp/al2023', { recursive: true });
  execSync('tar -xf /tmp/al2023.tar -C /tmp/al2023');
  return '/tmp/al2023/lib';
}

/* --- шаги обхода: селектор, подпись, экран, пауза после клика (мс) --- */
const STEPS = [
  { sel: null, view: 'advice', ru: 'Открываю приложение · «Советы»', en: 'Opening the app · Advice', wait: 1600 },
  { scroll: 520, view: 'advice', ru: 'Советы: стратегия сборки', en: 'Advice: build strategy', wait: 2000 },
  { sel: '[data-view="now"]', view: 'now', ru: 'Раздел «Сейчас»', en: 'Now section', wait: 1500 },
  { sel: '[data-view="battle"]', view: 'battle', ru: 'Боевой раздел', en: 'Battle section', wait: 1900 },
  { sel: '[data-section="hero"]', view: 'equip', ru: 'Персонаж', en: 'Character', wait: 1500 },
  { sel: '[data-view="skills"]', view: 'skills', ru: 'Навыки и планировщики', en: 'Skills and planners', wait: 1700 },
  { sel: '[data-view="forge"]', view: 'forge', ru: 'Кузница: корзина прокачки', en: 'Forge: upgrade basket', wait: 1800 },
  { selText: 'Произвольный предмет', view: 'forge', ru: 'Добавляю предмет в корзину', en: 'Adding an item to the basket', wait: 1600, scroll: 420 },
  { sel: '[data-view="starmap"]', view: 'starmap', ru: 'Карта звёзд', en: 'Star map', wait: 1700 },
  { sel: '#subtabs2 [data-view="skills"]', view: 'skills', ru: 'Планировщик навыков', en: 'Skill planner', wait: 2200, scroll: 380 },
  { sel: '#subtabs2 [data-view="gear"]', view: 'gear', ru: 'Подбор снаряжения', en: 'Gear picker', wait: 2000 },
  { sel: '[data-view="starmap"]', view: 'starmap', ru: 'Снова к карте звёзд', en: 'Back to the star map', wait: 1500 },
  { selText: 'звёздную карту', view: 'starmap', ru: 'Открываю планировщик звёздной карты', en: 'Opening the star map planner', wait: 2600, scroll: 200 },
  { sel: '[data-section="pets"]', view: 'pets', ru: 'Питомцы', en: 'Pets', wait: 1500 },
  { sel: '.avatar', view: 'broadcast', ru: 'Раздел «Трансляция»', en: 'Broadcast section', wait: 2600 },
];

/* Playwright пишет видео своим ffmpeg из кэша ~/.cache/ms-playwright/ffmpeg-1013.
   CDN Playwright может быть закрыт — тогда берём ffmpeg из npm ffmpeg-static
   или из PyPI imageio-ffmpeg и кладём на ожидаемое место. */
function ensureFFmpeg() {
  const home = process.env.HOME || '/home/user';
  const expected = join(home, '.cache', 'ms-playwright', 'ffmpeg-1013', 'ffmpeg-linux');
  if (existsSync(expected)) return;
  const candidates = [];
  if (process.env.FFMPEG_PATH) candidates.push(process.env.FFMPEG_PATH);
  try { const p = recRequire('ffmpeg-static'); if (typeof p === 'string') candidates.push(p); } catch { /* нет пакета */ }
  try {
    const dir = '/tmp/pylibs/imageio_ffmpeg/binaries';
    for (const f of readdirSync(dir)) if (f.startsWith('ffmpeg')) candidates.push(join(dir, f));
  } catch { /* нет PyPI-пакета */ }
  const src = candidates.find((c) => c && existsSync(c));
  if (!src) throw new Error('ffmpeg не найден: поставьте imageio-ffmpeg (pip) или ffmpeg-static (npm) либо укажите FFMPEG_PATH');
  mkdirSync(dirname(expected), { recursive: true });
  copyFileSync(src, expected);
  execSync(`chmod +x ${expected}`);
  console.log('ffmpeg для видео положен из', src);
}

async function main() {
  ensureFFmpeg();
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(SHOT_DIR, { recursive: true });
  const libPath = ensureLibs();
  const exe = await spart.executablePath();
  const { srv, port } = await serveWWW();
  const url = `http://127.0.0.1:${port}/`;
  console.log('Сервер:', url, '| браузер:', exe);
  const browser = await pw.launch({
    executablePath: exe,
    args: spart.args,
    env: { ...process.env, LD_LIBRARY_PATH: libPath },
  });
  const ctx = await browser.newContext({
    viewport: { width: 400, height: 840 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
    recordVideo: { dir: OUT_DIR, size: { width: 400, height: 840 } },
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text().slice(0, 160)); });
  /* Внешние картинки с игрового CDN в песочнице недоступны: подменяем их
     прозрачным пикселем, чтобы в записи не было «битых» иконок. */
  await page.route('**/*', (route) => {
    const rq = route.request();
    if (rq.resourceType() === 'image' && !rq.url().startsWith(url)) {
      route.fulfill({
        status: 200, contentType: 'image/png',
        body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAABAAAAAQBPJcTWAAAADElEQVR4nGMUF1IEAACSAEyoUz0HAAAAAElFTkSuQmCC', 'base64'),
      }).catch(() => {});
    } else {
      route.continue().catch(() => {});
    }
  });
  const t0 = Date.now();
  const manifestSteps = [];
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#tabs button[data-section]', { timeout: 20000 }).catch(() => console.log('WARN: нижняя навигация не появилась вовремя'));
    /* видимый курсор агента + пульс клика — чтобы в записи было видно, куда кликает нейросеть */
    await page.evaluate(() => {
      const cur = document.createElement('div');
      cur.id = 'agent-cursor';
      cur.style.cssText = 'position:fixed;left:200px;top:400px;width:18px;height:18px;margin:-9px;border-radius:50%;background:#fff;border:3px solid #ff5b7f;box-shadow:0 2px 10px rgba(0,0,0,.6);z-index:99999;pointer-events:none;transition:left .35s ease,top .35s ease;';
      document.body.appendChild(cur);
      window.__agentPulse = (x, y) => {
        const p = document.createElement('div');
        p.style.cssText = 'position:fixed;width:52px;height:52px;margin:-26px;border-radius:50%;border:3px solid #ff5b7f;box-shadow:0 0 18px rgba(255,91,127,.9);z-index:99998;pointer-events:none;left:' + x + 'px;top:' + y + 'px;';
        document.body.appendChild(p);
        if (p.animate) p.animate([{ transform: 'scale(.45)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 750, easing: 'ease-out' });
        setTimeout(() => p.remove(), 800);
      };
      window.__agentMove = (x, y) => { cur.style.left = x + 'px'; cur.style.top = y + 'px'; };
    }).catch(() => {});
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < STEPS.length; i++) {
      const s = STEPS[i];
      const t = Math.round((Date.now() - t0) / 100) / 10;
      let ok = true;
      let loc = null;
      if (s.selText) loc = page.locator('button', { hasText: s.selText }).first();
      else if (s.sel) loc = page.locator(s.sel).first();
      if (loc) {
        try {
          await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
          const box = await loc.boundingBox({ timeout: 3500 });
          if (!box) throw new Error('нет бокса');
          const x = box.x + box.width / 2;
          const y = box.y + box.height / 2;
          await page.evaluate(([mx, my]) => { window.__agentMove && window.__agentMove(mx, my); }, [x, y]).catch(() => {});
          await page.mouse.move(x, y, { steps: 10 }).catch(() => {});
          await sleep(420);
          await page.evaluate(([mx, my]) => { window.__agentPulse && window.__agentPulse(mx, my); }, [x, y]).catch(() => {});
          await sleep(260);
          await loc.click({ timeout: 5000 });
        } catch (e) {
          ok = false;
          console.log(`WARN шаг ${i + 1} (${s.view}): ${String(e.message).slice(0, 140)}`);
        }
      }
      if (s.scroll) {
        await page.mouse.wheel(0, s.scroll).catch(() => {});
        await sleep(500);
      }
      manifestSteps.push({ t, view: s.view, ru: s.ru, en: s.en });
      await sleep(s.wait);
      await page.screenshot({ path: join(SHOT_DIR, `${String(i + 1).padStart(2, '0')}-${s.view}.png`) }).catch(() => {});
      console.log(`шаг ${i + 1}/${STEPS.length} ${s.view} t=${t}s ${ok ? 'OK' : 'FAIL'}`);
    }
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    srv.close();
  }
  const videos = readdirSync(OUT_DIR).filter((f) => f.endsWith('.webm'));
  if (!videos.length) { console.error('FAIL: видео не создалось'); process.exit(1); }
  const src = join(OUT_DIR, videos[0]);
  const recDir = join(WWW, 'recordings');
  mkdirSync(recDir, { recursive: true });
  const dest = join(recDir, 'tour-main.webm');
  copyFileSync(src, dest);
  /* Постер окна трансляции — кадр со 2-й секунды записи */
  try {
    const ff = process.env.FFMPEG_PATH || join(process.env.HOME || '/home/user', '.cache', 'ms-playwright', 'ffmpeg-1013', 'ffmpeg-linux');
    if (existsSync(ff)) {
      execSync(`"${ff}" -y -ss 2 -i "${dest}" -frames:v 1 -q:v 4 "${join(recDir, 'poster.jpg')}"`, { stdio: 'ignore' });
      console.log('Постер: recordings/poster.jpg');
    }
  } catch (e) { console.log('WARN постер не сделан:', String(e.message).slice(0, 120)); }
  const dur = Math.round((Date.now() - t0) / 100) / 10;
  const manifest = {
    file: 'tour-main.webm',
    recordedAt: new Date().toISOString(),
    durationSec: dur,
    steps: manifestSteps,
  };
  writeFileSync(join(recDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`ГОТОВО: ${dest} (${(readFileSync(dest).length / 1024).toFixed(0)} КБ), шагов ${manifestSteps.length}, ~${dur} с`);
}

main().catch((e) => { console.error('FAIL', e); process.exit(1); });
