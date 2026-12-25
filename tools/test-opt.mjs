#!/usr/bin/env node
/* Тесты движка «Автоподбора» (www/opt-engine.js) на фикстурах в форме живых
   ответов /api/dashboard, /api/items-page, /api/runes.
   Запуск: node tools/test-opt.mjs */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const E = require('../www/opt-engine.js');

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const CFG = [
  { name: 'of Pet Damage', stat: 'pet_damage_bonus', type: 'prefix', base_max: 8, applicable_to: ['all'] },
  { name: 'of Crit Chance', stat: 'critical_strike_chance', type: 'suffix', base_max: 2, applicable_to: ['all'] },
  { name: 'of Crit Damage', stat: 'crit_damage', type: 'suffix', base_max: 3, applicable_to: ['all'] },
  { name: 'of Wealth', stat: 'gold_gain', type: 'suffix', base_max: 5, applicable_to: ['all'] },
  { name: 'of Warding', stat: 'damage_reduction', type: 'prefix', base_max: 3, applicable_to: ['chest_armor', 'helmet', 'boots', 'gloves', 'shield', 'torch'] },
  { name: 'of Ambulance', stat: 'max_health', type: 'prefix', base_max: 50, applicable_to: ['chest_armor', 'helmet', 'boots', 'gloves', 'amulet', 'ring', 'belt'] },
  { name: 'Earthen', stat: 'damage_conversion_earth', type: 'prefix', base_max: 5, applicable_to: ['weapon'] },
];
const aff = (name, value, rangeMax) => ({ name, value, range_max: rangeMax, type: 'suffix', readable_bonus_name: name });
const item = (id, name, slot, tier, level, affixes, two) => ({
  id, name, slot, type: slot, tier, level, awaken_level: 0, tier_level: 0,
  two_handed: !!two, affixes: affixes || [], affix_slots: 4, affix_slots_filled: (affixes || []).length,
});

/* --- цель меняет выбор: крит vs пет на одинаковых предметах --- */
const critChest = item(1, 'Crit Chest', 'chest', 3, 10, [aff('of Crit Chance', 2, 2), aff('of Crit Damage', 3, 3)]);
const petChest = item(2, 'Pet Chest', 'chest', 3, 10, [aff('of Pet Damage', 8, 8), aff('of Pet Damage', 8, 8)]);
let b = E.bestBuild({ equipped: [critChest], inventory: [petChest], goal: 'attack', cls: 1, cfgAffixes: CFG });
let row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 1 && row.verdict === 'already', 'цель attack: критовый предмет оставлен');
b = E.bestBuild({ equipped: [critChest], inventory: [petChest], goal: 'pet', cls: 1, cfgAffixes: CFG });
row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 2 && row.verdict === 'equip' && row.delta > 0, 'цель pet: питомцу нужен пет-предмет из сумки');

/* --- пустой слот --- */
b = E.bestBuild({ equipped: [], inventory: [item(3, 'Helm', 'head', 2, 5, [])], goal: 'attack', cls: 1, cfgAffixes: CFG });
row = b.rows.find((r) => r.slot === 'head');
ok(row.verdict === 'equip-empty' && row.chosen.name === 'Helm', 'пустой слот: предмет из сумки надеть');

/* --- два кольца — разные предметы --- */
const ringA = item(10, 'Ring A', 'ring', 2, 5, []);
b = E.bestBuild({
  equipped: [ringA],
  inventory: [item(11, 'Ring B', 'ring', 5, 50, []), item(12, 'Ring C', 'ring', 4, 40, [])],
  goal: 'attack', cls: 1, cfgAffixes: CFG,
});
const rings = b.rows.filter((r) => r.slot === 'ring');
ok(rings.length === 2 && rings[0].chosen.id === 11 && rings[1].chosen.id === 12, 'кольца: два лучших разных предмета');

/* --- двуручное оружие vs 1H + вторая рука --- */
const twoH = item(20, 'Big 2H', 'main_hand', 6, 50, [], true);
b = E.bestBuild({
  equipped: [],
  inventory: [
    twoH,
    item(21, '1H Sword', 'main_hand', 4, 50, []),
    item(22, 'Shield', 'off_hand', 4, 50, []),
  ],
  goal: 'attack', cls: 1, cfgAffixes: CFG,
});
row = b.rows.find((r) => r.slot === 'off_hand');
ok(row.verdict !== 'blocked' && row.chosen && row.chosen.id === 22, '1H+щит сильнее слабого 2H: вторая рука не заблокирована');
b = E.bestBuild({
  equipped: [],
  inventory: [twoH, item(23, 'Weak 1H', 'main_hand', 1, 1, []), item(24, 'Weak Shield', 'off_hand', 1, 1, [])],
  goal: 'attack', cls: 1, cfgAffixes: CFG,
});
row = b.rows.find((r) => r.slot === 'off_hand');
ok(row.chosen === null && row.verdict === 'blocked', 'сильный 2H: вторая рука честно заблокирована');

/* --- целевые аффиксы по слотам --- */
let targets = E.targetAffixes({ slot: 'chest', goal: 'sustain', cls: 1, cfgAffixes: CFG, limit: 4 });
ok(targets[0].bucket === 'max_health' && targets[1].bucket === 'damage_reduction', 'sustain на грудь: здоровье и снижение урона первыми');
ok(new Set(targets.map((t) => t.bucket)).size === targets.length, 'целевые аффиксы без дублей бакета');
targets = E.targetAffixes({ slot: 'main_hand', goal: 'attack', cls: 1, cfgAffixes: CFG, limit: 8 });
ok(targets.some((t) => t.bucket === 'damage_conversion'), 'оружие: конверсия применима');
ok(!targets.some((t) => t.bucket === 'damage_reduction'), 'оружие: нагрудный аффикс не предлагается');
ok(E.statKeyOfAffix({ readable_bonus_name: 'Critical Chance' }, {}) === 'critical_strike_chance', 'фолбэк readable_bonus_name -> стат');

