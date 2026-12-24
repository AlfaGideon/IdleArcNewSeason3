#!/usr/bin/env node
/* DOM-смоук экрана Кузницы с корзиной (www/view-forge.js + forge-engine.js)
   без браузера: минимальный FakeEl, IA-стаб и фейковый dashboard.
   Запуск: node tools/smoke-forge.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);

class Fake {
  constructor(tag) { this.tag = tag; this.nodeType = 1; this.children = []; this.dataset = {}; this.style = {}; this.attrs = {}; this._text = ''; }
  append(...kids) { for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; this.children.push(typeof k === 'object' ? k : String(k)); } }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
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
    else if (k.startsWith('on')) { /* обработчики в смоуке не кликаем */ }
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  n.append(...children);
  return n;
}
const textOf = (node) => typeof node === 'string' ? node
  : (node._text || '') + (node.children || []).map(textOf).join(' ');

const forge = JSON.parse(readFileSync(new URL('../www/data/forge.json', import.meta.url), 'utf8'));
const store = new Map();
// Предзаполненная корзина: T1 lvl1→4 = 8400 золота, grubs-eye ×2.
store.set('ia3:forge-basket:v1', JSON.stringify([
  { name: 'Test Sword', tier: 1, lvl: 1, awaken: 0, toTier: 1, toLvl: 4, toAwaken: 0 },
]));
let tokenOn = true;
const fakeDash = {
  goldAmount: 5000,
  craftingMaterials: { 'grubs-eye': 1 },
  characterEquippedItems: [{ name: 'Helm', slot: 'head', tier: 2, tier_level: 3, awaken_level: 1 }],
};

globalThis.window = globalThis;
globalThis.IA = {
  lang: 'ru',
  el: fakeEl,
  clear: (n) => { n.children = []; return n; },
  fmtNum: (v) => String(v),
  t: (k) => k,
  titleCase: (s) => String(s || '').replace(/_/g, ' '),
  lsGet: (k) => store.get(k) ?? null,
  lsSet: (k, v) => store.set(k, v),
  getJSON: (k, def) => { try { const v = store.get(k); return v ? JSON.parse(v) : def; } catch { return def; } },
  setJSON: (k, v) => store.set(k, JSON.stringify(v)),
  data: { forge, systems: {} },
  live: {
    hasToken: () => tokenOn,
    get: async () => fakeDash,
  },
};

require('../www/forge-engine.js'); // IA.forgePlan
let rendered = null;
globalThis.IA.registerView = (name, fn) => { if (name === 'forge') rendered = fn; };
require('../www/view-forge.js');
assert.ok(rendered, 'view-forge зарегистрировал экран forge');

/* Без токена: корзина и итоги видны, баланс — приглашение подключить аккаунт */
tokenOn = false;
let root = new Fake('div');
await rendered(root);
let text = textOf(root);
assert.ok(text.includes('Корзина прокачки'), 'карточка корзины отрисована');
assert.ok(text.includes('Test Sword'), 'позиция корзины отрисована');
assert.ok(text.includes('8400'), 'итоговое золото 8400');
assert.ok(text.includes('подключите аккаунт'), 'без токена — подсказка про баланс');
console.log('OK: ветка без токена (корзина, итоги)');

/* С токеном: dashboard подмешивается по mount — баланс «есть/надо» и надетое */
tokenOn = true;
root = new Fake('div');
await rendered(root);
await new Promise((r) => setTimeout(r, 20)); // loadDash().then(drawBasket)
text = textOf(root);
assert.ok(text.includes('Helm'), 'надетый предмет предложен в корзину');
assert.ok(text.includes('3400'), 'не хватает золота 8400−5000=3400');
assert.ok(text.includes('−1'), 'grubs-eye: надо 2, есть 1, не хватает 1');
console.log('OK: ветка с токеном (баланс, надетое)');

console.log('SMOKE FORGE OK');
process.exit(0);
