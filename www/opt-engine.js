/* «Автоподбор»: чистый движок лучшей комбинации снаряжения и рун.
   Без DOM и без IA.* — только входные данные (живые ответы /api/dashboard,
   /api/items-page, /api/runes + конфиги данных). Загружается обычным
   <script> (window.IA.optimizer), в Node — через module.exports,
   поэтому tools/test-opt.mjs гоняет его без браузера.
   Движок ничего не отправляет: он только считает и советует. */
(function (global) {
  'use strict';

  const numOrNull = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);
  const clamp01 = (v) => Math.max(0, Math.min(1.15, v));

  /* ---------------- Слоты ---------------- */
  const SLOT_ORDER = ['main_hand', 'off_hand', 'torch', 'head', 'chest', 'hands', 'feet', 'belt', 'amulet', 'ring'];
  /* live-слот → тип предмета в конфиге аффиксов (applicable_to) */
  const SLOT_TYPE = {
    main_hand: 'weapon', off_hand: 'weapon', torch: 'torch', head: 'helmet',
    chest: 'chest_armor', hands: 'gloves', feet: 'boots', belt: 'belt', amulet: 'amulet', ring: 'ring',
  };
  /* трек кузницы → live-слот (для каталога) */
  const TRACK_SLOT = {
    weapon_1: 'main_hand', weapon_2: 'off_hand', shield: 'off_hand', torch: 'torch',
    helmet: 'head', chest_armor: 'chest', boots: 'feet', gloves: 'hands',
    belt: 'belt', amulet: 'amulet', ring_1: 'ring', ring_2: 'ring',
  };

  /* ---------------- Статы → бакеты целей ---------------- */
  function bucketOf(stat) {
    const s = String(stat || '');
    if (!s) return '';
    if (s.includes('life_on_hit')) return 'life_on_hit';
    if (s.includes('life_on_kill')) return 'life_on_kill';
    if (s.includes('pet_damage')) return 'pet_damage';
    if (s.includes('critical_strike_chance') || s.includes('crit_chance')) return 'crit_chance';
    if (s.includes('crit_damage') || s.includes('critical_damage')) return 'crit_damage';
    if (s.includes('double_hit')) return 'double_hit';
    if (s.includes('double_damage')) return 'double_damage';
    if (s.includes('damage_conversion')) return 'damage_conversion';
    if (s.includes('damage_reduction')) return 'damage_reduction';
    if (s.includes('max_health')) return 'max_health';
    if (s.includes('local_flat_defense') || s === 'defense') return 'defense_flat';
    if (s.includes('percent_defense') || s.includes('defense_percent')) return 'defense_pct';
    if (s.includes('dodge')) return 'dodge';
    if (s.includes('bloodthirst')) return 'bloodthirst';
    if (s.includes('jewelry_flat')) return 'jewelry_flat';
    if (s.includes('item_drop') || s.includes('item_quantity')) return 'item_drop';
    if (s.includes('material_drop') || s.includes('material_quantity')) return 'material_drop';
    if (s.includes('rune_drop')) return 'rune_drop';
    if (s.includes('lucky')) return 'lucky';
    if (s.includes('gold')) return 'gold';
    if (s.includes('exp')) return 'exp';
    if (s.includes('retaliat') || s.includes('thorns') || s.includes('reflect')) return 'retaliation';
    if (s === 'strength' || s === 'dexterity' || s === 'intelligence') return s;
    if (s.includes('attack_damage')) return 'attack_percent';
    return s;
  }

  const GOAL_WEIGHTS = {
    attack: { crit_chance: 1, crit_damage: .9, double_damage: .9, double_hit: .8, attack_percent: 1, jewelry_flat: .7, damage_conversion: .6, pet_damage: .25, exp: .15, gold: .15, defense_pct: .15, max_health: .15 },
    pet: { pet_damage: 1.25, attack_percent: .4, crit_chance: .5, crit_damage: .4, double_damage: .4, double_hit: .3, exp: .2, gold: .15, max_health: .2 },
    retaliation: { defense_flat: 1, defense_pct: 1, damage_reduction: 1, max_health: .9, life_on_kill: .6, life_on_hit: .4, dodge: .5, retaliation: 1, attack_percent: .2, pet_damage: .15 },
    economy: { gold: 1.2, exp: 1.1, item_drop: 1, material_drop: 1, rune_drop: .8, lucky: .8, attack_percent: .2, pet_damage: .15, crit_chance: .15 },
    sustain: { max_health: 1.1, damage_reduction: 1, life_on_hit: 1, life_on_kill: .8, bloodthirst: .8, defense_flat: .7, defense_pct: .7, dodge: .5, attack_percent: .2 },
    hybrid: { attack_percent: .8, pet_damage: .8, crit_chance: .7, crit_damage: .6, double_damage: .6, double_hit: .5, defense_pct: .4, max_health: .4, gold: .25, exp: .25 },
  };
  /* главный атрибут класса: 1 сила, 2 ловкость, 3 интеллект, 4/5 — смешанные */
  const CLASS_ATTR = { 1: 'strength', 2: 'dexterity', 3: 'intelligence' };
  function statWeight(stat, goal, cls) {
    const b = bucketOf(stat);
    const w = GOAL_WEIGHTS[goal] || GOAL_WEIGHTS.attack;
    if (b === 'strength' || b === 'dexterity' || b === 'intelligence') {
      const main = CLASS_ATTR[cls];
      if (main && b === main) return .75;
      if (!main) return .45;
      return .18;
    }
    return w[b] != null ? w[b] : .18;
  }

  /* Имя живого аффикса → конфиг-стат (имена совпадают: «of Pet Damage»…).
     Фолбэк — по readable_bonus_name. */
  const READABLE_STAT = {
    'critical chance': 'critical_strike_chance', 'critical damage': 'crit_damage',
    'double hit chance': 'double_hit_chance', 'double damage chance': 'double_damage_chance',
    'pet damage': 'pet_damage_bonus', 'gold gain': 'gold_gain', 'experience gain': 'exp_gain',
    'damage reduction': 'damage_reduction', 'max health': 'max_health',
    'flat defense': 'local_flat_defense', 'defense': 'local_flat_defense',
    'percent defense': 'defense_percent', 'dodge chance': 'dodge_chance',
    'life on hit': 'life_on_hit', 'life on kill': 'life_on_kill',
    'bloodthirst': 'bloodthirst_percent', 'strength': 'strength',
    'dexterity': 'dexterity', 'intelligence': 'intelligence',
    'item drop chance': 'item_drop_chance', 'material drop chance': 'material_drop_chance',
    'rune drop chance': 'rune_drop_chance', 'lucky chance': 'lucky_chance',
    'earth damage conversion': 'damage_conversion_earth', 'fire damage conversion': 'damage_conversion_fire',
    'water damage conversion': 'damage_conversion_water', 'air damage conversion': 'damage_conversion_air',
    'poison damage conversion': 'damage_conversion_poison', 'nature damage conversion': 'damage_conversion_nature',
    'retaliation': 'retaliation', 'thorns': 'thorns',
  };
  function statKeyOfAffix(affix, cfgByName) {
    if (!affix) return '';
    if (affix.stat) return affix.stat;
    const hit = cfgByName && affix.name && cfgByName[affix.name];
    if (hit) return hit.stat;
    const rn = String(affix.readable_bonus_name || '').toLowerCase().trim();
    if (READABLE_STAT[rn]) return READABLE_STAT[rn];
    if (rn.includes('conversion')) {
      const el = rn.split(' ')[0];
      return 'damage_conversion' + (el && el !== 'damage' ? '_' + el : '');
    }
    return '';
  }
  function cfgAffixIndex(cfgAffixes) {
    const byName = {};
    for (const a of cfgAffixes || []) if (a && a.name) byName[a.name] = a;
    return byName;
  }

  /* ---------------- Оценка предмета ---------------- */
  function scoreItem(item, ctx) {
    const goal = (ctx && ctx.goal) || 'attack';
    const cls = ctx && ctx.cls;
    const byName = (ctx && ctx.cfgByName) || {};
    const tier = +item.tier || 0, level = +item.level || 0;
    const awaken = +item.awaken_level || +item.awaken || 0;
    const tierLevel = +item.tier_level || 0;
    const base = tier * 100 + level * 2 + awaken * 25 + tierLevel * 3;
    const byBucket = {};
    let affixPoints = 0;
    for (const af of item.affixes || []) {
      if (!af || af.value == null) continue;
      const stat = statKeyOfAffix(af, byName);
      const b = bucketOf(stat);
      const norm = af.range_max > 0 ? clamp01(+af.value / +af.range_max) : (af.value > 0 ? 1 : 0);
      const dormant = af.dormant ? .25 : 1;
      const pts = statWeight(stat, goal, cls) * norm * dormant * 30;
      affixPoints += pts;
      if (b) byBucket[b] = (byBucket[b] || 0) + pts;
    }
    return {
      total: Math.round((base + affixPoints) * 10) / 10,
      base, affixPoints: Math.round(affixPoints * 10) / 10, byBucket,
    };
  }
  function itemRef(item, scored) {
    return {
      id: item.id != null ? item.id : null,
      name: item.name || '', slot: item.slot || '', type: item.type || '',
      tier: +item.tier || 0, level: +item.level || 0,
      awaken: +item.awaken_level || +item.awaken || 0,
      tierLevel: +item.tier_level || 0,
      twoHanded: !!item.two_handed, locked: !!item.locked,
      affixesFilled: item.affix_slots_filled != null ? +item.affix_slots_filled : (item.affixes || []).length,
      affixSlots: item.affix_slots != null ? +item.affix_slots : null,
      total: scored ? scored.total : 0,
    };
  }

  /* ---------------- Лучший набор из своих предметов ---------------- */
  function bestBuild(input) {
    const { equipped, inventory, goal, cls, cfgAffixes } = input || {};
    const byName = cfgAffixIndex(cfgAffixes);
    const ctx = { goal: goal || 'attack', cls, cfgByName: byName };
    const all = []
      .concat((equipped || []).map((i) => ({ i, eq: true })))
      .concat((inventory || []).map((i) => ({ i, eq: false })))
      .filter((x) => x.i && x.i.name && x.i.slot && x.i.can_equip !== false);
    const scored = all.map((x) => ({ ...x, sc: scoreItem(x.i, ctx) }));
    const bySlot = {};
    for (const x of scored) (bySlot[x.i.slot] ||= []).push(x);
    const sortDesc = (arr) => arr.slice().sort((a, b) => b.sc.total - a.sc.total || (+b.i.tier || 0) - (+a.i.tier || 0) || (+b.i.level || 0) - (+a.i.level || 0));
    const currentBySlot = {};
    for (const x of scored.filter((x) => x.eq)) (currentBySlot[x.i.slot] ||= []).push(x);

    const rows = [];
    let currentScore = 0;
    for (const x of scored.filter((x) => x.eq)) currentScore += x.sc.total;

    const rowFor = (slot, chosenX, opts) => {
      const o = opts || {};
      const currents = sortDesc(currentBySlot[slot] || []);
      const current = o.current !== undefined ? o.current : (currents[0] || null);
      const chosen = chosenX || null;
      let verdict = 'empty';
      if (o.blocked) verdict = 'blocked';
      else if (chosen && current && String(chosen.i.id) === String(current.i.id)) verdict = 'already';
      else if (chosen && current) verdict = 'equip';
      else if (chosen && !current) verdict = 'equip-empty';
      else if (!chosen && current) verdict = 'keep';
      const alts = sortDesc(bySlot[slot] || [])
        .filter((x) => !chosen || String(x.i.id) !== String(chosen.i.id))
        .slice(0, 2).map((x) => itemRef(x.i, x.sc));
      rows.push({
        slot, verdict,
        chosen: chosen ? itemRef(chosen.i, chosen.sc) : null,
        current: current ? itemRef(current.i, current.sc) : null,
        delta: chosen && current ? Math.round((chosen.sc.total - current.sc.total) * 10) / 10 : (chosen ? chosen.sc.total : 0),
        alternatives: alts,
      });
    };

    /* Руки: сравниваем 2H-main против 1H-main + off_hand */
    const mains = sortDesc(bySlot.main_hand || []);
    const offs = sortDesc(bySlot.off_hand || []);
    const best2H = mains.find((x) => x.i.two_handed) || null;
    const best1H = mains.find((x) => !x.i.two_handed) || null;
    const bestOff = offs[0] || null;
    const score2H = best2H ? best2H.sc.total + (best2H.eq ? 0 : 0) : -Infinity;
    const scoreCombo = (best1H ? best1H.sc.total : 0) + (bestOff ? bestOff.sc.total * .95 : 0);
    if (best2H && score2H >= scoreCombo) {
      rowFor('main_hand', best2H);
      rowFor('off_hand', null, { blocked: true });
    } else {
      rowFor('main_hand', best1H || best2H);
      rowFor('off_hand', (best1H || mains.length === 0) ? bestOff : null, { blocked: !best1H && !!best2H });
    }

    for (const slot of SLOT_ORDER) {
      if (slot === 'main_hand' || slot === 'off_hand') continue;
      if (slot === 'ring') {
        const rings = sortDesc(bySlot.ring || []);
        const chosenRings = rings.slice(0, 2);
        const currentRings = sortDesc(currentBySlot.ring || []);
        for (let n = 0; n < 2; n++) {
          const chosen = chosenRings[n] || null;
          const current = currentRings[n] || null;
          let verdict = 'empty';
          if (chosen && current && String(chosen.i.id) === String(current.i.id)) verdict = 'already';
          else if (chosen && current) verdict = 'equip';
          else if (chosen) verdict = 'equip-empty';
          else if (current) verdict = 'keep';
          rows.push({
            slot: 'ring', slotIndex: n + 1, verdict,
            chosen: chosen ? itemRef(chosen.i, chosen.sc) : null,
            current: current ? itemRef(current.i, current.sc) : null,
            delta: chosen && current ? Math.round((chosen.sc.total - current.sc.total) * 10) / 10 : (chosen ? chosen.sc.total : 0),
            alternatives: rings.filter((x) => !chosen || String(x.i.id) !== String(chosen.i.id)).slice(0, 2).map((x) => itemRef(x.i, x.sc)),
          });
        }
        continue;
      }
      const best = sortDesc(bySlot[slot] || [])[0] || null;
      rowFor(slot, best);
    }
    rows.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot) || (a.slotIndex || 0) - (b.slotIndex || 0));
    const chosenScore = rows.reduce((s, r) => s + (r.chosen ? r.chosen.total : 0), 0);
    return { rows, currentScore: Math.round(currentScore), chosenScore: Math.round(chosenScore), goal: goal || 'attack' };
  }

  /* ---------------- Каталог офлайн: лучший предмет слота (по целевому тиру) ---------------- */
  function catalogBest(input) {
    const { cls, ml, goal, items, floorTierVal } = input || {};
    const tier = Math.min(6, Math.max(1, floorTierVal || 1));
    const out = {};
    for (const track of Object.keys(TRACK_SLOT)) {
      /* тип предмета по треку обратным маппингом */
      const type = { weapon_1: 'weapon', weapon_2: 'weapon', shield: 'shield' }[track]
        || ({ torch: 'torch', helmet: 'helmet', chest_armor: 'chest_armor', boots: 'boots', gloves: 'gloves', belt: 'belt', amulet: 'amulet', ring_1: 'ring', ring_2: 'ring' }[track]);
      const cands = (items || []).filter((it) => it.type === type
        && (it.min_monster_level || 0) <= (ml || 1)
        && (!it.allowed_classes || !it.allowed_classes.length || it.allowed_classes.includes(cls)));
      cands.sort((a, b) => {
        const va = impMid(a, tier), vb = impMid(b, tier);
        return vb - va || (b.min_monster_level || 0) - (a.min_monster_level || 0);
      });
      const best = cands[0];
      if (best) {
        const imp = best.implicit_by_tier && best.implicit_by_tier[String(tier)];
        out[TRACK_SLOT[track]] = {
          name: best.name, type: best.type, tier,
          implicitStat: best.implicit_stat || null,
          implicitMid: imp ? Math.round((imp.min + imp.max) / 2) : (best.base_value || null),
          affixSlots: imp ? imp.affix_slots : null,
          twoHanded: !!best.two_handed, minMl: best.min_monster_level || 0, image: best.image || null,
        };
      }
    }
    return out;
  }
  function impMid(item, tier) {
    const imp = item.implicit_by_tier && item.implicit_by_tier[String(tier)];
    return imp ? (imp.min + imp.max) / 2 : (item.base_value || 0);
  }

  /* ---------------- Целевые аффиксы слота ---------------- */
  function targetAffixes(input) {
    const { slot, slotType, goal, cls, cfgAffixes, limit } = input || {};
    const type = slotType || SLOT_TYPE[slot] || slot;
    const seen = new Set();
    const list = [];
    for (const a of cfgAffixes || []) {
      if (!a || !a.stat) continue;
      if (a.applicable_to && a.applicable_to.length && !a.applicable_to.includes('all') && !a.applicable_to.includes(type)) continue;
      const b = bucketOf(a.stat);
      if (seen.has(b)) continue;
      seen.add(b);
      list.push({ name: a.name, stat: a.stat, bucket: b, type: a.type || '', weight: statWeight(a.stat, goal, cls), baseMax: a.base_max || 0 });
    }
    list.sort((x, y) => y.weight - x.weight || y.baseMax - x.baseMax);
    return list.slice(0, limit || 4);
  }

  /* ---------------- План прокачки (кузница) ---------------- */
  function nextUpgrade(item, forge, haveMats, goldHave) {
    if (!item || !forge) return null;
    const it = forge.itemization || forge || {};
    const tier = +item.tier, level = +item.level || 1, awaken = +item.awaken_level || +item.awaken || 0;
    const maxLvl = (it.tiers && it.tiers[String(tier)] && it.tiers[String(tier)].max_level) || 30;
    let action = null, goldCost = null, matsObj = {};
    if (level < maxLvl) {
      action = 'level';
      goldCost = it.level_upgrade_costs?.[String(level)] ?? it.level_upgrade_costs?.[String(Math.min(6, level))] ?? null;
      matsObj = it.monster_material_requirements?.tier_overrides?.[String(tier)]?.[String(level)] || null;
      if (!matsObj) {
        const base = (forge.materials || []).find((m) => m.type === 'fragment' && m.tier === tier);
        matsObj = base ? { [base.slug]: it.fragment_cost_multipliers?.[String(tier)] ?? 1 } : {};
      }
    } else if (tier < 6) {
      action = 'tier';
      goldCost = it.tier_upgrade_costs?.[String(tier)] ?? null;
      const tm = it.tier_upgrade_materials?.[String(tier)];
      matsObj = tm && tm.slug ? { [tm.slug]: tm.quantity || 1 } : {};
    } else if (awaken < 30) {
      action = 'awaken';
      goldCost = (forge.gold && forge.gold.fixed_prices && forge.gold.fixed_prices.awaken) ?? null;
      matsObj = it.monster_material_requirements?.awaken_overrides?.[String(Math.max(1, awaken))] || {};
    } else return null;
    const mats = Object.entries(matsObj).map(([slug, need]) => ({
      slug, need: +need, have: Math.max(0, +(haveMats && haveMats[slug]) || 0),
    }));
    const goldOk = goldCost == null ? null : (+goldHave || 0) >= +goldCost;
    return {
      action, goldCost: goldCost == null ? null : +goldCost, goldHave: numOrNull(goldHave) ?? 0, goldOk,
      mats, affordable: goldOk !== false && mats.every((m) => m.have >= m.need),
      from: { tier, level, awaken },
    };
  }
  function upgradePlan(input) {
    const { equipped, forge, matsHave, goldHave, goal, cls, cfgAffixes, limit } = input || {};
    const byName = cfgAffixIndex(cfgAffixes);
    const ctx = { goal: goal || 'attack', cls, cfgByName: byName };
    const items = (equipped || []).filter((i) => i && i.name && +i.tier > 0)
      .map((i) => ({ item: i, sc: scoreItem(i, ctx) }))
      .sort((a, b) => a.sc.total - b.sc.total);
    const out = [];
    for (const { item } of items) {
      const up = nextUpgrade(item, forge, matsHave, goldHave);
      if (!up) continue;
      out.push({
        name: item.name, slot: item.slot || '', id: item.id != null ? item.id : null,
        tier: +item.tier || 0, level: +item.level || 0, awaken: +item.awaken_level || 0,
        action: up.action, goldCost: up.goldCost, goldHave: up.goldHave, goldOk: up.goldOk,
        mats: up.mats, affordable: up.affordable, from: up.from,
      });
      if (out.length >= (limit || 6)) break;
    }
    return out;
  }

  /* ---------------- Руны ---------------- */
  const STAT_SCALE = {
    exp_gain: 1, gold_gain: 1, attack_damage_percent: 1, attack_damage: 1,
    pet_damage_percent: 1.4, pet_damage: .3, max_health_percent: .9, max_health: .02,
    critical_strike_chance: 2.2, crit_damage: .45, critical_damage: .45,
    double_hit_chance: 2.2, double_damage_chance: 2.2, defense: .25,
    strength: .5, dexterity: .5, intelligence: .5,
    item_drop_chance: 2.2, material_drop_chance: 2.2, rune_drop_chance: 2.2,
    life_on_hit: 2.2, life_on_kill: 1.2, lucky_chance: 2,
  };
  function runeScore(r, goal, cls) {
    const b = r.bonus || {};
    const pStat = (r.type && r.type.primary_stat) || '';
    const pVal = +b.primary_value || 0;
    const sStat = b.secondary_stat || (r.type && r.type.secondary_stat) || '';
    const sVal = +b.secondary_value || 0;
    const wP = statWeight(pStat, goal, cls), wS = statWeight(sStat, goal, cls);
    const scale = (st) => STAT_SCALE[bucketOf(st)] != null ? STAT_SCALE[bucketOf(st)] : (STAT_SCALE[st] != null ? STAT_SCALE[st] : 1);
    const total = wP * pVal * scale(pStat) + (sStat ? wS * sVal * scale(sStat) : 0)
      + (+r.level || 0) * .5 + ((r.awaken && +r.awaken.rank) || 0) * 15;
    const cells = Math.max(1, (+(r.shape && r.shape.width) || 1) * (+(r.shape && r.shape.height) || 1));
    return {
      total: Math.round(total * 10) / 10,
      density: Math.round((total / cells) * 10) / 10,
      cells,
      primary: { stat: pStat, value: pVal, weight: wP },
      secondary: sStat ? { stat: sStat, value: sVal, weight: wS } : null,
    };
  }
  function runeRef(r, sc) {
    return {
      id: r.id != null ? r.id : null,
      typeName: (r.type && r.type.name) || '', typeSlug: (r.type && r.type.slug) || '',
      shapeName: (r.shape && r.shape.name) || '', w: +(r.shape && r.shape.width) || 1, h: +(r.shape && r.shape.height) || 1,
      level: +r.level || 0, locked: !!r.locked,
      awakenRank: (r.awaken && +r.awaken.rank) || 0,
      primaryStat: (r.type && r.type.primary_stat) || '', primaryValue: +((r.bonus || {}).primary_value) || 0,
      secondaryStat: (r.bonus && r.bonus.secondary_stat) || '', secondaryValue: +((r.bonus || {}).secondary_value) || 0,
      total: sc ? sc.total : 0, density: sc ? sc.density : 0,
    };
  }
  function gridOccupancy(placed, W, H) {
    const occ = new Set();
    for (const r of placed) {
      const x = +r.grid_x, y = +r.grid_y, w = +(r.shape && r.shape.width) || 1, h = +(r.shape && r.shape.height) || 1;
      if (isNaN(x) || isNaN(y)) continue;
      for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) occ.add(cx + ',' + cy);
    }
    return occ;
  }
  function findFit(shapeW, shapeH, occ, W, H) {
    for (let y = 0; y + shapeH <= H; y++) {
      for (let x = 0; x + shapeW <= W; x++) {
        let ok = true;
        for (let cy = y; cy < y + shapeH && ok; cy++) {
          for (let cx = x; cx < x + shapeW; cx++) if (occ.has(cx + ',' + cy)) { ok = false; break; }
        }
        if (ok) return { x, y };
      }
    }
    return null;
  }
  function markOcc(occ, x, y, w, h, add) {
    for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) {
      if (add) occ.add(cx + ',' + cy); else occ.delete(cx + ',' + cy);
    }
  }

  function runePlan(input) {
    const { runesData, cfgWords, goal, cls } = input || {};
    if (!runesData) return null;
    const g = goal || 'attack';
    const grid = runesData.grid || {};
    const W = +grid.width || 0, H = +grid.height || 0;
    const placedRaw = (grid.runes && grid.runes.length ? grid.runes : (runesData.equipped_runes || []))
      .filter((r) => r && r.grid_x != null);
    const inventory = (runesData.inventory_runes || []).filter((r) => r && !r.is_equipped);
    const placed = placedRaw.map((r) => ({ r, sc: runeScore(r, g, cls) }));
    const invScored = inventory.map((r) => ({ r, sc: runeScore(r, g, cls) }))
      .sort((a, b) => b.sc.density - a.sc.density);

    const occ = gridOccupancy(placedRaw, W, H);
    const usedInv = new Set();
    const additions = [];
    for (const cand of invScored) {
      if (additions.length >= 5) break;
      if (cand.r.locked) continue;
      const w = +(cand.r.shape && cand.r.shape.width) || 1, h = +(cand.r.shape && cand.r.shape.height) || 1;
      const at = findFit(w, h, occ, W, H);
      if (!at) continue;
      markOcc(occ, at.x, at.y, w, h, true);
      usedInv.add(String(cand.r.id));
      additions.push({ rune: runeRef(cand.r, cand.sc), x: at.x, y: at.y });
    }

    const swaps = [];
    const placedAsc = placed.slice().sort((a, b) => a.sc.density - b.sc.density);
    for (const cand of invScored) {
      if (swaps.length >= 5) break;
      if (cand.r.locked || usedInv.has(String(cand.r.id))) continue;
      const w = +(cand.r.shape && cand.r.shape.width) || 1, h = +(cand.r.shape && cand.r.shape.height) || 1;
      for (const out of placedAsc) {
        if (out.r.locked) continue;
        if (swaps.some((s) => String(s.out.id) === String(out.r.id))) continue;
        if (cand.sc.density < out.sc.density * 1.05 || cand.sc.total <= out.sc.total) continue;
        const freed = new Set(occ);
        markOcc(freed, +out.r.grid_x, +out.r.grid_y, +(out.r.shape && out.r.shape.width) || 1, +(out.r.shape && out.r.shape.height) || 1, false);
        const at = findFit(w, h, freed, W, H);
        if (!at) continue;
        markOcc(occ, +out.r.grid_x, +out.r.grid_y, +(out.r.shape && out.r.shape.width) || 1, +(out.r.shape && out.r.shape.height) || 1, false);
        markOcc(occ, at.x, at.y, w, h, true);
        usedInv.add(String(cand.r.id));
        swaps.push({
          inn: runeRef(cand.r, cand.sc), out: runeRef(out.r, out.sc),
          x: at.x, y: at.y, gain: Math.round((cand.sc.total - out.sc.total) * 10) / 10,
        });
        break;
      }
    }

    /* Рунные слова: доступность типов и ценность бонусов под цель */
    const pool = placedRaw.concat(inventory);
    const byType = {};
    for (const r of pool) {
      const slug = r.type && r.type.slug;
      if (!slug) continue;
      (byType[slug] ||= []).push(+r.level || 0);
    }
    for (const k of Object.keys(byType)) byType[k].sort((a, b) => b - a);
    const activeKeys = new Set((runesData.active_rune_words || []).map((w) => w.key));
    const words = (cfgWords || []).map((w) => {
      const need = {};
      for (const t of w.types || []) need[t] = (need[t] || 0) + 1;
      const missing = [];
      let minLevel = Infinity;
      for (const [t, cnt] of Object.entries(need)) {
        const have = (byType[t] || []).length;
        if (have < cnt) missing.push(t);
        else minLevel = Math.min(minLevel, byType[t][cnt - 1] || 1);
      }
      const bonusScore = (w.bonuses || []).reduce((s, b) => s + statWeight(b.stat, g, cls) * Math.log1p(Math.abs(+b.value || 0)) * 10, 0);
      return {
        key: w.key, name: w.name, types: w.types || [], bonuses: w.bonuses || [],
        missing, feasible: !missing.length,
        minLevel: missing.length ? null : (minLevel === Infinity ? 1 : minLevel),
        bonusScore: Math.round(bonusScore * 10) / 10,
        active: activeKeys.has(w.key),
      };
    }).sort((a, b) => (b.feasible - a.feasible) || (b.bonusScore - a.bonusScore) || ((b.minLevel || 0) - (a.minLevel || 0)));

    /* Прокачка пылью: усиление слов (слабая руна слова) важнее голой эффективности */
    const dust = +runesData.rune_dust || 0;
    const activeWordRunes = new Map();
    for (const w of runesData.active_rune_words || []) {
      for (const id of w.rune_ids || []) activeWordRunes.set(String(id), w);
    }
    const effOf = (x) => {
      const r = x.r, b = r.bonus || {};
      const lvl = Math.max(1, +r.level || 1);
      const scale = (st) => STAT_SCALE[bucketOf(st)] != null ? STAT_SCALE[bucketOf(st)] : (STAT_SCALE[st] != null ? STAT_SCALE[st] : 1);
      let v = statWeight((r.type && r.type.primary_stat), g, cls) * (+b.primary_value || 0) * scale(r.type && r.type.primary_stat) / lvl
        + (b.secondary_stat ? statWeight(b.secondary_stat, g, cls) * (+b.secondary_value || 0) * scale(b.secondary_stat) / lvl : 0);
      const word = activeWordRunes.get(String(r.id));
      if (word) {
        v *= 3;
        if (+r.level === +word.min_level) v *= 2;
      }
      const cost = Math.max(1, +r.upgrade_cost || 1);
      return v / cost;
    };
    const upList = placed.map((x) => ({ ...x, eff: effOf(x) })).sort((a, b) => b.eff - a.eff);
    const steps = [];
    let left = dust;
    const spentByRune = new Map();
    for (let pass = 0; pass < 3 && left > 0; pass++) {
      for (const x of upList) {
        if (steps.length >= 10) break;
        const cost = Math.round((+x.r.upgrade_cost || 1) * Math.pow(1.2, spentByRune.get(String(x.r.id)) || 0));
        if (cost > left) continue;
        left -= cost;
        spentByRune.set(String(x.r.id), (spentByRune.get(String(x.r.id)) || 0) + 1);
        steps.push({
          rune: runeRef(x.r, x.sc), cost,
          inWord: activeWordRunes.has(String(x.r.id)),
          wordMin: activeWordRunes.has(String(x.r.id)) && +x.r.level === +(activeWordRunes.get(String(x.r.id)).min_level || -1),
        });
        if (left <= 0) break;
      }
      if (steps.length >= 10) break;
    }

    const awaken = [];
    for (const r of placedRaw.concat(inventory)) {
      if (r.awaken && r.awaken.can_awaken) {
        awaken.push({
          rune: runeRef(r, runeScore(r, g, cls)),
          placed: placedRaw.includes(r),
          nextCoreCost: +r.awaken.next_core_cost || null,
          nextGoldCost: +r.awaken.next_gold_cost || null,
        });
      }
    }

    return {
      gridW: W, gridH: H,
      placedCount: placedRaw.length, inventoryCount: inventory.length,
      additions, swaps, words: words.slice(0, 6),
      upgradeSteps: steps, dustBudget: dust, dustSpent: dust - left,
      awaken,
      cores: +runesData.runic_cores || 0,
      activeWords: runesData.active_rune_words || [],
    };
  }

  const api = {
    SLOT_ORDER, SLOT_TYPE, TRACK_SLOT,
    bucketOf, statWeight, statKeyOfAffix, cfgAffixIndex,
    scoreItem, bestBuild, catalogBest, targetAffixes,
    nextUpgrade, upgradePlan,
    runeScore, runePlan,
    GOAL_WEIGHTS,
  };
  global.IA = global.IA || {};
  global.IA.optimizer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