/* --- план прокачки: слабейший первым, доступность по материалам --- */
const forgeFx = {
  itemization: {
    tiers: { '2': { max_level: 2 }, '4': { max_level: 19 } },
    level_upgrade_costs: { '10': 1000 },
    tier_upgrade_costs: { '2': 5000 },
    tier_upgrade_materials: { '2': { slug: 'frag2', quantity: 2 } },
    fragment_cost_multipliers: { '2': 1 },
    monster_material_requirements: {},
  },
  materials: [{ type: 'fragment', tier: 2, slug: 'frag2' }],
  gold: { fixed_prices: { awaken: 12000 } },
};
const plan = E.upgradePlan({
  equipped: [
    item(30, 'Strong', 'chest', 4, 10, []),
    item(31, 'Weak', 'head', 2, 2, []),
  ],
  forge: forgeFx, matsHave: { frag2: 1 }, goldHave: 10000, goal: 'attack', cls: 1, cfgAffixes: CFG,
});
ok(plan.length === 2 && plan[0].name === 'Weak' && plan[0].action === 'tier', 'прокачка: слабейший предмет первым, следующий шаг — тир');
ok(plan[0].affordable === false && plan[0].goldOk === true, 'прокачка: золота хватает, материала нет -> недоступно');
ok(plan[1].action === 'level' && plan[1].affordable === true, 'прокачка: сильный предмет качается уровнем и по карману');

/* --- каталог офлайн --- */
const catItems = [
  { name: 'Big Sword', type: 'weapon', min_monster_level: 10, allowed_classes: [1], base_value: 5, implicit_by_tier: { '3': { min: 100, max: 200, affix_slots: 2 } } },
  { name: 'Small Sword', type: 'weapon', min_monster_level: 0, allowed_classes: [1], base_value: 50, implicit_by_tier: { '3': { min: 10, max: 20, affix_slots: 0 } } },
];
let cat = E.catalogBest({ cls: 1, ml: 50, goal: 'attack', items: catItems, floorTierVal: 3 });
ok(cat.main_hand && cat.main_hand.name === 'Big Sword', 'каталог: на ML50 лучший — меч с большим имплицитом T3');
cat = E.catalogBest({ cls: 1, ml: 5, goal: 'attack', items: catItems, floorTierVal: 3 });
ok(cat.main_hand && cat.main_hand.name === 'Small Sword', 'каталог: ML5 ещё не открывает большой меч');

/* --- руны --- */
const rune = (id, slug, typeName, pStat, pVal, w, h, level, extra) => ({
  id, level, grid_x: null, grid_y: null, is_equipped: false, locked: false,
  type: { slug, name: typeName, primary_stat: pStat, color: 'red' },
  shape: { name: 'S', width: w, height: h },
  bonus: { primary_value: pVal, secondary_stat: null, secondary_value: 0 },
  upgrade_cost: 100, awaken: { rank: 0 },
  ...(extra || {}),
});
const placedRune = rune(1, 'fury', 'Fury', 'attack_damage_percent', 10, 1, 1, 10, { grid_x: 0, grid_y: 0, is_equipped: true, upgrade_cost: 5000 });
const expRune = rune(2, 'wisdom', 'Wisdom', 'exp_gain', 45, 2, 1, 1, {});
let rp = E.runePlan({
  runesData: {
    grid: { width: 3, height: 2, runes: [placedRune] },
    equipped_runes: [placedRune], inventory_runes: [expRune],
    rune_dust: 100, runic_cores: 0, active_rune_words: [],
  },
  cfgWords: [], goal: 'economy', cls: 3,
});
ok(rp.additions.length === 1 && rp.additions[0].rune.id === 2 && rp.additions[0].x === 1 && rp.additions[0].y === 0,
  'руны: широкая руна встала в пустые клетки рядом (без поворота)');

/* замена на сетке без поворота фигур */
const bigWeak = rune(5, 'fortitude', 'Fortitude', 'defense', 5, 2, 1, 1, { grid_x: 0, grid_y: 0, is_equipped: true });
const widePet = rune(6, 'bond', 'Bond', 'pet_damage_percent', 50, 2, 1, 1, {});
const tallExp = rune(7, 'wisdom', 'Wisdom', 'exp_gain', 45, 1, 2, 1, {});
rp = E.runePlan({
  runesData: {
    grid: { width: 2, height: 1, runes: [bigWeak] },
    equipped_runes: [bigWeak], inventory_runes: [tallExp, widePet],
    rune_dust: 0, runic_cores: 0, active_rune_words: [],
  },
  cfgWords: [], goal: 'pet', cls: 1,
});
ok(rp.swaps.length === 1 && rp.swaps[0].inn.id === 6 && rp.swaps[0].out.id === 5,
  'руны: замена — широкая пет-руна вместо слабой; высокая руна без поворота не влезла');

/* рунные слова: не хватает типа */
const wordsCfg = [{ key: 'test_word', name: 'Test Word', types: ['fury', 'precision'], bonuses: [{ stat: 'attack_damage_percent', value: 8, is_percentage: true }] }];
const precRune = rune(8, 'precision', 'Precision', 'critical_damage', 20, 1, 1, 7, {});
rp = E.runePlan({
  runesData: {
    grid: { width: 3, height: 2, runes: [placedRune] },
    equipped_runes: [placedRune], inventory_runes: [],
    rune_dust: 0, runic_cores: 0, active_rune_words: [],
  },
  cfgWords: wordsCfg, goal: 'attack', cls: 1,
});
ok(rp.words.length === 1 && !rp.words[0].feasible && rp.words[0].missing.includes('precision'),
  'слова: без руны точности слово не собрать, тип назван');
rp = E.runePlan({
  runesData: {
    grid: { width: 3, height: 2, runes: [placedRune] },
    equipped_runes: [placedRune], inventory_runes: [precRune],
    rune_dust: 0, runic_cores: 0, active_rune_words: [],
  },
  cfgWords: wordsCfg, goal: 'attack', cls: 1,
});
ok(rp.words[0].feasible && rp.words[0].minLevel === 7, 'слова: с руной точности слово собирается, мин. уровень 7');

