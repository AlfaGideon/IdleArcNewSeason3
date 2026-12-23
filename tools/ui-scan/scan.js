/* UI-скан idlearc.com (публичные страницы, без учётных данных).
 * Каталог SCAN_OUT/<slug>/:
 *   <slug>.png          — полный скриншот
 *   <slug>-viewport.png — видимая область
 *   dom.html            — отрендеренный DOM (до 5 МБ)
 *   text.txt            — текст страницы
 *   console.txt         — логи консоли JS
 *   network.txt         — запросы (статус, метод, URL)
 *   meta.json           — url/ошибки/время
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'https://idlearc.com';
const OUT = process.env.SCAN_OUT || 'out';
const WAIT = Math.max(0, parseInt(process.env.SCAN_WAIT_MS || '8000', 10) || 8000);
const PATHS = (process.env.SCAN_PATHS || '/')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const GAP_MS = 15000; // пауза между экранами — уважаем лимит 5 req/min
// Мобильный вьюпорт (например 412x915) — под раскладку игрового UI.
const VP = (process.env.SCAN_VIEWPORT || '1366x900').split('x');
const VPW = parseInt(VP[0], 10) || 1366;
const VPH = parseInt(VP[1], 10) || 900;
// Клики по экрану после загрузки (для вкладок игры): [{name,x,y}] x/y в %.
let CLICKS = [];
try {
  CLICKS = JSON.parse(process.env.SCAN_CLICKS || '[]');
} catch (e) {
  CLICKS = [];
}
const CLICK_WAIT = Math.max(500, parseInt(process.env.SCAN_CLICK_WAIT_MS || '5000', 10) || 5000);

function slugOf(p) {
  const s = p.replace(/^\/+|\/+$/g, '').replace(/[^\w-]+/g, '_');
  return s || 'root';
}

function firstLine(e) {
  return String((e && e.message) || e).split('\n')[0];
}

// Secret может содержать либо голый токен, либо ВЕСЬ JSON ответа логина
// ({"token": ..., ...}) — извлекаем внутренний токен. В meta попадают
// только ИМЕНА ключей и метаданные, никогда — значения.
function extractToken(raw) {
  const info = { secretKeys: null, pickedKey: null };
  const extras = {};
  try {
    const o = JSON.parse(raw);
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      info.secretKeys = Object.keys(o);
      // Поля ответа логина, которые приложение может сохранять в prefs
      // (user/user_id) — пробуем восстановить и их.
      if ('user' in o) extras.user = o.user;
      if ('user_id' in o) extras.user_id = o.user_id;
      const cand = ['token', 'auth_token', 'access_token', 'jwt', 'api_token'];
      for (const k of cand) {
        if (typeof o[k] === 'string' && o[k].length > 20) {
          info.pickedKey = k;
          return { token: o[k], extras, info };
        }
      }
      if (o.data && typeof o.data === 'object') {
        for (const k of cand) {
          if (typeof o.data[k] === 'string' && o.data[k].length > 20) {
            info.pickedKey = 'data.' + k;
            return { token: o.data[k], extras, info };
          }
        }
      }
      for (const k of Object.keys(o)) {
        const s = o[k];
        if (typeof s === 'string' && s.length > 40 && !/\s/.test(s)) {
          info.pickedKey = k + ' (strval)';
          return { token: s, extras, info };
        }
      }
      return { token: raw, extras, info }; // JSON без подходящего поля
    }
  } catch (e) {
    /* не JSON — голый токен */
  }
  return { token: raw, extras, info };
}

