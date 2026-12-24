#!/usr/bin/env node
/* Тесты живой синхронизации (www/live.js): стабильный ключ данных, ритм боевого
   тика и применение наград — по схеме официального клиента (замеры ui-scan).
   Запуск: node tools/test-live.mjs */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);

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

/* Ритм тика — ровно серверный timing, как в собственном клиенте игры */
ok(L.nextTickWait({ ms_until_next_attack: 973, attack_interval_ms: 1000 }, 2000) === 973, 'nextTickWait: ms_until_next_attack как есть');
ok(L.nextTickWait({ attack_interval_ms: 1000 }, 2000) === 1000, 'nextTickWait: фолбэк attack_interval_ms');
ok(L.nextTickWait(null, 1500) === 1500, 'nextTickWait: фолбэк-аргумент без timing');
ok(L.nextTickWait({}, 0) === 1000, 'nextTickWait: дефолт 1000 без данных');
ok(L.nextTickWait({ ms_until_next_attack: 0 }, 2000) === 0, 'nextTickWait: 0 допустим (следующий удар сразу)');
ok(L.nextTickWait({ ms_until_next_attack: -5, attack_interval_ms: 800 }, 2000) === 800, 'nextTickWait: отрицательное значение игнорируется');

/* Награды тика (реальные числа из сетевого лога игры, ui-scan 2026-12-23):
   золото — дельта gold/goldStr, рубины и яйца — абсолютные балансы, ML из killProgress. */
const hero0 = { gold: 1000, rubies: 350, eggs: 2, ml: 83, kills: 500, killsReq: 14697 };
const afterKill = L.applyRewards(hero0, {
  goldStr: '24', gold: 24, rubyAmount: 359, petEggsAmount: 0,
  killProgress: { monster_level: 83, current_kills: 501, required_kills: 14697, progress_percentage: 4 },
});
ok(afterKill.gold === 1024, `applyRewards: золото +24 дельтой (${afterKill.gold})`);
ok(afterKill.rubies === 359, 'applyRewards: рубины абсолютом из rubyAmount');
ok(afterKill.eggs === 0, 'applyRewards: яйца абсолютом из petEggsAmount');
ok(afterKill.kills === 501 && afterKill.ml === 83, 'applyRewards: прогресс ML из killProgress');
ok(hero0.gold === 1000, 'applyRewards: исходный hero не мутируется');

const noGold = L.applyRewards(hero0, { gold: 0, rubyAmount: 359 });
ok(noGold.gold === 1000 && noGold.rubies === 359, 'applyRewards: нулевое золото не трогает баланс');

const same = L.applyRewards(hero0, null);
ok(same.gold === 1000 && same.rubies === 350, 'applyRewards: нет наград — hero без изменений');

/* Периодического поллинга экранов больше нет: watch удалён, экраны обновляются
   при входе/действии, шапка — по фокусу/видимости (см. core.js, view-game.js). */
ok(typeof L.watch === 'undefined', 'watch отсутствует: периодический поллинг экранов убран');

console.log(`OK: ${n} проверок живой синхронизации пройдено`);
process.exit(0);