/* бюджет пыли не превышается */
const cheap1 = rune(11, 'fury', 'Fury', 'attack_damage_percent', 10, 1, 1, 1, { grid_x: 0, grid_y: 0, is_equipped: true, upgrade_cost: 60 });
const cheap2 = rune(12, 'wisdom', 'Wisdom', 'exp_gain', 10, 1, 1, 1, { grid_x: 1, grid_y: 0, is_equipped: true, upgrade_cost: 60 });
rp = E.runePlan({
  runesData: {
    grid: { width: 2, height: 1, runes: [cheap1, cheap2] },
    equipped_runes: [cheap1, cheap2], inventory_runes: [],
    rune_dust: 100, runic_cores: 0, active_rune_words: [],
  },
  cfgWords: [], goal: 'attack', cls: 1,
});
ok(rp.dustSpent <= 100 && rp.upgradeSteps.length >= 1
  && rp.upgradeSteps.reduce((s, x) => s + x.cost, 0) === rp.dustSpent,
  'пыль: план влезает в бюджет свободной пыли');

/* пробуждение */
const awakable = rune(20, 'fury', 'Fury', 'attack_damage_percent', 30, 1, 1, 25, {
  awaken: { rank: 0, can_awaken: true, next_core_cost: 1, next_gold_cost: 2506 },
});
rp = E.runePlan({
  runesData: {
    grid: { width: 2, height: 2, runes: [] },
    equipped_runes: [], inventory_runes: [awakable],
    rune_dust: 0, runic_cores: 2, active_rune_words: [],
  },
  cfgWords: [], goal: 'attack', cls: 1,
});
ok(rp.awaken.length === 1 && rp.awaken[0].rune.id === 20 && rp.awaken[0].nextCoreCost === 1,
  'пробуждение: готовая руна найдена с ценой в ядрах');

/* --- v2: насыщение крита на якоре dashboard (overcap -> крит-урон) --- */
const oldCritChest = item(50, 'Old Crit', 'chest', 4, 20, [aff('of Crit Chance', 20, 20)]);
b = E.bestBuild({
  equipped: [oldCritChest],
  inventory: [
    item(51, 'More Chance', 'chest', 4, 20, [aff('of Crit Chance', 30, 30)]),
    item(52, 'More Damage', 'chest', 4, 20, [aff('of Crit Damage', 40, 40)]),
  ],
  goal: 'attack', cls: 1, cfgAffixes: CFG,
  dash: { criticalStrikeChance: 120, criticalDamage: 100 },
});
row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 52, 'v2 крит: при шансе 120% предмет с крит-уроном лучше лишнего шанса (overcap)');

/* --- v2: фактический имплицит оружия решает --- */
const w950 = { ...item(60, 'Staff 950', 'main_hand', 4, 50, []), implicit_bonus: { type: 'physical_damage', value: 950 } };
const w400 = { ...item(61, 'Staff 400', 'main_hand', 4, 50, []), implicit_bonus: { type: 'physical_damage', value: 400 } };
b = E.bestBuild({ equipped: [], inventory: [w400, w950], goal: 'attack', cls: 3, cfgAffixes: CFG });
row = b.rows.find((r) => r.slot === 'main_hand');
ok(row.chosen.id === 60, 'v2 оружие: имплицит 950 выбран вместо 400 при равных тире/уровне');

/* --- v2: атрибут кольца через конверсии конфига --- */
const intRing = { ...item(70, 'Int Ring', 'ring', 4, 20, []), implicit_bonus: { type: 'intelligence', value: 100 } };
const goldRing = item(71, 'Gold Ring', 'ring', 4, 20, [aff('of Wealth', 20, 20)]);
b = E.bestBuild({ equipped: [], inventory: [goldRing, intRing], goal: 'attack', cls: 3, cfgAffixes: CFG });
const ringRows = b.rows.filter((r) => r.slot === 'ring');
ok(ringRows[0].chosen && ringRows[0].chosen.id === 70, 'v2 атрибуты: +100 интеллекта (урон+дд) лучше +20 золота на кольцо');

/* --- v2: сет-бонус не ломается ради мелкого аффикса --- */
const setThresholds = [{ threshold: 4, bonuses: { attack_damage_pct: 10 } }];
const mkSet = (chest) => [
  item(80, 'M', 'main_hand', 4, 10, []), item(81, 'O', 'off_hand', 4, 10, []),
  item(82, 'H', 'head', 4, 10, []), chest,
  item(84, 'F', 'feet', 4, 10, []), item(85, 'G', 'hands', 4, 10, []),
  item(86, 'B', 'belt', 4, 10, []), item(87, 'A', 'amulet', 4, 10, []),
  item(88, 'R1', 'ring', 4, 10, []), item(89, 'R2', 'ring', 4, 10, []),
];
const setChest4 = item(83, 'Set Chest', 'chest', 4, 10, []);
const weakChest3 = item(90, 'Weak Chest', 'chest', 3, 10, [{ name: 'of Power', stat: 'attack_damage_percent', value: 5, range_max: 5 }]);
ok(E.setTierOf(mkSet(setChest4)) === 4, 'v2 сет: полный набор T4 даёт сет-тир 4');
b = E.bestBuild({
  equipped: mkSet(setChest4), inventory: [weakChest3],
  goal: 'attack', cls: 1, cfgAffixes: CFG, setThresholds,
});
row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 83 && row.verdict === 'already', 'v2 сет: T3 с мелким аффиксом не ломает сет-тир 4 ради бонуса');

/* --- v2: вклады предмета = аффиксы + имплицит + дроп-бонус --- */
const beltFx = {
  ...item(95, 'Belt', 'belt', 3, 10, [aff('of Wealth', 10, 10)]),
  implicit_bonus: { type: 'life_on_kill', value: 43 },
  drop_bonus_type: 'prosperous', drop_bonus_value: 22.4,
};
const contrib = E.contributionsOf(beltFx, { cfgByName: E.cfgAffixIndex(CFG) });
ok(contrib.life_on_kill === 43 && contrib.gold === 32.4, 'v2 вклады: имплицит и дроп-бонус суммируются в бакеты');

