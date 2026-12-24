#!/usr/bin/env node
/* DOM-смоук экрана «Сейчас» (www/view-now.js) без браузера: минимальный FakeEl,
   IA-стаб и фейковый живой аккаунт поверх реальных www/data.
   Запуск: node tools/smoke-now.mjs */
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

const systems = JSON.parse(readFileSync(new URL('../www/data/systems.json', import.meta.url), 'utf8'));
const forge = JSON.parse(readFileSync(new URL('../www/data/forge.json', import.meta.url), 'utf8'));
const gear = JSON.parse(readFileSync(new URL('../www/data/gear.json', import.meta.url), 'utf8'));

const store = new Map();
let tokenOn = false;
const fakeDash = {
  characterId: 7, characterClassId: 1, characterClassName: 'Warrior', characterName: 'Tester',
  level: 40, monsterLevel: 70, gear_score: 123, goldAmount: 10,
  monsterLevelProgress: { kills: 400, kills_required: 1000 },
  craftingMaterials: {},
  characterEquippedItems: [{ name: 'Old Helm', slot: 'head', tier: 1, level: 3 }],
};

globalThis.window = globalThis;
globalThis.IA = {
  lang: 'ru',
  el: fakeEl,
  fmtNum: (v) => String(v),
  t: (k) => k,
  lsGet: (k) => store.get(k) ?? null,
  lsSet: (k, v) => store.set(k, v),
  getJSON: (k, def) => { try { const v = store.get(k); return v ? JSON.parse(v) : def; } catch { return def; } },
  setJSON: (k, v) => store.set(k, JSON.stringify(v)),
  profile: () => ({ cls: 1, ml: 70, goal: 'attack' }),
  setProfile() {},
  gearAdvice: () => ({ slots: [{ track: 'helmet', slot: 'head', item: 'Better Helm', tier: 2 }], floorTier: 2 }),
  skillPriorities: () => [{ name: 'WarriorTree', top: [{ id: 'a', name: 'Alpha' }] }],
  data: { systems, forge, gear, starmap: {
    powers: { 'steady.attack': { name: 'Steady Edge' } },
    recommended_builds: [{ id: 'b1', name_en: 'Build One', class_ids: [1], goal: 'attack', steps: [{ keystone: 'steady_edge' }, { keystone: 'one_edge' }] }],
  } },
  ui: { needAccount(root) { root.append(fakeEl('div', {}, 'NEED_ACCOUNT')); } },
  activate() {},
  keepScroll(fn) { fn(); return true; },
  live: {
    hasToken: () => tokenOn,
    key: (d) => JSON.stringify(d),
    watch: () => () => {},
    dashboard: async () => fakeDash,
    get: async (p) => {
      if (p.includes('constellations')) return { level: 42, map: { current: 1, chapters: [{ stars: 'f', beacons: [1], power: 'steady.attack' }] } };
      if (p.includes('skills')) return { availableSkillPoints: 3, characterClassSkills: { a: 0 }, classSkillTabs: [{ skills: [{ id: 'a', max_rank: 5 }] }] };
      if (p.includes('dungeon')) return globalThis.__dungeonCd
        ? { isDungeonOnCooldown: true, dungeonCooldownExpirationTime: Date.now() / 1000 + 125, dungeon_tickets: 1 }
        : { isDungeonOnCooldown: false, dungeon_tickets: 2 };
      if (p.includes('items-page')) return { data: [
        { name: 'New Helm', slot: 'head', tier: 2, level: 1 },
        { name: 'Weak Ring', slot: 'ring', tier: 1, level: 1, sale_cost: 50 },
      ], last_page: 1 };
      return null;
    },
  },
};

require('../www/now-engine.js'); // IA.nextSteps
let rendered = null;
globalThis.IA.registerView = (name, fn) => { if (name === 'now') rendered = fn; };
require('../www/view-now.js');
assert.ok(rendered, 'view-now зарегистрировал экран now');

/* Ветка без токена: live-only приглашение */
tokenOn = false;
let root = new Fake('div');
await rendered(root);
let text = textOf(root);
assert.ok(text.includes('NEED_ACCOUNT'), 'без токена — needAccount');
assert.ok(text.includes('tab.now'), 'без токена — карточка «Сейчас»');
console.log('OK: ветка без токена');

/* Ветка с токеном: шаги + история */
tokenOn = true;
root = new Fake('div');
await rendered(root);
text = textOf(root);
for (const needle of ['Tester', 'Что делать сейчас', 'Следующий ML 71', 'Свободны 3 очк.', 'Приоритетные навыки не докачаны', 'One Edge', 'Разбор хранилища', 'New Helm', 'Прогресс']) {
  assert.ok(text.includes(needle), `с токеном: есть «${needle}»`);
}
const hist = JSON.parse(store.get('ia3:history:7') || '[]');
assert.ok(hist.length >= 1 && hist[0].ml === 70, 'история: снимок ML70 записан');
console.log('OK: ветка с токеном (шаги, история)');

/* Ветка с кулдауном подземелья: карточка-напоминание с обратным отсчётом */
globalThis.__dungeonCd = true;
root = new Fake('div');
await rendered(root);
text = textOf(root);
assert.ok(text.includes('Подземелье: следующий билет'), 'кулдаун: карточка подземелья есть');
assert.ok(/0[12]:0[0-9]/.test(text), 'кулдаун: обратный отсчёт ~02:05');
assert.ok(text.includes('Приложение само в подземелья не ходит'), 'кулдаун: сноска про ручной заход');
console.log('OK: ветка с кулдауном подземелья (напоминание)');
console.log('SMOKE OK');
process.exit(0);
