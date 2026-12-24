#!/usr/bin/env node
/* Тесты движка «Сейчас» (www/now-engine.js) на реальных снапшотах www/data.
   Запуск: node tools/test-now.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const E = require('../www/now-engine.js');
const systems = JSON.parse(readFileSync(new URL('../www/data/systems.json', import.meta.url), 'utf8'));
const forge = JSON.parse(readFileSync(new URL('../www/data/forge.json', import.meta.url), 'utf8'));
const gear = JSON.parse(readFileSync(new URL('../www/data/gear.json', import.meta.url), 'utf8'));

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

/* ML-прогресс */
assert.deepEqual(E.mlProgress({ monsterLevelProgress: { kills: 400, kills_required: 1000 } }),
  { kills: 400, required: 1000, left: 600, pct: 40 }); n++;
ok(E.mlProgress({}) === null, 'mlProgress без данных -> null');
ok(E.mlProgress({ monsterLevelProgress: { kills: 5, kills_required: 0 } }) === null, 'req=0 -> null');

/* Гейты: реальные guide_locks + экстра из движка */
const g19 = E.nextGate(19, systems.guide_locks);
ok(g19 && g19.ml === 20, `nextGate(19) ждёт ML20, получено ${g19 && g19.ml}`);
const g30 = E.nextGate(30, systems.guide_locks);
ok(g30 && g30.ml > 30, 'nextGate(30) уходит выше 30');
ok(E.nextGate(99999, systems.guide_locks) === null, 'nextGate на максимуме -> null');

/* Глава гида по реальным данным */
const ch2 = E.guideChapter(2, systems.guide_chapters);
ok(ch2 && ch2.until >= 3 && ch2.goalsCount >= 3 && !ch2.passed, `guideChapter(2) -> ${ch2 && ch2.key} until ${ch2 && ch2.until}`);
const ch50 = E.guideChapter(50, systems.guide_chapters);
ok(ch50 && ch50.passed === true, 'guideChapter(50): все главы (до ML 30) пройдены');

/* Floor tier монотонно растёт */
const f1 = E.floorTier(gear.item_floor_tier_by_level, 1);
const f50 = E.floorTier(gear.item_floor_tier_by_level, 50);
ok(f50 >= f1 && f50 >= 1, `floorTier 1->${f1}, 50->${f50}`);

/* Слабое снаряжение: сортировка по тиру/уровню */
const weak = E.weakestGear([
  { name: 'B', slot: 'chest', tier: 2, level: 1 },
  { name: 'A', slot: 'head', tier: 1, level: 9 },
  { name: 'C', slot: 'feet', tier: 1, level: 2 },
  { name: 'Fine', slot: 'belt', tier: 6, level: 1 },
], 3);
ok(weak.length === 3 && weak[0].name === 'C' && weak[1].name === 'A' && weak[2].name === 'B',
  'weakestGear: порядок C,A,B и отсечка по floor');

/* Кузница: цена следующего уровня T1 — из реального конфига */
const item = { name: 'X', tier: 1, level: 1, awaken: 0 };
const upPoor = E.nextUpgrade(item, forge, {}, 0);
ok(upPoor && upPoor.action === 'level', 'nextUpgrade T1 ур.1 -> level');
ok(upPoor.goldCost != null && upPoor.goldCost > 0, `goldCost=${upPoor.goldCost}`);
ok(upPoor.affordable === false, 'без материалов/золота -> не по карману');
const richMats = Object.fromEntries(upPoor.mats.map((m) => [m.slug, m.need]));
const upRich = E.nextUpgrade(item, forge, richMats, upPoor.goldCost);
ok(upRich.affordable === true, 'с материалами и золотом -> по карману');
ok(E.nextUpgrade({ tier: 6, level: 30, awaken: 30 }, forge, {}, 0) === null, 'max-всё -> null');

/* Карта звёзд: биты hex-маски + маяки */
const sm = E.constellationsSummary({ level: 42, map: { current: 1, pack: true, chapters: [
  { stars: 'f', beacons: [1, 2] }, { stars: '3', beacons: [] },
] } });
ok(sm && sm.stars === 6 && sm.beacons === 2 && sm.current === 1 && sm.pack === true, `summary=${JSON.stringify(sm)}`);
ok(E.constellationsSummary({}) === null, 'пустой constellations -> null');

