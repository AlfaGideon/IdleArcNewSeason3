/* Движок калькуляторов питомцев (B6): вылупление, кормление/ранги,
   XP-кривая, reforge-цепочка, compound-ранг, Evolutions-слоты.
   Чистые функции поверх www/data/systems.json (снапшот конфига игры).
   Формулы — из конфига:
   - cycle_cost (pet_growth): C(R) = 50×1.5^(R-1) half-up при R≤10,
     выше — 1922 + 38×(R−10); шаг = ceil(C/5), шагов 5 на ранг;
   - XP питомца (pet_xp): шаг уровня = coefficient × level^exponent;
   - compound→ранг (pet_growth.conversion): R = rarity_index + floor(0.85×√L);
   - reforge (pet_reforge.input_count): N питомцев редкости R → 1 на ступень выше. */
(function (global) {
  'use strict';
  const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const num = (v, d) => (v == null || isNaN(+v)) ? d : +v;

  /* Индекс редкости: из pet_growth.rarities, фолбэк — позиция в RARITIES (+1). */
  function rarityIndex(sy, key) {
    const list = (((sy || {}).pet_growth || {}).rarities) || [];
    const hit = list.find((r) => r.key === key);
    if (hit && hit.index != null) return +hit.index;
    const i = RARITIES.indexOf(key);
    return i >= 0 ? i + 1 : 1;
  }

  /* Нормализация весов в проценты с суммой 100 (округление до 1 знака). */
  function normWeights(rows) {
    const tot = rows.reduce((s, r) => s + (+r.weight || 0), 0) || 1;
    return rows.map((r) => ({ rarity: r.rarity, pct: Math.round(1000 * (+r.weight || 0) / tot) / 10 }));
  }

  /* Таблицы вылупления: классические яйца (pet_rarity_odds) и Evolutions (pet_growth.hatch). */
  function hatchTables(sy) {
    const out = [];
    const ro = (sy || {}).pet_rarity_odds || {};
    if (Array.isArray(ro.rarities) && ro.rarities.length) {
      out.push({
        id: 'eggs', rows: normWeights(ro.rarities),
        pity: ro.pity || {}, unlockAfterEggs: ro.unlock_after_eggs || {},
      });
    }
    const gh = (((sy || {}).pet_growth || {}).hatch) || {};
    if (gh.weights) {
      const rows = normWeights(Object.entries(gh.weights).map(([rarity, weight]) => ({ rarity, weight })));
      out.push({ id: 'evolutions', rows, pity: gh.pity || {}, unlockAfterEggs: {} });
    }
    return out;
  }

  /* Стоимость цикла ранга R в эссенции (полный ранг = 5 шагов). */
  function cycleCost(sy, rank) {
    const cc = ((sy || {}).pet_growth || {}).cycle_cost || {};
    const base = +cc.base || 50;
    const growth = +cc.growth_to_rank_10 || 1.5;
    const switchRank = +cc.growth_switch_rank || 10;
    const costAtSwitch = +cc.cost_at_switch_rank || 1922;
    const added = +cc.added_per_rank_after_rank_10 || 38;
    const R = Math.max(1, Math.round(num(rank, 1)));
    if (R <= switchRank) return Math.round(base * Math.pow(growth, R - 1));
    return costAtSwitch + added * (R - switchRank);
  }
  function stepCost(sy, rank) {
    const steps = +((((sy || {}).pet_growth || {}).cycle_cost || {}).steps) || 5;
    return Math.ceil(cycleCost(sy, rank) / steps);
  }
  /* Эссенция на прокачку с ранга fromRank до toRank (сумма полных циклов). */
  function essenceForRanks(sy, fromRank, toRank) {
    const a = Math.max(1, Math.round(num(fromRank, 1)));
    const b = Math.max(a, Math.round(num(toRank, a)));
    let total = 0;
    for (let r = a; r < b; r++) total += cycleCost(sy, r);
    return total;
  }

  /* XP шага уровня питомца level → level+1 и суммарно на диапазоне. */
  function xpStep(sy, level) {
    const curve = (((sy || {}).pet_xp || {}).curve) || {};
    const c = +curve.coefficient, e = +curve.exponent;
    if (!(c > 0) || !(e >= 0)) return null;
    const L = Math.max(1, Math.round(num(level, 1)));
    return Math.round(c * Math.pow(L, e));
  }
  function xpBetween(sy, fromLevel, toLevel) {
    const a = Math.max(1, Math.round(num(fromLevel, 1)));
    const b = Math.max(a, Math.round(num(toLevel, a)));
    if (xpStep(sy, a) == null) return null;
    let total = 0;
    for (let l = a; l < b; l++) total += xpStep(sy, l);
    return total;
  }

  /* Минимальный compound-уровень для ранга targetRank при редкости rarity:
     R = index + floor(0.85×√L) ≥ targetRank. null, если уже стартовый ранг выше. */
  function minCompoundLevel(sy, rarity, targetRank) {
    const need = Math.round(num(targetRank, 1)) - rarityIndex(sy, rarity);
    if (need <= 0) return 0;
    let L = 1;
    while (Math.floor(0.85 * Math.sqrt(L)) < need) L++;
    return L;
  }
  function compoundCap(sy, rarity) {
    const caps = (((sy || {}).pet_compound || {}).max_compound_level_by_rarity) || {};
    return caps[rarity] != null ? +caps[rarity] : null;
  }
  function compoundPoints(sy) {
    return (((sy || {}).pet_compound || {}).rarity_points) || null;
  }

  /* Reforge-цепочка: сколько питомцев каждой редкости нужно, чтобы получить
     count питомцев редкости toRarity, начиная с fromRarity (3:1 на ступень). */
  function reforgePlan(sy, fromRarity, toRarity, count) {
    const input = +((((sy || {}).pet_reforge || {}).input_count)) || 3;
    const a = RARITIES.indexOf(fromRarity), b = RARITIES.indexOf(toRarity);
    const n = Math.max(1, Math.round(num(count, 1)));
    if (a < 0 || b < a) return null;
    const need = {};
    need[RARITIES[b]] = n;
    for (let i = b - 1; i >= a; i--) need[RARITIES[i]] = need[RARITIES[i + 1]] * input;
    return { input, need, fromRarity, toRarity, count: n };
  }

  /* Evolutions: цена слотов команды в рубинах (pet_evolve). */
  function evolveInfo(sy) {
    const ev = (sy || {}).pet_evolve || {};
    return {
      enabled: ev.enabled !== false,
      defaultSlots: +ev.default_slots || 2,
      maxSlots: +ev.max_slots || 4,
      slotCosts: { 3: +ev.ruby_cost || 0, 4: +ev.ruby_cost_second || 0 },
      levelGate: +ev.level_gate || 0,
      addAffixCost: +ev.add_affix_cost || 0,
      rerollAffixCost: +ev.reroll_affix_cost || 0,
      allSkillsUpgradeCost: +ev.all_skills_upgrade_cost || 0,
      levelCostDivisor: +ev.level_cost_divisor || 0,
    };
  }
  function slotsCost(sy, fromSlots, toSlots) {
    const info = evolveInfo(sy);
    const a = Math.min(info.maxSlots, Math.max(info.defaultSlots, Math.round(num(fromSlots, info.defaultSlots))));
    const b = Math.min(info.maxSlots, Math.max(a, Math.round(num(toSlots, a))));
    let total = 0;
    for (let s = a + 1; s <= b; s++) total += info.slotCosts[s] || 0;
    return total;
  }

  /* Эссенция за релиз по редкости вылупления (pet_growth.essence.release_yield). */
  function releaseYield(sy) {
    return (((sy || {}).pet_growth || {}).essence || {}).release_yield || null;
  }

  const api = {
    RARITIES, rarityIndex, hatchTables,
    cycleCost, stepCost, essenceForRanks,
    xpStep, xpBetween,
    minCompoundLevel, compoundCap, compoundPoints,
    reforgePlan, evolveInfo, slotsCost, releaseYield,
  };
  global.IA = global.IA || {};
  global.IA.petCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
