// Разведка боевых картинок: размеры и вид.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'https://idlearc.com/app/assets/assets/images/';
const names = ['attack-druid-base', 'attack-druid-divine', 'attack-archer-base', 'attack-mage-base', 'attack-toy-claws-tips', 'attack-toy-puff', 'attack-toy-sword',
  'combat-arena-plinth', 'combat-monster-plate-plain', 'combat-monster-plate-elite', 'combat-orb-ring', 'pet-strike-air', 'pet-strike-earth', 'pet-strike-fire', 'pet-strike-nature'].map((n) => 'combat/' + n);
(async () => {
  const out = process.env.SCAN_OUT + '/preview';
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  await p.goto('https://idlearc.com/app/assets/AssetManifest.bin.json').catch(() => {});
  await p.setContent('<body style="background:#335;color:#fff;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:8px">' +
    names.map((n) => `<figure style="margin:0;width:280px"><img src="${BASE}${n}.webp" style="max-width:280px;max-height:220px;outline:1px solid #fff5"><figcaption>${n} <b></b></figcaption></figure>`).join('') + '</body>');
  await p.waitForTimeout(8000);
  const sizes = await p.$$eval('figure', (f) => f.map((x) => { const i = x.querySelector('img'); x.querySelector('b').textContent = i.naturalWidth + 'x' + i.naturalHeight; return x.querySelector('figcaption').textContent; }));
  console.log(sizes.join('\n'));
  await p.screenshot({ path: out + '/art.png', fullPage: true });
  for (const n of ['attack-druid-base', 'attack-druid-divine', 'attack-archer-base', 'attack-mage-base', 'pet-strike-fire']) {
    await p.setContent(`<body style="margin:0;background:#223"><img style="display:block" src="${BASE}combat/${n}.webp">`);
    await p.waitForTimeout(2500);
    const s = await p.$eval('img', (i) => [i.naturalWidth, i.naturalHeight]);
    await p.setViewportSize({ width: s[0], height: s[1] });
    await p.screenshot({ path: out + '/' + n + '.png' });
  }
  await b.close();
})();
