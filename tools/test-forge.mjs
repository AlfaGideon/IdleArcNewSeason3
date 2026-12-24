#!/usr/bin/env node
/* Тесты движка кузницы-«корзины» (www/forge-engine.js) на реальном снапшоте www/data/forge.json.
   Запуск: node tools/test-forge.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const E = require('../www/forge-engine.js');
const fg = JSON.parse(readFileSync(new URL('../www/data/forge.json', import.meta.url), 'utf8'));

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

/* Золото уровней: таблица 1–6, дальше рост ×1.45 */
ok(E.levelStepGold(fg, 1) === 200, 'gold lvl1 = 200');
ok(E.levelStepGold(fg, 6) === 1200000, 'gold lvl6 = 1.2M (база таблицы)');
ok(E.levelStepGold(fg, 7) === 1740000, 'gold lvl7 = 1.2M ×1.45');
ok(E.levelStepGold(fg, 10) === Math.round(1200000 * 1.45 ** 4), 'gold lvl10 = 1.2M ×1.45^4');

/* Материалы уровней: tier_overrides */
assert.deepEqual(E.levelStepMats(fg, 1, 1), { 'grubs-eye': 2 }); n++;
assert.deepEqual(E.levelStepMats(fg, 3, 1), { 'leech-gland': 5, 'hydra-scale': 4, 'scarab-carapace': 3, 'grubs-eye': 2 }); n++;

/* Повышение тира: золото + эссенция + монстр-материалы tier_upgrades */
const t1 = E.tierStepCost(fg, 1);
ok(t1.gold === 7500, 'tier1 gold = 7500');
assert.deepEqual(t1.mats, { 'uncommon-essence': 1, 'ogre-bone': 5, 'heartwood-core': 3 }); n++;
ok(E.tierStepCost(fg, 5).gold === 5250000, 'tier5 gold = 5.25M');

/* Awaken: fixed 12000, рост ×1.22 после 5-го шага */
ok(E.awakenStepCost(fg, 1).gold === 12000, 'awaken step1 = 12000');
ok(E.awakenStepCost(fg, 5).gold === 12000, 'awaken step5 = 12000 (до growth)');
ok(E.awakenStepCost(fg, 6).gold === 14640, 'awaken step6 = 12000×1.22');
ok(E.awakenStepCost(fg, 1).mats['glass-carapace'] === 86, 'awaken step1 mats из awaken_overrides');

/* clampEntry: границы и порядок */
const c1 = E.clampEntry(fg, { tier: 3, lvl: 99, awaken: 99, toTier: 2, toLvl: 99, toAwaken: 99 });
ok(c1.tier === 3 && c1.toTier === 3, 'clamp: toTier не ниже tier');
ok(c1.lvl === 14 && c1.toLvl === 14, 'clamp: lvl/toLvl не выше max_level тира (T3=14)');
ok(c1.awaken === 30 && c1.toAwaken === 30, 'clamp: awaken не выше 30');

/* План в пределах тира: T1 lvl1→4 */
const p1 = E.itemPlan(fg, { tier: 1, lvl: 1, awaken: 0, toTier: 1, toLvl: 4, toAwaken: 0 });
ok(p1.gold === 200 + 1200 + 7000, `plan T1 gold (${p1.gold})`);
assert.deepEqual(p1.mats, { 'grubs-eye': 2, 'spider-fang': 2, 'boar-tusk': 2 }); n++;
ok(p1.steps.levels === 3 && p1.steps.tiers === 0, 'plan T1 шаги: 3 уровня');

/* План с тир-апом и awaken: T1→T2, уровень 1→2, awaken 0→2 */
const p2 = E.itemPlan(fg, { tier: 1, lvl: 4, awaken: 0, toTier: 2, toLvl: 2, toAwaken: 2 });
ok(p2.gold === 7500 + 200 + 12000 + 12000, `plan jump gold (${p2.gold})`);
ok(p2.steps.tiers === 1 && p2.steps.levels === 1 && p2.steps.awakens === 2, 'plan jump шаги');
ok(p2.mats['uncommon-essence'] === 1 && p2.mats['glass-carapace'] === 86 && p2.mats['mirage-essence'] === 89, 'plan jump материалы всех видов');

/* Пустой план: ничего не надо */
const p0 = E.itemPlan(fg, { tier: 6, lvl: 30, awaken: 30, toTier: 6, toLvl: 30, toAwaken: 30 });
ok(p0.gold === 0 && Object.keys(p0.mats).length === 0, 'plan максимум→максимум = 0');

/* Корзина: суммы по предметам */
const tot = E.basketTotals(fg, [
  { tier: 1, lvl: 1, awaken: 0, toTier: 1, toLvl: 4, toAwaken: 0 },
  { tier: 1, lvl: 1, awaken: 0, toTier: 1, toLvl: 4, toAwaken: 0 },
]);
ok(tot.gold === 16800 && tot.plans.length === 2, 'basket: золото суммируется');
ok(tot.mats['grubs-eye'] === 4, 'basket: материалы суммируются');

/* Баланс «есть/надо» */
const bal = E.balance(tot, { gold: 10000, mats: { 'grubs-eye': 3, 'spider-fang': 5 } });
ok(bal.goldNeed === 16800 && bal.goldHave === 10000 && bal.goldMissing === 6800, 'balance: золото не хватает 6800');
const rowGrub = bal.rows.find((r) => r.slug === 'grubs-eye');
ok(rowGrub.need === 4 && rowGrub.have === 3 && rowGrub.missing === 1, 'balance: grubs-eye не хватает 1');
const rowFang = bal.rows.find((r) => r.slug === 'spider-fang');
ok(rowFang.missing === 0, 'balance: spider-fang хватает');
ok(bal.rows[0].missing >= bal.rows[bal.rows.length - 1].missing, 'balance: строки сортированы по нехватке');

const balOff = E.balance(tot, { gold: null, mats: null });
ok(balOff.goldMissing === null && balOff.rows.every((r) => r.have === null), 'balance без аккаунта: have=null');

console.log(`OK: ${n} проверок кузницы-корзины пройдено`);
process.exit(0);