/* Подземелье */
ok(E.dungeonReady({ isDungeonOnCooldown: false, dungeon_tickets: 2 }, 1000).ready === true, 'dungeon ready');
ok(E.dungeonReady({ isDungeonOnCooldown: true, dungeonCooldownExpirationTime: 1900, dungeon_tickets: 0 }, 1000).ready === false, 'dungeon cooldown');
ok(E.dungeonReady(null) === null, 'dungeon null -> null');

/* История: снимок, дедуп 10 мин, дельта 7 дней, выборка серии */
const dash = (at, gold, ml) => E.history.snapshot(
  { characterId: 7, characterClassId: 1, level: 10, monsterLevel: ml, goldAmount: gold, monsterLevelProgress: { kills: 5 } }, at);
let hist = E.history.merge([], dash(0, 100, 17));
hist = E.history.merge(hist, dash(5 * 60e3, 150, 17));
ok(hist.length === 1 && hist[0].gold === 150, 'дедуп <10 мин заменяет снимок');
hist = E.history.merge(hist, dash(11 * 60e3, 200, 18));
ok(hist.length === 2, 'после окна дедупа снимок добавляется');
const week = E.history.deltaSince(
  [dash(0, 100, 17), dash(7 * 864e5, 500, 20), dash(8 * 864e5, 700, 21)], 'gold', 7, 8 * 864e5);
ok(week && week.diff === 600 && week.from === 100, `deltaSince=${JSON.stringify(week)}`);
const many = Array.from({ length: 200 }, (_, i) => dash(i * 3600e3, i * 10, 17));
ok(E.history.series(many, 'gold', 48).length === 48, 'series ужимает до 48 точек');

/* Дифф навыков: ранги vs приоритеты */
const sd = E.skillDiff(
  { characterClassSkills: { a: 2, b: 5 } },
  [{ name: 'Tree', top: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }, { id: 'c', name: 'Gamma' }] }],
  { a: 5, b: 5, c: 3 });
ok(sd && sd.totalMissing === 2 && sd.missing[0].id === 'a' && sd.missing[1].id === 'c', `skillDiff=${JSON.stringify(sd)}`);
ok(E.skillDiff(null, [], {}) === null, 'skillDiff без живых данных -> null');
const sdNoMax = E.skillDiff({ characterClassSkills: { a: 1 } }, [{ name: 'T', top: [{ id: 'a', name: 'A' }, { id: 'z', name: 'Z' }] }], null);
ok(sdNoMax && sdNoMax.totalMissing === 1 && sdNoMax.missing[0].id === 'z', 'skillDiff без maxById: пропуск только нулевых');

/* Дифф карты звёзд vs официальная сборка (slug-резолв как в Советах) */
const smPowers = { 'steady.attack': { name: 'Steady Edge' }, glory: { name: 'Glory' } };
const build = { id: 'b1', name_en: 'Build One', steps: [{ keystone: 'steady_edge' }, { keystone: 'glory' }, { keystone: 'one_edge' }] };
const smDiff = E.starmapDiff({ map: { chapters: [{ power: 'steady.attack' }, { power: 'glory' }] } }, build, smPowers);
ok(smDiff && smDiff.takenCount === 2 && smDiff.missingCount === 1 && smDiff.missing[0].name === 'One Edge',
  `starmapDiff=${JSON.stringify(smDiff)}`);
ok(E.starmapDiff({}, build, smPowers) === null, 'starmapDiff без карты -> null');

/* Триаж инвентаря: апгрейд слота, salvage ниже floor, перековка 3+ */
const equipped = [
  { name: 'Old Helm', slot: 'head', tier: 1, level: 3 },
  { name: 'Sword', slot: 'main_hand', tier: 3, level: 5, two_handed: true },
];
const invItems = [
  { name: 'New Helm', slot: 'head', tier: 2, level: 1 },               // сильнее надетого
  { name: 'Weak Ring', slot: 'ring', tier: 1, level: 1, sale_cost: 50 },
  { name: 'Weak Ring', slot: 'ring', tier: 1, level: 1, sale_cost: 50 },
  { name: 'Weak Ring', slot: 'ring', tier: 1, level: 1, sale_cost: 50 },
  { name: 'Shield', slot: 'off_hand', tier: 5, level: 9 },              // двуручное оружие — пропуск
  { name: 'Locked Junk', slot: 'feet', tier: 1, level: 1, locked: true, sale_cost: 999 },
];
const tri = E.inventoryTriage(invItems, equipped, 2);
ok(tri.upgradesCount === 3 && tri.upgrades[0].candidate.name === 'New Helm' && tri.upgrades[0].current.name === 'Old Helm'
  && tri.upgrades.some((u) => u.slot === 'ring' && !u.current) && tri.upgrades.some((u) => u.slot === 'feet' && !u.current),
  `triage upgrades: helm сильнее + пустые ring/feet по одному на слот=${JSON.stringify(tri.upgrades)}`);