/* --- v3: стойка Гармонии качает отстающую сторону --- */
const harmDash = {
  criticalStrikeChance: 0, criticalDamage: 0,
  attackDamage: { min: 1000, max: 1000 },
  attackDamageBreakdown: { weapon: { max: 500 } },
  bonusStats: { petDamagePercent: 0, petDamageFinalAvg: 3000, combatStance: 'harmony' },
  activeCombatStance: 'harmony', activeCombatStanceHarmonyMax: 300,
};
const harmWeapon = { ...item(100, 'Wand', 'main_hand', 4, 20, []), implicit_bonus: { type: 'magic_damage', value: 500 } };
const atkChest = item(102, 'AtkChest', 'chest', 4, 20, [{ name: 'of Power', stat: 'attack_damage_percent', value: 100, range_max: 100 }]);
const petChestH = item(103, 'PetChest', 'chest', 4, 20, [aff('of Pet Damage', 100, 100)]);
b = E.bestBuild({
  equipped: [harmWeapon, item(101, 'OldChest', 'chest', 4, 20, [])],
  inventory: [petChestH, atkChest],
  goal: 'pet', cls: 5, cfgAffixes: CFG, dash: harmDash,
  stance: 'harmony', harmonyMax: 300, harmonyExp: 1,
});
row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 102, 'v3 гармония: атака вдвое слабее питомца — выбран предмет атаки, хотя цель pet');

/* --- v3: Бастион отключает уклонение --- */
b = E.bestBuild({
  equipped: [],
  inventory: [
    item(120, 'DodgeChest', 'chest', 4, 20, [{ name: 'of Evasion', stat: 'dodge_chance', value: 30, range_max: 30 }]),
    item(121, 'DefChest', 'chest', 4, 20, [{ name: 'of the Fortress', stat: 'defense_percent', value: 30, range_max: 30 }]),
  ],
  goal: 'sustain', cls: 1, cfgAffixes: CFG, stance: 'bulwark',
  dash: { ...harmDash, activeCombatStance: 'bulwark' },
});
row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 121, 'v3 бастион: уклонение отключено стойкой — выбран предмет защиты');

/* --- v3: профиль класса переворачивает выбор --- */
b = E.bestBuild({
  equipped: [critChest], inventory: [petChest],
  goal: 'attack', cls: 5, cfgAffixes: CFG, classMods: { pet_damage: 2.2 },
});
row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 2, 'v3 класс: модификатор питомца друида перевешивает крит-набор при цели attack');

/* --- v3: уровень дропа больше не топит свежий старший тир --- */
const t6fresh = item(110, 'T6 Ring', 'ring', 6, 21, []);
const t4old = item(111, 'T4 Ring', 'ring', 4, 101, []);
const scCtx = { goal: 'attack', cls: 1, cfgByName: E.cfgAffixIndex(CFG) };
ok(E.scoreItem(t6fresh, scCtx).total > E.scoreItem(t4old, scCtx).total,
  'v3 тир: T6 ур.21 не проигрывает голому T4 ур.101 только из-за уровня дропа');

/* --- v4: сценарии навыков и потенциал конверсии друида --- */
const DRUID_FX = { trees: [
  { name: 'Lodge', skills: [{ id: 'gnaw', name: 'Gnaw', line: '+{a}% Pet Damage', max: 10, numbers: [{ per_rank: 8 }] }] },
  { name: 'Symbiosis', skills: [
    { id: 'kin', name: 'Kinship', line: '{a}% of your attack becomes pet damage', max: 10, numbers: [{ per_rank: 3, shared: 'attack_pet_conversion' }] },
    { id: 'feral', name: 'Feral Bond', line: '{a}% of your attack becomes pet damage. +{b}% Area Damage.', max: 5, numbers: [{ per_rank: 4, shared: 'attack_pet_conversion' }, { per_rank: 1, shared: 'area_damage' }] },
  ] },
] };
const LIM_FX = { attack_pet_conversion: { cap: 75 } };
let sc = E.skillScenarios({ clsEntry: DRUID_FX, skillLimits: LIM_FX, dashConv: 0, currentRanks: {} });
ok(sc.convNow === 0 && sc.convMax === 50, 'v4 потенциал конверсии: 10×3 + 5×4 = 50%');
sc = E.skillScenarios({ clsEntry: DRUID_FX, skillLimits: LIM_FX, dashConv: 0, currentRanks: {}, allSkillsBonus: 5 });
ok(sc.convMax === 75, 'v4 потенциал с бонусом «все навыки» упирается в кап 75%');
ok(E.convFromDash({ attackDamageBreakdown: { multiplicative: [{ key: 'druidConversion', pct: -35, mult: .65 }] } }) === 35,
  'v4 текущая конверсия читается из разбора атаки dashboard');
const effMax = E.skillEffectsAt(DRUID_FX, (sk) => sk.max);
ok(effMax.adds.pet_damage === 80 && effMax.adds.area_damage === 5 && effMax.conv === 50,
  'v4 эффекты на максимум: Gnaw +80% питомца, Feral Bond +5% площади, конверсия 50%');

/* без прокачанной конверсии при Гармонии лучше пет-предмет; с потенциалом — плоская атака */
const convDash = {
  criticalStrikeChance: 0, criticalDamage: 0,
  attackDamage: { min: 1000, max: 1000 },
  attackDamageBreakdown: { weapon: { max: 500 }, baseMin: 500, baseMax: 500, multiplicative: [] },
  bonusStats: { petDamagePercent: 0, petDamageFinalAvg: 1000, combatStance: 'harmony', petDamageFlatBreakdown: [{ key: 'tree', amount: 100 }] },
  activeCombatStance: 'harmony', activeCombatStanceHarmonyMax: 300,
};
const eqWand = { ...item(200, 'Wand', 'main_hand', 4, 20, []), implicit_bonus: { type: 'magic_damage', value: 500 } };
const flatChest = { ...item(202, 'FlatChest', 'chest', 4, 20, []), implicit_bonus: { type: 'magic_damage', value: 400 } };
const petChest2 = item(203, 'PetChest2', 'chest', 4, 20, [aff('of Pet Damage', 100, 100)]);
const convInput = {
  equipped: [eqWand, item(201, 'OldChest', 'chest', 4, 20, [])],
  inventory: [flatChest, petChest2],
  goal: 'pet', cls: 5, cfgAffixes: CFG, dash: convDash,
  stance: 'harmony', harmonyMax: 300, harmonyExp: 1,
};
b = E.bestBuild(convInput);
row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 203, 'v4 без сценариев: пет-предмет лучше плоской атаки');
b = E.bestBuild({ ...convInput, clsEntry: DRUID_FX, skillLimits: LIM_FX, skillRanks: {} });
row = b.rows.find((r) => r.slot === 'chest');
ok(row.chosen.id === 202, 'v4 с потенциалом конверсии 50%: плоская атака кормит питомца и выигрывает');
ok(b.skillMeta && b.skillMeta.convNow === 0 && b.skillMeta.convMax === 50, 'v4 skillMeta: сейчас 0% → потенциал 50%');

