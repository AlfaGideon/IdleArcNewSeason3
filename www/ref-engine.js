/* Справочники Фазы 3 (C9–C10): достижения и ежедневные задания из конфига игры.
   Чистые функции поверх www/data/systems.json (достижения утончены build-data
   до ru/en). Прогресс достижений API не отдаёт — это справочник, не живой чек-лист.
   Ежедневки: цель = ceil(base + coef×ML) с капом cap (ключи tiers в конфиге);
   награда рубинами — скобка по ML из rewards.rubies; слоты: 3 базовых +
   4-й с ML50, 5-й с ML100 (ключи slots в конфиге). */
(function (global) {
  'use strict';
  const num = (v, d) => (v == null || isNaN(+v)) ? d : +v;

  function pointsFor(sy, rarity) {
    const t = (((sy || {}).achievement_points || {}).points_by_rarity) || {};
    return +t[rarity] || 0;
  }

  /* Группы достижений по категориям; totalPoints — очков за все тиры всех достижений категории. */
  function achievementGroups(sy) {
    const defs = (((sy || {}).achievements || {}).definitions) || [];
    const byCat = new Map();
    for (const d of defs) {
      if (!byCat.has(d.category)) byCat.set(d.category, []);
      byCat.get(d.category).push({
        slug: d.slug, rarity: d.rarity, metric: d.metric,
        name: d.names || {}, desc: d.descriptions || {},
        tiers: d.tiers || [],
        maxTierPoints: (d.tiers || []).reduce((s, t) => s + pointsFor(sy, t.rarity), 0),
      });
    }
    return [...byCat.entries()].map(([category, items]) => ({
      category, items,
      totalPoints: items.reduce((s, i) => s + i.maxTierPoints, 0),
    }));
  }

  /* Рубины за ежедневку на ML: скобка rewards.rubies с наибольшим min_ml ≤ ML. */
  function rubyBracket(sy, ml) {
    const list = ((((sy || {}).daily_missions || {}).rewards || {}).rubies) || [];
    const sorted = [...list].sort((a, b) => (+b.min_ml || 0) - (+a.min_ml || 0));
    return sorted.find((b) => ml >= (+b.min_ml || 0)) || sorted[sorted.length - 1] || null;
  }

  function slotsAt(sy, ml) {
    const slots = (((sy || {}).daily_missions || {}).slots) || {};
    // Ключи конфига: {"1":1,"2":1,"3":1,"4":50,"5":100} — слоты сверх третьего открываются на ML 50/100.
    const extra = [+slots['4'] || 50, +slots['5'] || 100].filter((need) => ml >= need).length;
    return 3 + extra;
  }

  /* Снапшот ежедневок под конкретный ML игрока. */
  function dailyAt(sy, mlIn) {
    const dm = (sy || {}).daily_missions || {};
    const ml = Math.max(1, Math.round(num(mlIn, 1)));
    const tiers = [...Object.keys(dm.tiers || {})].sort().map((k) => ({
      tier: +k, key: dm.tiers[k].key, unlockMl: dm.tiers[k].unlock_ml,
      unlocked: ml >= (+dm.tiers[k].unlock_ml || 0),
    }));
    const families = Object.entries(dm.families || {}).map(([slug, f]) => {
      const targets = {};
      for (const [tk, tv] of Object.entries(f.tiers || {})) {
        let v = Math.ceil((+tv.base || 0) + (+tv.coef || 0) * ml);
        if (tv.cap != null) v = Math.min(v, +tv.cap);
        targets[+tk] = v;
      }
      return { slug, objective: f.objective, availability: f.availability, unlockMl: +f.unlock_ml || 1, unlocked: ml >= (+f.unlock_ml || 1), targets };
    });
    const bracket = rubyBracket(sy, ml);
    const rw = dm.rewards || {};
    return {
      ml, tiers, families, slots: slotsAt(sy, ml),
      rubies: bracket ? bracket.by_tier : {},
      arcstone: rw.arcstone || {}, petEggs: rw.pet_eggs || {},
      instant: dm.instant_finish_cost || {},
      reroll: dm.reroll || {},
    };
  }

  /* Событийные баффы и текущая тема (event_theme). */
  function eventInfo(sy) {
    const ev = (sy || {}).events || {};
    const theme = (sy || {}).event_theme || {};
    return {
      buffTypes: ev.buff_types || [],
      minPct: ev.buff_min_pct, maxPct: ev.buff_max_pct,
      themeKey: theme.key || null,
    };
  }

  const api = { pointsFor, achievementGroups, rubyBracket, slotsAt, dailyAt, eventInfo };
  global.IA = global.IA || {};
  global.IA.ref = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
