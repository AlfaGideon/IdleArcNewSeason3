// Снимки нашего экрана боя: приложение из репозитория, картинки игры настоящие,
// ответы API — записанные при этом же сканировании (действия не выполняются).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const out = process.env.SCAN_OUT + '/preview';
  fs.mkdirSync(out, { recursive: true });
  const www = path.join(process.env.GITHUB_WORKSPACE, 'www');
  const log = fs.readFileSync(process.env.SCAN_OUT + '/app/combat.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const of = (re) => log.filter((x) => re.test(x.url)).map((x) => x.body);
  const ticks = of(/combat\/tick\?/), status = of(/tick\/status/)[0] || {};
  const first = ticks[0] || {};
  const dash = { characterClassId: 5, characterName: 'AlfaGideon', level: 44, monsterLevel: 75, currentBiomeId: 4, currentBiome: { name: 'Frozen Peaks' },
    currentHealth: first.character_hp, maxHealth: first.max_health, autoProgressEnabled: true, currentMonsterInstance: first.current_monster };
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 430, height: 932 } });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  p.on('console', (m) => m.type() === 'error' && console.log('console', m.text()));
  let n = 0;
  await p.route('https://app.local/**', (r) => {
    const f = path.join(www, new URL(r.request().url()).pathname.replace(/^\/$/, '/index.html'));
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    const type = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html', '.svg': 'image/svg+xml' }[path.extname(f)];
    r.fulfill({ body: fs.readFileSync(f), contentType: type });
  });
  await p.route('https://idlearc.com/api/**', (r) => {
    const u = r.request().url();
    let body = {};
    if (r.request().method() === 'GET') {
      if (/combat\/tick\/status/.test(u)) body = status;
      else if (/combat\/tick/.test(u)) body = ticks[Math.min(n++, ticks.length - 1)];
      else if (/api\/pets$/.test(u)) body = of(/api\/pets$/)[0] || {};
      else if (/time-boosts/.test(u)) body = of(/time-boosts/)[0] || {};
      else if (/dashboard/.test(u)) body = dash;
    }
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  });
  await p.addInitScript(() => { localStorage.setItem('ia3:account:v1', JSON.stringify({ token: 'preview' })); localStorage.setItem('ia3:fight', '1'); });
  await p.goto('https://app.local/index.html#battle');
  await p.waitForTimeout(2500);
  for (let i = 0; i < 40; i++) { await p.screenshot({ path: `${out}/b${String(i).padStart(2, '0')}.png` }); await p.waitForTimeout(90); }
  await p.screenshot({ path: out + '/full.png', fullPage: true });
  await p.click('.bt-session button');
  await p.waitForTimeout(600);
  await p.screenshot({ path: out + '/modal.png' });
  await p.reload(); await p.evaluate(() => localStorage.setItem('ia3:fight', '0'));
  await p.addInitScript(() => localStorage.setItem('ia3:fight', '0'));
  await p.reload(); await p.waitForTimeout(3000);
  await p.screenshot({ path: out + '/off.png' });
  console.log('ticks served', n, 'scrollWidth', await p.evaluate(() => document.documentElement.scrollWidth));
  await b.close();
})();