/* --- v5: броня почти не ценится в уроновых целях; стихии — только под элемент питомца --- */
const CFG2 = [...CFG,
  { name: 'of the Fortress', stat: 'defense_percent', type: 'suffix', base_max: 30, applicable_to: ['amulet', 'ring', 'belt'] },
  { name: 'of Power', stat: 'attack_damage_percent', type: 'prefix', base_max: 25, applicable_to: ['all'] },
];
ok(E.defenseFactorOf('pet', 5, 'harmony') === 0 && E.defenseFactorOf('attack', 1, null) === .6
  && E.defenseFactorOf('attack', 5, 'bulwark') === 0 && E.defenseFactorOf('sustain', 5, null) === 1,
  'v10 факторы брони: друид — 0 во всех уроновых целях и стойках, воин 0.6, sustain 1.0');
{
  const defAmu = item(210, 'DefAmulet', 'amulet', 5, 50, [aff('of the Fortress', 30, 30), aff('of Warding', 10, 10)]);
  const dmgAmu = item(211, 'PetAmulet', 'amulet', 5, 50, [aff('of Pet Damage', 8, 8)]);
  const amuB = E.bestBuild({
    equipped: [eqWand, item(209, 'OldAmulet', 'amulet', 5, 50, [])],
    inventory: [defAmu, dmgAmu],
    goal: 'pet', cls: 5, cfgAffixes: CFG2, dash: convDash,
    stance: 'harmony', harmonyMax: 300, harmonyExp: 1,
  });
  const amuRow = amuB.rows.find((r) => r.slot === 'amulet');
  ok(amuRow.chosen.id === 211, 'v5 друид: уроновый амулет выигрывает у бронированного с тем же тиром');
  ok(amuB.defenseFactor === 0, 'v10 meta: фактор брони друида 0');
}
{
  const eqOldWep = item(300, 'OldWand', 'main_hand', 4, 20, []);
  const elWep = item(301, 'EarthenWand', 'main_hand', 4, 20, [aff('Earthen', 60, 60)]);
  const powWep = item(302, 'PowerWand', 'main_hand', 4, 20, [aff('of Power', 25, 25)]);
  const elBase = {
    equipped: [eqOldWep], inventory: [elWep, powWep],
    goal: 'attack', cfgAffixes: CFG2, stance: 'harmony', harmonyMax: 300, harmonyExp: 1,
  };
  let elB = E.bestBuild({ ...elBase, cls: 5, dash: { ...convDash, elementalConversions: [] }, petElement: 'nature' });
  ok(elB.rows.find((r) => r.slot === 'main_hand').chosen.id === 302,
    'v5 друид не играет стихиями: прямой % атаки лучше чужой конверсии в землю');
  ok(Math.abs(elB.elementalFactor - .21) < 1e-9, 'v5 фактор стихий друида без конверсий: 0.6×0.35=0.21');
  elB = E.bestBuild({ ...elBase, cls: 5, dash: { ...convDash, elementalConversions: [{ element: 'earth' }] }, petElement: 'earth' });
  ok(elB.rows.find((r) => r.slot === 'main_hand').chosen.id === 301,
    'v5 стихия в элемент питомца и персонаж ею играет: конверсия выигрывает');
  const mageDash = { ...convDash }; delete mageDash.elementalConversions;
  elB = E.bestBuild({ ...elBase, cls: 3, dash: mageDash, petElement: 'earth' });
  ok(elB.rows.find((r) => r.slot === 'main_hand').chosen.id === 301 && elB.elementalFactor === 1,
    'v5 маг: стихии в полный фактор 1.0');
}

/* --- v6: полный учёт факторов и план аффиксов --- */
ok(E.weightOf('focus_damage', 'attack', 1) === .45 && E.weightOf('area_damage', 'attack', 1) === .45
  && E.weightOf('extra_kill_chance', 'attack', 1) === .8 && E.weightOf('block_chance', 'retaliation', 1) === 1,
  'v6 веса: focus/area → boss_damage, extra_kill → double_hit, block → retaliation');
