#!/usr/bin/env node
/* Тесты движка калькуляторов питомцев (www/pet-engine.js) на реальном снапшоте
   www/data/systems.json. Запуск: node tools/test-pets.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const E = require('../www/pet-engine.js');
const sy = JSON.parse(readFileSync(new URL('../www/data/systems.json', import.meta.url), 'utf8'));

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

/* Снапшот содержит ключи B6 (build-data пробрасывает pet_compound/pet_xp/pet_reforge) */
ok(!!sy.pet_compound && !!sy.pet_xp && !!sy.pet_reforge, 'systems содержит pet_compound/pet_xp/pet_reforge');

/* Вылупление: две таблицы, проценты суммируются в 100, пити на месте */
const ht = E.hatchTables(sy);
ok(ht.length === 2, 'две таблицы вылупления (яйца + evolutions)');
for (const t of ht) {
  const sum = t.rows.reduce((s, r) => s + r.pct, 0);
  ok(Math.abs(sum - 100) < 1, `${t.id}: проценты ≈100 (${sum})`);
}
const eggs = ht.find((t) => t.id === 'eggs');
ok(eggs.rows.find((r) => r.rarity === 'legendary').pct === 2, 'яйца: legendary 2%');
ok(eggs.pity.epic === 20 && eggs.pity.legendary === 60, 'яйца: пити 20/60');
const ev = ht.find((t) => t.id === 'evolutions');
ok(Math.abs(ev.rows.find((r) => r.rarity === 'common').pct - 60) < 0.05, 'evolutions: common 60%');

/* Цикл кормления: формула конфига (C10 = 1922 — контрольное значение из cycle_cost) */
ok(E.cycleCost(sy, 1) === 50, 'C(1) = 50');
ok(E.cycleCost(sy, 2) === 75, 'C(2) = 75');
ok(E.cycleCost(sy, 3) === 113, 'C(3) = 113 (112.5 half-up)');
ok(E.cycleCost(sy, 10) === 1922, 'C(10) = 1922 (как в конфиге)');
ok(E.cycleCost(sy, 11) === 1960, 'C(11) = 1922+38');
ok(E.cycleCost(sy, 20) === 2302, 'C(20) = 1922+38×10');
ok(E.stepCost(sy, 3) === 23, 'шаг ранга 3 = ceil(113/5) = 23');
ok(E.essenceForRanks(sy, 1, 1) === 0, 'эссенция 1→1 = 0');
ok(E.essenceForRanks(sy, 1, 2) === 50, 'эссенция 1→2 = 50');
ok(E.essenceForRanks(sy, 10, 11) === 1922, 'эссенция 10→11 = 1922');
ok(E.essenceForRanks(sy, 1, 11) === 50 + 75 + 113 + 169 + 253 + 380 + 570 + 854 + 1281 + 1922, 'эссенция 1→11 = сумма циклов');

/* XP-кривая: 50×level² */
ok(E.xpStep(sy, 1) === 50, 'xp lvl1 = 50');
ok(E.xpStep(sy, 10) === 5000, 'xp lvl10 = 5000');
ok(E.xpBetween(sy, 1, 11) === 19250, 'xp 1→11 = 50×ΣL²');
ok(E.xpBetween(sy, 5, 5) === 0, 'xp на месте = 0');

/* Compound → ранг: R = index + floor(0.85×√L) */
ok(E.rarityIndex(sy, 'common') === 1 && E.rarityIndex(sy, 'legendary') === 5, 'индексы редкости 1..5');
ok(E.minCompoundLevel(sy, 'common', 5) === 23, 'common→R5: compound 23');
ok(Math.floor(0.85 * Math.sqrt(22)) === 3 && Math.floor(0.85 * Math.sqrt(23)) === 4, 'граница формулы на 22/23');
ok(E.minCompoundLevel(sy, 'epic', 5) === 2, 'epic→R5: compound 2');
ok(E.minCompoundLevel(sy, 'legendary', 5) === 0, 'legendary→R5: уже стартовый');
ok(E.compoundCap(sy, 'epic') === 30 && E.compoundCap(sy, 'rare') === 20, 'капы compound из конфига');
assert.deepEqual(E.compoundPoints(sy), { common: 1, uncommon: 3, rare: 4, epic: 5, legendary: 8 }); n++;

/* Reforge-цепочка 3:1 */
const rp = E.reforgePlan(sy, 'common', 'legendary', 1);
assert.deepEqual(rp.need, { legendary: 1, epic: 3, rare: 9, uncommon: 27, common: 81 }); n++;
ok(rp.input === 3, 'reforge input_count = 3 из конфига');
const rp2 = E.reforgePlan(sy, 'rare', 'epic', 4);
ok(rp2.need.rare === 12 && rp2.need.epic === 4, 'reforge rare→epic ×4: надо 12 rare');
ok(E.reforgePlan(sy, 'epic', 'rare', 1) === null, 'reforge вниз — null');

/* Evolutions-слоты: 2→3 = 100, 2→4 = 600 рубинов */
ok(E.slotsCost(sy, 2, 2) === 0, 'слоты без изменений = 0');
ok(E.slotsCost(sy, 2, 3) === 100, 'слот 3 = 100 рубинов');
ok(E.slotsCost(sy, 2, 4) === 600, 'слоты 2→4 = 600');
ok(E.slotsCost(sy, 3, 4) === 500, 'слот 4 = 500');
const ei = E.evolveInfo(sy);
ok(ei.addAffixCost === 5 && ei.rerollAffixCost === 5 && ei.allSkillsUpgradeCost === 1000 && ei.levelGate === 100, 'evolve: цены аффиксов/гейт из конфига');

/* Релиз: эссенция по редкости */
assert.deepEqual(E.releaseYield(sy), { common: 6, uncommon: 9, rare: 16, epic: 35, legendary: 100 }); n++;

console.log(`OK: ${n} проверок калькуляторов питомцев пройдено`);
process.exit(0);
