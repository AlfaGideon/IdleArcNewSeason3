/* Движок кузницы-«корзины» (B5): стоимость плана прокачки одного предмета
   и пачки предметов, баланс «есть/надо» против живого хранилища.
   Чистые функции поверх www/data/forge.json (снапшот конфига игры).
   Модель шагов — как в существующем экране Кузницы:
   - уровень внутри тира: золото из level_upgrade_costs[1..6], дальше —
     база уровня 6 × (1+level_cost_growth_rate) за каждый уровень;
     материалы — monster_material_requirements.tier_overrides[tier][lvl],
     фолбэк — фрагмент тира × fragment_cost_multipliers;
   - повышение тира: золото tier_upgrade_costs[tier] + эссенция
     tier_upgrade_materials[tier] + монстр-материалы tier_upgrades[tier];
     после тир-апа уровень внутри тира начинается с 1;
   - awaken: золото fixed_prices.awaken, рост awaken_growth после шага
     `from`; материалы awaken_overrides[step], шаги 1..30. */
(function (global) {
  'use strict';
  const MAX_TIER = 6, MAX_AWAKEN = 30;
  const num = (v, d) => (v == null || isNaN(+v)) ? d : +v;

  function maxLevel(fg, tier) {
    const t = (((fg || {}).itemization || {}).tiers || {})[String(tier)];
    return (+(t && t.max_level)) || 30;
  }

  /* Золото шага уровня lvl → lvl+1 (lvl — уровень внутри тира). */
  function levelStepGold(fg, lvl) {
    const it = (fg || {}).itemization || {};
    const table = it.level_upgrade_costs || {};
    const growth = +it.level_cost_growth_rate || 0;
    const base = +(table[String(Math.min(lvl, 6))]) || +(table['6']) || 0;
    return Math.round(base * Math.pow(1 + growth, Math.max(0, lvl - 6)));
  }

  /* Материалы шага уровня lvl → lvl+1 в тире tier: {slug: qty}. */
  function levelStepMats(fg, tier, lvl) {
    const it = (fg || {}).itemization || {};
    const ov = ((((it.monster_material_requirements || {}).tier_overrides || {})[String(tier)] || {}))[String(lvl)];
    if (ov) return { ...ov };
    const frag = (it.level_upgrade_materials || {})[String(tier)];
    const mult = (it.fragment_cost_multipliers || {})[String(tier)] ?? 1;
    return frag ? { [frag]: +mult } : {};
  }

  /* Стоимость повышения тира tier → tier+1: золото + эссенция + монстр-материалы. */
  function tierStepCost(fg, tier) {
    const it = (fg || {}).itemization || {};
    const mats = {};
    const ess = (it.tier_upgrade_materials || {})[String(tier)];
    if (ess && ess.slug) mats[ess.slug] = (mats[ess.slug] || 0) + (+ess.quantity || 0);
    const mon = ((it.monster_material_requirements || {}).tier_upgrades || {})[String(tier)];
    if (mon) for (const [s, q] of Object.entries(mon)) mats[s] = (mats[s] || 0) + (+q || 0);
    return { gold: +((it.tier_upgrade_costs || {})[String(tier)]) || 0, mats };
  }

  /* Стоимость шага awaken: step — номер шага 1..30 (из step-1 в step). */
  function awakenStepCost(fg, step) {
    const fp = (((fg || {}).gold || {}).fixed_prices || {});
    const g = fp.awaken_growth || {};
    const from = +g.from || 5, rate = +g.rate || 1;
    const gold = Math.round((+fp.awaken || 0) * (step > from ? Math.pow(rate, step - from) : 1));
    const mats = ((((fg || {}).itemization || {}).monster_material_requirements || {}).awaken_overrides || {})[String(step)] || {};
    return { gold, mats: { ...mats } };
  }

  /* Нормализация записи корзины: {tier, lvl, awaken, toTier, toLvl, toAwaken, name}. */
  function clampEntry(fg, eIn) {
    const e = { tier: 1, lvl: 1, awaken: 0, toTier: 1, toLvl: 1, toAwaken: 0, name: '', ...(eIn || {}) };
    e.name = String(e.name || '');
    e.tier = Math.min(MAX_TIER, Math.max(1, Math.round(num(e.tier, 1))));
    e.toTier = Math.min(MAX_TIER, Math.max(e.tier, Math.round(num(e.toTier, e.tier))));
    e.lvl = Math.min(maxLevel(fg, e.tier), Math.max(1, Math.round(num(e.lvl, 1))));
    e.toLvl = Math.min(maxLevel(fg, e.toTier), Math.max(1, Math.round(num(e.toLvl, e.lvl))));
    if (e.toTier === e.tier) e.toLvl = Math.max(e.toLvl, e.lvl);
    e.awaken = Math.min(MAX_AWAKEN, Math.max(0, Math.round(num(e.awaken, 0))));
    e.toAwaken = Math.min(MAX_AWAKEN, Math.max(e.awaken, Math.round(num(e.toAwaken, e.awaken))));
    return e;
  }

  /* План одного предмета: суммарное золото, материалы и счётчики шагов. */
  function itemPlan(fg, eIn) {
    const e = clampEntry(fg, eIn);
    const mats = {};
    let gold = 0;
    const steps = { levels: 0, tiers: 0, awakens: 0 };
    const addM = (m) => { for (const [s, q] of Object.entries(m || {})) mats[s] = (mats[s] || 0) + (+q || 0); };
    for (let t = e.tier; t < e.toTier; t++) {
      const c = tierStepCost(fg, t);
      gold += c.gold; addM(c.mats); steps.tiers++;
    }
    const fromLvl = e.toTier > e.tier ? 1 : e.lvl;
    for (let l = fromLvl; l < e.toLvl; l++) {
      gold += levelStepGold(fg, l);
      addM(levelStepMats(fg, e.toTier, l));
      steps.levels++;
    }
    for (let s = e.awaken + 1; s <= e.toAwaken; s++) {
      const c = awakenStepCost(fg, s);
      gold += c.gold; addM(c.mats); steps.awakens++;
    }
    return { entry: e, gold, mats, steps };
  }

  /* Итог корзины: {gold, mats, plans}. */
  function basketTotals(fg, entries) {
    const plans = (entries || []).map((e) => itemPlan(fg, e));
    const mats = {};
    let gold = 0;
    for (const p of plans) {
      gold += p.gold;
      for (const [s, q] of Object.entries(p.mats)) mats[s] = (mats[s] || 0) + q;
    }
    return { gold, mats, plans };
  }

  /* Баланс «есть/надо»: have = {gold: number|null, mats: {slug: qty}|null}. */
  function balance(totals, have) {
    const haveMats = (have && have.mats) || null;
    const rows = Object.entries(totals.mats).map(([slug, need]) => {
      const haveN = haveMats ? (+haveMats[slug] || 0) : null;
      return { slug, need, have: haveN, missing: haveN == null ? null : Math.max(0, need - haveN) };
    }).sort((a, b) => ((b.missing || 0) - (a.missing || 0)) || a.slug.localeCompare(b.slug));
    const goldHave = have && have.gold != null ? +have.gold : null;
    return {
      goldNeed: totals.gold, goldHave,
      goldMissing: goldHave == null ? null : Math.max(0, totals.gold - goldHave),
      rows,
    };
  }

  const api = {
    MAX_TIER, MAX_AWAKEN, maxLevel,
    levelStepGold, levelStepMats, tierStepCost, awakenStepCost,
    clampEntry, itemPlan, basketTotals, balance,
  };
  global.IA = global.IA || {};
  global.IA.forgePlan = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