ok(E.skillScenarios({ clsEntry: DRUID_FX, skillLimits: LIM_FX, dashConv: 0, currentRanks: {} }).convPerAllSkill === 7,
  'v6 +1 все навыки даёт друиду +7% к конверсии (3+4)');
{
  const dormItem = item(410, 'DormantChest', 'chest', 4, 20, [{ name: 'of Pet Damage', value: 100, range_max: 100, dormant: true }]);
  const scCtxBase = { goal: 'pet', cls: 5, cfgByName: E.cfgAffixIndex(CFG) };
  ok(E.scoreItem(dormItem, { ...scCtxBase, dormantScale: 1 }).total
    > E.scoreItem(dormItem, scCtxBase).total,
    'v6 dormant-аффикс в потенциале (после прокачки) ценится выше текущего ×0.25');
}
{
  /* кандидат с all_skills сдвигает конверсию сценариев: при перегибе Гармонии он проигрывает плоскому */
  const heavyDash = { ...convDash, attackDamage: { min: 4000, max: 4000 } };
  const petChest3 = item(420, 'PetChest3', 'chest', 4, 20, [aff('of Pet Damage', 30, 30)]);
  const allskChest = { ...item(421, 'AllSkillsChest', 'chest', 4, 20, []), implicit_bonus: { type: 'all_skills', value: 2 } };
  const asInput = {
    equipped: [eqWand, item(419, 'OldChest2', 'chest', 4, 20, [])],
    inventory: [allskChest, petChest3],
    goal: 'pet', cls: 5, cfgAffixes: CFG, dash: heavyDash,
    stance: 'harmony', harmonyMax: 300, harmonyExp: 1,
  };
  let asB = E.bestBuild(asInput);
  ok(asB.rows.find((r) => r.slot === 'chest').chosen.id === 420,
    'v6 без сценариев: пет-предмет лучше all_skills-нагрудника');
  asB = E.bestBuild({ ...asInput, clsEntry: DRUID_FX, skillLimits: LIM_FX, skillRanks: {} });
  ok(asB.rows.find((r) => r.slot === 'chest').chosen.id === 421,
    'v6 all_skills кандидата сдвигает конверсию сценариев (+14%) и выигрывает');
}
{
  const fxItem = {
    ...item(430, 'CraftChest', 'chest', 4, 100, [
      { name: 'of the Fortress', value: 30, range_max: 30, roll_quality: 1, slot_index: 0 },
      { name: 'of Pet Damage', value: 20, range_max: 20, roll_quality: 1, slot_index: 2 },
    ]),
    affix_slots: 5, affix_slots_filled: 3,
    drop_bonus_type: 'prosperous', drop_bonus_value: 22.4, drop_bonus_tier: 5,
  };
  const plan = E.affixPlan({
    items: [fxItem], goal: 'pet', cls: 5, stance: 'harmony', cfgAffixes: CFG2,
    forge: {
      forge: { fill_costs: { '4': { material: 'legendary-essence', quantity: 1, gold: 225000 } } },
      itemization: { drop_bonus_retype: { costs: { '5': 600000 }, level_scaling: .25, level_step: 25 }, drop_bonuses: {} },
    },
    gildedDrops: null, matsHave: { 'legendary-essence': 1 }, goldHave: 10000000,
  });
  const fills = plan.filter((p) => p.kind === 'fill');
  ok(fills.length === 2 && fills[0].wantBucket === 'crit_chance' && fills[0].affordable === true,
    'v6 план аффиксов: 2 пустых слота → crit (пет уже есть), эссенция+золото по карману');
  ok(plan.some((p) => p.kind === 'reroll' && p.bucket === 'defense_pct'),
    'v6 план аффиксов: слабый для друида defense-аффикс помечен на перековку');
  const rt = plan.find((p) => p.kind === 'retype');
  ok(rt && rt.fromType === 'prosperous' && rt.toType === 'companions' && rt.gold === 1200000 && rt.affordable === true,
    'v6 план аффиксов: золото-дроп ретайпится в питомца за 600k×(1+0.25×4)=1.2M');
}

/* --- v7: позолота учитывается и видна; сильный предмет не срезается префильтром --- */
ok(E.gildOf({ gild_level: 3 }).label === 'Mythic' && E.gildOf({ gild_level: 2 }).label === 'Radiant'
  && E.gildOf({ gild_level: 1 }).label === 'Gilded' && E.gildOf({}) === null,
  'v7 метки позолоты: 1 Gilded / 2 Radiant / 3 Mythic');
{
  const scCtxG = { goal: 'attack', cls: 1, cfgByName: E.cfgAffixIndex(CFG) };
  const plainDrop = { ...item(440, 'DropChest', 'chest', 4, 20, []), drop_bonus_type: 'fierce', drop_bonus_value: 40, drop_bonus_tier: 9 };
  const gildDrop = { ...plainDrop, gild_level: 3 };
  ok(E.scoreItem(gildDrop, scCtxG).total > E.scoreItem(plainDrop, scCtxG).total,
    'v7 быстрый скор видит мифическую позолоту (раньше — нет)');
}
{
  const plainChest = item(441, 'PlainChest2', 'chest', 4, 20, [aff('of Pet Damage', 8, 8)]);
  const gildChest = { ...item(442, 'MythicChest', 'chest', 4, 20, [aff('of Pet Damage', 8, 8)]), drop_bonus_type: 'fierce', drop_bonus_value: 40, drop_bonus_tier: 9, gild_level: 3 };
  const gB = E.bestBuild({
    equipped: [eqWand, item(443, 'OldChest3', 'chest', 4, 20, [])],
    inventory: [plainChest, gildChest],
    goal: 'pet', cls: 5, cfgAffixes: CFG, dash: convDash,
    stance: 'harmony', harmonyMax: 300, harmonyExp: 1,
  });
  const gRow = gB.rows.find((r) => r.slot === 'chest');
  ok(gRow.chosen.id === 442 && gRow.chosen.gild && gRow.chosen.gild.label === 'Mythic'
    && gRow.chosen.dropBonusType === 'fierce',
    'v7 объектив выбирает мифический предмет с бонусом атаки и прокидывает метку в строку');
}
{
  /* 7 пустых высокотирных оружий не должны вытеснять сильное низкотирное из префильтра */
  const empties = Array.from({ length: 7 }, (_, i) => item(450 + i, 'Empty' + i, 'main_hand', 6, 50, []));
  const strong = { ...item(460, 'StrongStick', 'main_hand', 3, 30, []), implicit_bonus: { type: 'physical_damage', value: 2000 } };
  const truceDash = { ...convDash };
  const pB = E.bestBuild({
    equipped: [item(461, 'OldStick', 'main_hand', 3, 30, [])],
    inventory: [...empties, strong],
    goal: 'attack', cls: 1, cfgAffixes: CFG, dash: truceDash,
    stance: 'aggressive', harmonyMax: 300, harmonyExp: 1,
  });
  ok(pB.rows.find((r) => r.slot === 'main_hand').chosen.id === 460,
    'v7 префильтр оружия: сильный предмет не срезается семью пустыми высокотирными');
}