ok(tri.salvageCount === 3 && tri.salvageGold === 150, `salvage=${tri.salvageCount}/${tri.salvageGold} (locked и T>=floor исключены)`);
ok(tri.reforge.length === 1 && tri.reforge[0].count === 3, 'перековка: группа из 3 одинаковых');
ok(tri.scanned === 6, 'scanned считает весь несоставленный инвентарь');

/* Полный compute на фейковом аккаунте поверх реальных данных */
const steps = E.compute({
  lang: 'ru',
  dash: {
    characterId: 7, characterClassId: 1, monsterLevel: 70, level: 40, gear_score: 123,
    monsterLevelProgress: { kills: 400, kills_required: 1000 },
    goldAmount: 10, craftingMaterials: {},
    characterEquippedItems: [{ name: 'Old Helm', slot: 'head', tier: 1, level: 3 }],
  },
  skills: { availableSkillPoints: 3 },
  constellations: { level: 42, map: { current: 1, chapters: [{ stars: 'f', beacons: [1] }] } },
  dungeon: { isDungeonOnCooldown: false, dungeon_tickets: 2 },
  guideLocks: systems.guide_locks, guideChapters: systems.guide_chapters,
  floorTierTable: gear.item_floor_tier_by_level,
  recommendBySlot: { head: { name: 'Better Helm', tier: 3 } },
  matNames: {}, farmBySlug: {}, forge, nowSec: 1000,
});
const ids = steps.map((s) => s.id);
for (const id of ['ml', 'skills', 'gear', 'forge', 'gate', 'guide', 'dungeon', 'starmap']) {
  ok(ids.includes(id), `compute: шаг ${id} есть (есть: ${ids.join(',')})`);
}
ok(steps[0].id === 'ml', 'первый шаг — ML');
ok(ids.indexOf('gear') < ids.indexOf('gate'), 'gear раньше gate');
assert.deepEqual(E.compute({ dash: null }), []); n++;
assert.deepEqual(E.compute({}), []); n++;

/* Интеграция A2+A3 в compute: skills-diff, inventory, starmap-diff */
const steps2 = E.compute({
  lang: 'ru',
  dash: {
    characterId: 7, characterClassId: 1, monsterLevel: 70,
    monsterLevelProgress: { kills: 1, kills_required: 2 }, goldAmount: 0, craftingMaterials: {},
    characterEquippedItems: equipped,
  },
  skills: { availableSkillPoints: 0, characterClassSkills: { a: 0 } },
  skillPriorities: [{ name: 'Warrior', top: [{ id: 'a', name: 'Alpha' }] }],
  skillMaxById: { a: 5 },
  constellations: { map: { current: 0, chapters: [{ power: 'steady.attack', stars: '1', beacons: [] }] } },
  recommendedBuild: build, smPowers,
  inventoryItems: invItems,
  guideLocks: systems.guide_locks, guideChapters: systems.guide_chapters,
  floorTierTable: gear.item_floor_tier_by_level, forge, nowSec: 1000,
});
const ids2 = steps2.map((s) => s.id);
ok(ids2.includes('skills-diff'), `compute2: skills-diff есть (${ids2.join(',')})`);
ok(ids2.includes('inventory'), 'compute2: inventory есть');
const smStep = steps2.find((s) => s.id === 'starmap');
ok(smStep && smStep.text.includes('One Edge') && smStep.facts.some((f) => f.value === 'Build One'),
  'compute2: starmap-шаг содержит недостающую силу и имя сборки');

console.log(`OK: ${n} проверок «Сейчас» пройдено`);
