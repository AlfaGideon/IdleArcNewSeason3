#!/usr/bin/env node
/* Тесты живой синхронизации (www/live.js): стабильный ключ данных и watch-поллинг.
   Запуск: node tools/test-live.mjs */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

globalThis.window = globalThis;
globalThis.document = { hidden: false };
globalThis.IA = {
  lang: 'ru',
  getJSON: (k, def) => def,
  setJSON() {},
  lsGet: () => null,
  lsSet() {},
  profile: () => ({ cls: 1, ml: 1 }),
  setProfile() {},
  updateHero() {},
};
require('../www/live.js');
const L = globalThis.IA.live;

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

/* Ключ: нечувствителен к порядку ключей, чувствителен к значениям */
ok(L.key({ a: 1, b: { c: 2, d: [1, 2] } }) === L.key({ b: { d: [1, 2], c: 2 }, a: 1 }), 'key: порядок ключей не важен');
ok(L.key({ a: 1 }) !== L.key({ a: 2 }), 'key: значение изменилось — ключ другой');
ok(L.key([{ x: 1 }, { y: 2 }]) !== L.key([{ y: 2 }, { x: 1 }]), 'key: порядок массивов значим');
ok(L.key(null) === L.key(null) && L.key(undefined) === L.key(undefined), 'key: null/undefined стабильны');

/* watch: тикает по интервалу, не тикает в hidden, останавливается при отключении root */
const root = { isConnected: true };
let calls = 0;
const stop = L.watch(root, 15, async () => { calls++; });
await sleep(70);
const afterRun = calls;
ok(afterRun >= 2, `watch тикает (${afterRun} раз за 70мс при интервале 15мс)`);
document.hidden = true;
await sleep(50);
ok(calls === afterRun, 'watch не тикает, пока документ hidden');
document.hidden = false;
await sleep(40);
ok(calls > afterRun, 'watch возобновляет тики после visible');
root.isConnected = false;
await sleep(30); // один интервал — loop увидит отключение и остановится
const atStop = calls;
await sleep(60);
ok(calls === atStop, 'watch остановился после отключения root');
stop();

/* watch: ошибка в tick не роняет поллинг */
let errCalls = 0;
const root2 = { isConnected: true };
L.watch(root2, 15, async () => { errCalls++; throw new Error('boom'); });
await sleep(60);
ok(errCalls >= 2, `watch переживает исключения в tick (${errCalls} попыток)`);
root2.isConnected = false;
await sleep(30);

console.log(`OK: ${n} проверок живой синхронизации пройдено`);
process.exit(0);