/* --- v8: уникальные статы предметов и кольца без круговорота --- */
{
  const belt = { name: 'Scholar Belt', slot: 'belt', implicit_bonus: { type: 'all_attributes', value: 100 } };
  const bt = E.totalsOf([belt], { baseTotals: {} });
  ok(bt.attack_percent === 113 && bt.pet_damage === 15,
    'v8 Scholar Belt: all_attributes 100 → сила/ловкость/интеллект дают +113% атаки и +15% питомца');
  const diademC = E.contributionsOf({ name: 'Sage Diadem', slot: 'head', implicit_bonus: { type: 'defense', value: 50 }, secondary_implicit_bonus: { type: 'helm_all_skills', value: 1 } }, { cfgByName: {} });
  ok(diademC.all_skills === 1, 'v8 Sage Diadem: helm_all_skills сводится к all_skills');
  const cuirassC = E.contributionsOf({ name: 'Harmonic Cuirass', slot: 'chest', implicit_bonus: { type: 'defense', value: 50 }, secondary_implicit_bonus: { type: 'attack_pet_damage', value: 2 } }, { cfgByName: {} });
  ok(cuirassC.attack_percent === 2 && cuirassC.pet_damage === 2,
    'v8 Harmonic Cuirass: attack_pet_damage делится в атаку и питомца');
  const advC = E.contributionsOf({ name: 'Adventurer Ring', slot: 'ring', implicit_bonus: { type: 'strength_dexterity', value: 50 } }, { cfgByName: {} });
  ok(advC.strength === 50 && advC.dexterity === 50, 'v8 Adventurer: strength_dexterity делится в силу и ловкость');
}
{
  const CLDATA = require('../www/data/classes.json');
  const diadem = { ...item(500, 'Sage Diadem', 'head', 4, 20, []), implicit_bonus: { type: 'defense', value: 50 }, secondary_implicit_bonus: { type: 'helm_all_skills', value: 1 } };
  const beast = item(501, 'Beast Helm', 'head', 4, 20, [aff('of Pet Damage', 30, 30)]);
  const dB = E.bestBuild({
    equipped: [eqWand, diadem], inventory: [beast],
    goal: 'pet', cls: 5, cfgAffixes: CFG, dash: convDash,
    stance: 'harmony', harmonyMax: 300, harmonyExp: 1,
    clsEntry: CLDATA.classes.druid, skillLimits: CLDATA.limits, skillRanks: {},
  });
  ok(dB.rows.find((r) => r.slot === 'head').chosen.id === 500,
    'v8 Диадема удерживает слот против шлема с +30% питомца: +1 ко всем навыкам дороже');
}
{
  const ringA = item(600, 'RingA', 'ring', 4, 20, [aff('of Pet Damage', 8, 8)]);
  const ringACopy = item(600, 'RingA copy', 'ring', 4, 20, [aff('of Pet Damage', 100, 100)]);
  const ringB = item(601, 'RingB', 'ring', 4, 20, [aff('of Pet Damage', 30, 30)]);
  const rB = E.bestBuild({ equipped: [ringA], inventory: [ringACopy, ringB], goal: 'pet', cls: 5, cfgAffixes: CFG });
  const ids = rB.rows.filter((r) => r.slot === 'ring' && r.chosen).map((r) => r.chosen.id);
  ok(ids.length === 2 && ids[0] !== ids[1] && ids.includes(600) && ids.includes(601),
    'v8 кольца: дубль предмета по id не выбирается дважды (нет круговорота)');
}
{
  const sub1 = { ...item(610, 'RingSub1', 'ring', 4, 20, [aff('of Pet Damage', 8, 8)]), equipped_sub_slot: 1 };
  const sub2 = { ...item(611, 'RingSub2', 'ring', 4, 20, [aff('of Pet Damage', 9, 9)]), equipped_sub_slot: 2 };
  const sB = E.bestBuild({ equipped: [sub1, sub2], inventory: [], goal: 'pet', cls: 5, cfgAffixes: CFG });
  const sRows = sB.rows.filter((r) => r.slot === 'ring');
  ok(sRows[0].current && sRows[0].current.id === 610 && sRows[1].current && sRows[1].current.id === 611,
    'v8 строки колец привязаны к equipped_sub_slot, а не к порядку скора');
}

/* --- v9: потеря all_skills кандидатом не сокращается в эталоне --- */
{
  const CLDATA9 = require('../www/data/classes.json');
  const diadem9 = { ...item(500, 'Sage Diadem', 'head', 6, 100, [aff('of Pet Damage', 15, 15), aff('of Crit Damage', 12, 12)]), implicit_bonus: { type: 'defense', value: 150 }, secondary_implicit_bonus: { type: 'helm_all_skills', value: 1 }, drop_bonus_type: 'devastating', drop_bonus_value: 3.47, drop_bonus_tier: 4 };
  const beast9 = { ...item(501, 'Beast Crown', 'head', 3, 105, [aff('of Pet Damage', 80, 80), aff('of Crit Damage', 80, 80)]), implicit_bonus: { type: 'defense', value: 90 }, drop_bonus_type: 'brutal', drop_bonus_value: 7.36, drop_bonus_tier: 4, gild_level: 2 };
  const dash9 = { ...convDash, level: 70, criticalStrikeChance: 20, criticalDamage: 150, attackDamageBreakdown: { weapon: { max: 500 }, baseMin: 500, baseMax: 500, multiplicative: [] }, bonusStats: { petDamagePercent: 200, petDamageFinalAvg: 1000, combatStance: 'harmony', petDamageFlatBreakdown: [{ key: 'tree', amount: 100 }] } };
  const b9 = E.bestBuild({
    equipped: [eqWand, diadem9], inventory: [beast9],
    goal: 'pet', cls: 5, cfgAffixes: CFG, dash: dash9,
    stance: 'harmony', harmonyMax: 300, harmonyExp: 1,
    clsEntry: CLDATA9.classes.druid, skillLimits: CLDATA9.limits, skillRanks: {},
  });
  ok(b9.rows.find((r) => r.slot === 'head').chosen.id === 500,
    'v9 Diadem удерживает слот: потеря +1 ко всем навыкам бьёт по эталону в полную силу');
}

