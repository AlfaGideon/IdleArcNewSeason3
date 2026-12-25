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

  /* ---- C11–C12: башня / рейды / starbreaker / arcstone / факел / сеты ---- */

  /* Вехи arcstone-подъёма (arcstone_ascent): текущий тир по балансу и следующая веха. */
  function ascentAt(sy, arcstone) {
    const asc = (sy || {}).arcstone_ascent || {};
    const tiers = [...(asc.tiers || [])].sort((a, b) => (a.threshold || 0) - (b.threshold || 0));
    const bal = Math.max(0, +arcstone || 0);
    let cur = null;
    for (const t of tiers) if (bal >= (t.threshold || 0)) cur = t;
    const next = tiers.find((t) => (t.threshold || 0) > bal) || null;
    return {
      balance: bal, tiers,
      current: cur,
      next,
      toNext: next ? (next.threshold || 0) - bal : 0,
      carryoverPct: asc.carryover_pct, resetUtc: asc.reset_utc_time || null,
      milestones: (sy || {}).arcstone_milestones || [],
    };
  }

  /* Рубины за этаж башни: ruby_base + 1 за каждые ruby_floors_per_increment этажей, с капом. */
  function towerRubiesAt(sy, floor) {
    const r = ((((sy || {}).tower || {}).rewards) || {});
    const f = Math.max(0, Math.floor(+floor || 0));
    const raw = (+r.ruby_base || 1) + Math.floor(f / (+r.ruby_floors_per_increment || 10));
    return r.ruby_per_floor_cap ? Math.min(raw, +r.ruby_per_floor_cap) : raw;
  }

  function towerInfo(sy) {
    const tw = (sy || {}).tower || {};
    const r = tw.rewards || {};
    return {
      enabled: !!tw.enabled, unlockLevel: tw.unlock_level,
      fightSec: tw.fight_duration, deathCdMin: tw.death_cooldown_minutes,
      skipCost: tw.skip_cooldown_cost,
      itemChance: r.item_chance,
      milestoneEvery: tw.reward_milestone_interval,
      weaknesses: tw.weakness_rotation || [],
      rubiesAt: (floor) => towerRubiesAt(sy, floor),
      milestone: r.milestone || {},
    };
  }

  function raidInfo(sy) {
    const rd = (sy || {}).raids || {};
    return {
      enabled: !!rd.enabled, perDay: rd.limit_per_day,
      minMembers: rd.min_members, maxMembers: rd.max_members,
      strikeSec: rd.strike_seconds,
      tiers: Object.entries(rd.tiers || {}).map(([tier, mult]) => ({ tier: +tier, mult: +mult })),
      banners: Object.values(rd.banners || {}).map((b) => ({ key: b.key, mults: b.mults || {} })),
      formations: (((rd.formations || {}).table) || []).length,
      fullParty: rd.full_party || null,
    };
  }

  function starbreakerInfo(sy) {
    const sb = (sy || {}).starbreaker || {};
    return {
      enabled: !!sb.enabled, levelGate: sb.level_gate,
      parts: (sb.parts || []).map((p) => ({ part: p.part, lifeShare: p.life_share, chestShare: p.chest_share, breaker: p.breaker })),
      elements: sb.elements || [], weakMult: sb.weak_multiplier,
      strengths: sb.strengths || {},
      fightSec: sb.fight_seconds,
      charges: sb.charges || {},
      retryCost: sb.retry?.cost,
      charms: (((sb.charms || {}).kinds) || []).map((c) => c.kind),
      meteoritesPerStrike: sb.meteorites_per_strike,
    };
  }

  function setInfo(sy) {
    const gs = (sy || {}).gear_set_bonuses || {};
    return {
      enabled: !!gs.enabled,
      requiredSlots: gs.required_slots || {},
      thresholds: [...(gs.tier_thresholds || [])].sort((a, b) => (a.threshold || 0) - (b.threshold || 0))
        .map((t) => ({ threshold: t.threshold, bonuses: t.bonuses || {} })),
    };
  }

  function torchInfo(sy) {
    const ts = (sy || {}).torch_slot || {};
    return { enabled: !!ts.enabled, stashFilter: !!ts.stash_filter };
  }

  const api = { pointsFor, achievementGroups, rubyBracket, slotsAt, dailyAt, eventInfo, ascentAt, towerRubiesAt, towerInfo, raidInfo, starbreakerInfo, setInfo, torchInfo };
  global.IA = global.IA || {};
  global.IA.ref = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