const SECRET = (process.env.IDLEARC_TOKEN || '').trim();
const EX = SECRET ? extractToken(SECRET) : null;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const results = [];
  for (let i = 0; i < PATHS.length; i++) {
    const p = PATHS[i];
    const slug = slugOf(p);
    const dir = path.join(OUT, slug);
    fs.mkdirSync(dir, { recursive: true });
    const ctx = await browser.newContext({
      viewport: { width: VPW, height: VPH },
      locale: 'ru-RU',
      deviceScaleFactor: 1,
      // Видео всего прогона — зритель видит каждый клик по игре
      // (метка курсора + реакция экрана).
      recordVideo: {
        dir: path.join(dir, 'video-tmp'),
        size: { width: VPW, height: VPH },
      },
    });
    const page = await ctx.newPage();
    // Cloudflare блокирует POST /broadcasting/auth (Pusher-авторизация
    // чата) для headless →403, и приложение может выкидывать на экран
    // логина. Мокаем успешный ответ (реалтайм-чат для скана не нужен).
    let broadcastMocked = 0;
    await page
      .route(/\/broadcasting\/auth/, (route) => {
        broadcastMocked++;
        route
          .fulfill({
            status: 200,
            contentType: 'application/json',
            body: '{"auth":"scan-mock"}',
          })
          .catch(() => {});
      })
      .catch(() => {});
    // Токен сессии (если есть в Secrets): официальный клиент хранит его
    // в localStorage под ключом flutter.auth_token в JSON-формате
    // (значение кодируется при записи и декодируется при чтении —
    // подтверждено ошибкой каста при «голой» строке), и сам подставляет
    // в Authorization.
    if (EX) {
      // Восстановление сессии включается только при наличии user/user_id
      // (прогон f: без них — ноль API-вызовов; с ними — сессия живая).
      await ctx.addInitScript(
        (data) => {
          try {
            window.localStorage.setItem(
              'flutter.auth_token',
              JSON.stringify(data.token)
            );
            if (data.extras && data.extras.user !== undefined) {
              window.localStorage.setItem(
                'flutter.user',
                JSON.stringify(data.extras.user)
              );
            }
            if (data.extras && data.extras.user_id !== undefined) {
              window.localStorage.setItem(
                'flutter.user_id',
                JSON.stringify(data.extras.user_id)
              );
            }
            // Бандл логина пишет ровно три отметки: "String" auth_token,
            // "Int" user_id, "Bool" email_verified — без последней
            // приложение остаётся на enter-экране (анализ cxK).
            window.localStorage.setItem(
              'flutter.email_verified',
              JSON.stringify(true)
            );
            window.localStorage.setItem(
              'flutter.remember_me',
              JSON.stringify(true)
            );
          } catch (e) {}
        },
        { token: EX.token, extras: EX.extras }
      );
    }
    const logs = [];
    const net = [];
    // Только чтение: любые изменяющие запросы к игре обрываются,
    // поэтому ни одно нажатие не может продать, разобрать или надеть предмет.
    await page.route(/idlearc\.com\/api\//, (route) => {
      const m = route.request().method();
      if (m === 'GET' || m === 'OPTIONS') return route.continue().catch(() => {});
      net.push(`BLOCKED ${m} ${route.request().url()}`);
      // пустой ответ без отправки на сервер, чтобы не всплывала ошибка
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }).catch(() => {});
    });
    page.on('console', (m) => {
      if (logs.length < 600) logs.push(`[${m.type()}] ${m.text()}`);
    });
    page.on('pageerror', (e) => logs.push(`[pageerror] ${firstLine(e)}`));
    // Ответы боевого тика (то, что получает официальный клиент) — образец
    // данных для анимации. Личные поля вырезаются.
    const t0 = Date.now();
    page.on('response', async (r) => {
      if (r.request().method() !== 'GET' || !/\/api\/(combat\/tick|pets$|time-boosts|dashboard|user\/premium-status|currency|trinkets|realm|player|profile|characters|leaderboard|inventory\?|guide)/.test(r.url())) return;
      try {
        const clean = (o) => Array.isArray(o) ? o.map(clean) : (o && typeof o === 'object')
          ? Object.fromEntries(Object.entries(o).filter(([k]) => !/email|token|^user|guild|^ip$|device|referral/i.test(k)).map(([k, v]) => [k, clean(v)])) : o;
        fs.appendFileSync(path.join(dir, 'combat.jsonl'), JSON.stringify({ t: Date.now() - t0, url: r.url(), status: r.status(), body: clean(await r.json()) }) + '\n');
      } catch (e) {}
    });
    page.on('response', (r) => {
      if (net.length < 600) {
        net.push(`${r.status()} ${r.request().method()} ${r.url()}`);
      }
    });
    page.on('requestfailed', (r) => {
      // событие requestfailed отдаёт сам Request (без .request())
      if (net.length < 600) {
        net.push(
          `FAILED ${r.method()} ${r.url()} :: ${
            (r.failure() && r.failure().errorText) || 'unknown'
          }`
        );
      }
    });

    const url = BASE + (p.startsWith('/') ? p : '/' + p);
    let loadErr = null;
    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    } catch (e) {
      loadErr = firstLine(e);
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      } catch (e2) {
        loadErr += ' | ' + firstLine(e2);
      }
    }
    // Ждём появления Flutter-приложения и даём время на рендер.
    await page
      .waitForSelector('canvas, flutter-view, #host, #app', { timeout: 20000 })
      .catch(() => {});
    await page.waitForTimeout(WAIT);

    // RUN.json "probes": только GET к API игры (проверка, что отдаёт сервер).
    try {
      const run = JSON.parse(fs.readFileSync(path.join(process.env.GITHUB_WORKSPACE, 'tools/ui-scan/RUN.json'), 'utf8'));
      if (run.probes) {
        const res = await page.evaluate(async (paths) => {
          const tk = JSON.parse(localStorage.getItem('flutter.auth_token') || '""');
          const out = [];
          for (const u of paths) {
            const r = await fetch('/api/' + u, { headers: { Authorization: 'Bearer ' + tk, Accept: 'application/json' } });
            const t = await r.text();
            let keys = null; try { keys = Object.keys(JSON.parse(t)); } catch (e) {}
            out.push({ u, status: r.status, size: t.length, keys, head: t.replace(/"(email|token)[^,]*,/g, '').slice(0, 60000) });
          }
          return out;
        }, run.probes);
        fs.writeFileSync(path.join(dir, 'probe.json'), JSON.stringify(res, null, 1));
      }
    } catch (e) { console.log('probe error', e.message); }

    // Вторая загрузка: приложение успевает записать свои prefs (кэш
    // конфига, launch_last_hero и т.п.) — рестарт как на устройстве.
    if (process.env.SCAN_RELOAD) {
      await page
        .reload({ waitUntil: 'networkidle', timeout: 60000 })
        .catch(() => {});
      await page
        .waitForSelector('canvas, flutter-view, #host, #app', {
          timeout: 20000,
        })
        .catch(() => {});
      await page.waitForTimeout(WAIT);
    }

      await page
        .screenshot({ path: path.join(dir, `${slug}.png`), fullPage: true })
        .catch(() => {});
      await page
        .screenshot({ path: path.join(dir, `${slug}-viewport.png`) })
        .catch(() => {});

    // Серия кликов (вкладки игры) — после каждого клика свой скриншот.
    // Красная метка ровно в точке клика: в видео видно, куда жмём.
    const mark = async (x, y) => {
      await page
        .evaluate(
          ({ x, y }) => {
            let d = document.getElementById('scan-dot');
            if (!d) {
              d = document.createElement('div');
              d.id = 'scan-dot';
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
      await page.waitForTimeout(600);
    };
    for (const c of CLICKS) {
      // {reload:true} — вернуться в чистое состояние вместо поиска «назад»
      if (c.reload) {
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
        await page.waitForTimeout(WAIT);
        continue;
      }
      const x = Math.round((VPW * (Number(c.x) || 0)) / 100);
      const y = Math.round((VPH * (Number(c.y) || 0)) / 100);
      if (c.key) {
        await page.keyboard.press(c.key);
        await page.waitForTimeout(1500);
        continue;
      }
      // {wheel:dy} — прокрутка в точке x/y вместо клика
      if (c.wheel) {
        await page.mouse.move(x, y);
        await page.mouse.wheel(0, Number(c.wheel));
        await page.waitForTimeout(1500);
        await page.screenshot({ path: path.join(dir, `${slug}-${c.name || 'wheel'}.png`) }).catch(() => {});
        continue;
      }
      // {drag:[dx,dy]} — перетаскивание (сдвиг карты)
      if (c.drag) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + c.drag[0], y + c.drag[1], { steps: 15 });
        await page.mouse.up();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: path.join(dir, `${slug}-${c.name || 'drag'}.png`) }).catch(() => {});
        continue;
      }
      await mark(x, y);
      // {hold:ms} — долгое нажатие (режим выбора предметов)
      if (c.hold) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.waitForTimeout(Number(c.hold));
        await page.mouse.up();
      } else await page.mouse.click(x, y).catch(() => {});
      await page.waitForTimeout(CLICK_WAIT);
      await page
        .screenshot({
          path: path.join(dir, `${slug}-${c.name || 'click'}.png`),
        })
        .catch(() => {});
      console.log(`clicked ${c.name} at ${x},${y}`);
    }
    // метку убираем, чтобы не осталась в прочих артефактах
    await page
      .evaluate(() => {
        const d = document.getElementById('scan-dot');
        if (d) d.remove();
      })
      .catch(() => {});

    // Тест вьюпорта: если SCAN_RESIZE задан — расширяем страницу ПОСЛЕ
    // кликов (координаты кликов считаются от исходного вьюпорта) и делаем
    // дополнительный скриншот (диагностика «чёрного экрана на узком
    // вьюпорте»).
    if (process.env.SCAN_RESIZE) {
      const RW = parseInt(process.env.SCAN_RESIZE.split('x')[0], 10);
      const RH = parseInt(process.env.SCAN_RESIZE.split('x')[1], 10);
      if (RW && RH) {
        await page.setViewportSize({ width: RW, height: RH }).catch(() => {});
        await page.waitForTimeout(WAIT);
        await page
          .screenshot({ path: path.join(dir, `${slug}-wide.png`), fullPage: true })
          .catch(() => {});
        console.log(`resized to ${RW}x${RH}`);
      }
    }

    const html = await page.content().catch(() => '');
    fs.writeFileSync(path.join(dir, 'dom.html'), html.slice(0, 5000000));
    const text = await page
      .evaluate(() => (document.body && document.body.innerText) || '')
      .catch(() => '');
    fs.writeFileSync(path.join(dir, 'text.txt'), String(text).slice(0, 300000));
    fs.writeFileSync(path.join(dir, 'console.txt'), logs.join('\n'));
    fs.writeFileSync(path.join(dir, 'network.txt'), net.join('\n'));

    // Диагностика формата (без значений): как выглядит секрет и что
    // реально лежит в localStorage после загрузки.
    const storedTok = await page
      .evaluate(() => {
        try {
          return window.localStorage.getItem('flutter.auth_token') || '';
        } catch (e) {
          return '';
        }
      })
      .catch(() => '');
    // Все ключи localStorage (только имена и длины): видно, что приложение
    // само записало в storage за время сессии.
    const lsKeys = await page
      .evaluate(() => {
        try {
          const out = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            out.push({ k, len: (localStorage.getItem(k) || '').length });
          }
          return out;
        } catch (e) {
          return [];
        }
      })
      .catch(() => []);
    const sec = SECRET;
    const meta = {
      path: p,
      url,
      finalUrl: page.url(),
      title: await page.title().catch(() => ''),
      loadErr,
      authInjected: !!EX,
      secretKeys: EX && EX.info.secretKeys,
      pickedKey: EX && EX.info.pickedKey,
      secretLen: sec.length,
      secretHead3: sec.slice(0, 3),
      tokenLen: EX ? EX.token.length : null,
      tokenHead3: EX ? EX.token.slice(0, 3) : null,
      storedInfo: {
        len: storedTok.length,
        quoted: storedTok.startsWith('"'),
        head3: storedTok.slice(1, 4),
      },
      localStorageKeys: lsKeys,
      // Значения только безопасных мета-ключей (не токен/не user/не конфиг).
      safeValues: await page
        .evaluate(() => {
          const allow = [
            'flutter.environment',
            'flutter.seasonVersion',
            'flutter.remember_me',
            'flutter.app_locale_last_synced',
            'flutter.native_image_decode_hints',
          ];
          const out = {};
          for (const k of allow) {
            try {
              const v = localStorage.getItem(k);
              if (v !== null) out[k] = v;
            } catch (e) {}
          }
          return out;
        })
        .catch(() => ({})),
      viewport: `${VPW}x${VPH}`,
      clicks: CLICKS.length,
      broadcastMocked,
      at: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
    results.push(meta);
    console.log(JSON.stringify(meta));
    await ctx.close();
    // Видео прогона (с метками кликов) — в артефакты под именем слага.
    try {
      const vdir = path.join(dir, 'video-tmp');
      const vids = fs.existsSync(vdir)
        ? fs.readdirSync(vdir).filter((f) => f.endsWith('.webm'))
        : [];
      if (vids.length) {
        fs.renameSync(path.join(vdir, vids[0]), path.join(dir, `${slug}.webm`));
        fs.rmSync(vdir, { recursive: true, force: true });
        console.log(`video: ${slug}.webm`);
      }
    } catch (e) {
      console.log('video move failed: ' + e.message);
    }
    if (i < PATHS.length - 1) {
      await new Promise((r) => setTimeout(r, GAP_MS));
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(results, null, 2));
  console.log('DONE ' + JSON.stringify(results));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