/* --- v10: броня друида = 0; урон амулета (атака/питомец/возмездие) переключается бесплатно --- */
{
  const CFG3 = [...CFG2, { name: 'of Thorns', stat: 'thorns_damage', type: 'suffix', base_max: 40, applicable_to: ['amulet', 'ring', 'belt'] }];
  const byName3 = E.cfgAffixIndex(CFG3);
  const impDex = { type: 'dexterity', value: 40 };
  const armored10 = { ...item(600, 'ArmoredAmulet', 'amulet', 5, 50, [aff('of the Fortress', 30, 30), aff('of Warding', 10, 10)]), implicit_bonus: impDex, drop_bonus_type: 'armored', drop_bonus_value: 40, drop_bonus_tier: 4 };
  const pet10 = { ...item(601, 'PetAmulet', 'amulet', 5, 50, [aff('of Pet Damage', 12, 12)]), implicit_bonus: impDex, drop_bonus_type: 'companions', drop_bonus_value: 25, drop_bonus_tier: 4 };
  const atk10 = { ...item(602, 'AtkAmulet', 'amulet', 5, 50, [aff('of Power', 25, 25)]), implicit_bonus: impDex, drop_bonus_type: 'fierce', drop_bonus_value: 20, drop_bonus_tier: 4 };
  const ret10 = { ...item(603, 'RetAmulet', 'amulet', 5, 50, [aff('of Thorns', 30, 30)]), implicit_bonus: impDex, drop_bonus_type: 'thorned', drop_bonus_value: 18, drop_bonus_tier: 4 };
  const ctxPet10 = { goal: 'pet', cls: 5, cfgByName: byName3, stance: 'harmony' };
  /* пулинг амулета: сумма трёх уронов уходит в лучший бакет под цель */
  const cAtk = E.contributionsOf(atk10, ctxPet10);
  ok(cAtk.attack_percent == null && cAtk.pet_damage === 45, 'v10 амулет fierce+Power: под цель pet атака пулится в питомца (25+20)');
  const cRet = E.contributionsOf(ret10, ctxPet10);
  ok(cRet.retaliation == null && cRet.pet_damage === 48, 'v10 амулет thorned+Thorns: под цель pet возмездие пулится в питомца (30+18)');
  const cRetB = E.contributionsOf(ret10, { goal: 'pet', cls: 5, cfgByName: byName3, stance: 'bulwark' });
  ok(cRetB.retaliation === 48 && cRetB.pet_damage == null, 'v10 стойка Бастион: урон амулета пулится в возмездие');
  const ringAtk = { ...item(604, 'AtkRing', 'ring', 5, 50, [aff('of Power', 25, 25)]) };
  ok(E.contributionsOf(ringAtk, ctxPet10).attack_percent === 25, 'v10 пулинг только амулета: у кольца атака остаётся атакой');
  /* броня друида в скоре — ноль */
  const scArm = E.scoreItem(armored10, ctxPet10);
  ok((scArm.byBucket.defense_pct || 0) === 0 && (scArm.byBucket.defense_flat || 0) === 0, 'v10 скор: бронированный амулет у друида не получает очков за броню');
  const scWar = E.scoreItem(armored10, { goal: 'retaliation', cls: 1, cfgByName: byName3, stance: 'bulwark' });
  ok((scWar.byBucket.defense_pct || 0) > 0, 'v10 скор: воин в Бастионе очки за броню получает');
  /* выбор набора: равные амулеты — уроновые бьют бронированный, возмездие тоже */
  const base10 = {
    equipped: [eqWand, item(609, 'OldAmulet', 'amulet', 5, 50, [])], goal: 'pet', cls: 5,
    cfgAffixes: CFG3, stance: 'harmony', harmonyMax: 300, harmonyExp: 1, dash: convDash,
  };
  const bPet10 = E.bestBuild({ ...base10, inventory: [armored10, pet10] });
  ok(bPet10.rows.find((r) => r.slot === 'amulet').chosen.id === 601, 'v10 друид: питомец-амулет выигрывает у бронированного');
  const bRet10 = E.bestBuild({ ...base10, inventory: [armored10, ret10] });
  ok(bRet10.rows.find((r) => r.slot === 'amulet').chosen.id === 603, 'v10 друид: амулет возмездия (переключаемый) выигрывает у бронированного');
  const bAtk10 = E.bestBuild({ ...base10, inventory: [armored10, atk10] });
  ok(bAtk10.rows.find((r) => r.slot === 'amulet').chosen.id === 602, 'v10 друид: амулет атаки (переключаемый) выигрывает у бронированного');
}

/* --- v11: пара колец раскладывается по под-слотам (нет вечного «надеть» и свап-круга) --- */
{
  const ringA11 = { ...item(700, 'RingA', 'ring', 4, 100, [aff('of Pet Damage', 30, 30)]), equipped_sub_slot: '2' };
  const ringB11 = { ...item(701, 'RingB', 'ring', 4, 100, [aff('of Pet Damage', 10, 10)]), equipped_sub_slot: '1' };
  const ringC11 = item(702, 'RingC', 'ring', 4, 100, [aff('of Pet Damage', 50, 50)]);
  const base11 = { goal: 'pet', cls: 5, cfgAffixes: CFG, dash: convDash, stance: 'harmony', harmonyMax: 300, harmonyExp: 1 };
  /* оптимальная пара уже надета, но в обратных пальцах: обе строки «уже надето» */
  const b11a = E.bestBuild({ ...base11, equipped: [eqWand, ringA11, ringB11], inventory: [] });
  const rows11a = b11a.rows.filter((r) => r.slot === 'ring');
  ok(rows11a[0].verdict === 'already' && rows11a[1].verdict === 'already' && rows11a[0].delta === 0 && rows11a[1].delta === 0,
    'v11 кольца: оптимальная пара в «обратных» пальцах не показывает вечное «надеть»');
  /* лучшее кольцо из сумки: уходит в под-слот 1, надетое сильное кольцо остаётся уже надетым */
  const b11b = E.bestBuild({ ...base11, equipped: [eqWand, ringA11, ringB11], inventory: [ringC11] });
  const rows11b = b11b.rows.filter((r) => r.slot === 'ring');
  ok(rows11b[0].verdict === 'equip' && rows11b[0].chosen.id === 702 && rows11b[0].slotIndex === 1
    && rows11b[1].verdict === 'already' && rows11b[1].chosen.id === 700,
    'v11 кольца: новое кольцо — в свободный под-слот, надетое не гоняется по пальцам');
  /* надето одно кольцо (во 2-м пальце): сумка заполняет 1-й, надетое — уже надето */
  const b11c = E.bestBuild({ ...base11, equipped: [eqWand, ringA11], inventory: [ringB11] });
  const rows11c = b11c.rows.filter((r) => r.slot === 'ring');
  ok(rows11c[0].verdict === 'equip-empty' && rows11c[0].chosen.id === 701
    && rows11c[1].verdict === 'already' && rows11c[1].chosen.id === 700,
    'v11 кольца: одно надетое кольцо не пересортировывается, второе — в пустой палец');
}

console.log(`OK: ${n} проверок автоподбора пройдено`);
