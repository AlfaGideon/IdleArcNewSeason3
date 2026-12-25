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
    /* уникальные статы именных предметов (Sage Diadem, посохи, сапоги) */
    if (s === 'helm_all_skills' || s === 'all_skills') return 'all_skills';
    if (s === 'staff_intelligence') return 'intelligence';
    if (s === 'boots_block_chance') return 'block_chance';
    if (s === 'pet_mastery_level') return 'pet_damage';
    if (s.includes('life_on_hit')) return 'life_on_hit';
    if (s.includes('life_on_kill')) return 'life_on_kill';
    if (s.includes('pet_damage')) return 'pet_damage';
    if (s.includes('critical_strike_chance') || s.includes('crit_chance')) return 'crit_chance';
    if (s.includes('crit_damage') || s.includes('critical_damage')) return 'crit_damage';
    if (s.includes('double_hit')) return 'double_hit';
    if (s.includes('double_damage')) return 'double_damage';
    if (s.includes('damage_conversion')) return 'damage_conversion';
    if (s.includes('damage_reduction')) return 'damage_reduction';
    if (s.includes('max_health_percent')) return 'max_health_pct';
    if (s.includes('max_health')) return 'max_health';
    if (s.includes('local_flat_defense') || s === 'defense') return 'defense_flat';
    if (s.includes('percent_defense') || s.includes('defense_percent')) return 'defense_pct';
    if (s.includes('dodge')) return 'dodge';
    if (s.includes('bloodthirst')) return 'bloodthirst';
    if (s.includes('jewelry_flat')) return 'jewelry_flat';
    if (s.includes('item_drop') || s.includes('item_quantity') || s.includes('item_find')) return 'item_drop';
    if (s.includes('material_drop') || s.includes('material_quantity')) return 'material_drop';
    if (s.includes('rune_drop')) return 'rune_drop';
    if (s.includes('lucky')) return 'lucky';
    if (s.includes('gold')) return 'gold';
    if (s.includes('exp') || s.includes('xp_rate') || s === 'xp_gain') return 'exp';
    if (s.includes('retaliat') || s.includes('thorns') || s.includes('reflect')) return 'retaliation';
    if (s === 'strength' || s === 'dexterity' || s === 'intelligence') return s;
    if (s.includes('physical_damage') || s.includes('magic_damage')) return 'weapon_damage';
    if (s.includes('boss_damage')) return 'boss_damage';
    if (s.includes('attack_damage')) return 'attack_percent';
    return s;
  }

  const GOAL_WEIGHTS = {
    attack: { crit_chance: 1, crit_damage: .9, double_damage: .9, double_hit: .8, attack_percent: 1, jewelry_flat: .7, damage_conversion: .6, pet_damage: .25, boss_damage: .45, all_skills: .8, exp: .15, gold: .15, defense_pct: .15, max_health: .15 },
    pet: { pet_damage: 1.25, attack_percent: .4, crit_chance: .5, crit_damage: .4, double_damage: .4, double_hit: .3, boss_damage: .2, all_skills: .5, exp: .2, gold: .15, max_health: .2 },
    retaliation: { defense_flat: 1, defense_pct: 1, damage_reduction: 1, max_health: .9, life_on_kill: .6, life_on_hit: .4, dodge: .5, retaliation: 1, attack_percent: .2, pet_damage: .15, boss_damage: .15 },
    economy: { gold: 1.2, exp: 1.1, item_drop: 1, material_drop: 1, rune_drop: .8, lucky: .8, attack_percent: .2, pet_damage: .15, crit_chance: .15 },
    sustain: { max_health: 1.1, damage_reduction: 1, life_on_hit: 1, life_on_kill: .8, bloodthirst: .8, defense_flat: .7, defense_pct: .7, dodge: .5, attack_percent: .2 },
    hybrid: { attack_percent: .8, pet_damage: .8, crit_chance: .7, crit_damage: .6, double_damage: .6, double_hit: .5, boss_damage: .3, all_skills: .6, defense_pct: .4, max_health: .4, gold: .25, exp: .25 },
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
    const wb = { max_health_pct: 'max_health', weapon_damage: 'attack_percent', jewelry_flat: 'attack_percent', focus_damage: 'boss_damage', area_damage: 'boss_damage', tower_damage: 'boss_damage', extra_kill_chance: 'double_hit', block_chance: 'retaliation', elemental_amp: 'damage_conversion' }[b] || b;
    return w[wb] != null ? w[wb] : .18;
  }
  /* Вес бакета для объективной функции набора (v2). */
  function weightOf(bucket, goal, cls) {
    if (bucket === 'strength' || bucket === 'dexterity' || bucket === 'intelligence') return statWeight(bucket, goal, cls);
    const rep = { max_health_pct: 'max_health', weapon_damage: 'attack_percent', jewelry_flat: 'attack_percent', all_skills: 'all_skills', focus_damage: 'boss_damage', area_damage: 'boss_damage', tower_damage: 'boss_damage', extra_kill_chance: 'double_hit', block_chance: 'retaliation', elemental_amp: 'damage_conversion' }[bucket] || bucket;
    const w = (GOAL_WEIGHTS[goal] || GOAL_WEIGHTS.attack)[rep];
    return w != null ? w : .15;
  }

  /* Броня/выживаемость для уроновых целей почти не ценится: игра строится на уроне.
     Фактор по цели и классу (друид живёт за счёт лайфстила питомца и Twin Heart — броня ему не нужна;
     воин-танк и цели sustain/retaliation/Бастион — броня в полный рост). */
  function defenseFactorOf(goal, cls, stance) {
    if (goal === 'sustain') return 1;
    /* друид: броня не нужна ни в какой стойке и цели (играется уроном питомца/атаки) —
       бронированные вещи для него ценятся в ноль, кроме чистой выживаемости */
    if (cls === 5) return 0;
    if (stance === 'bulwark') return 1;
    if (goal === 'retaliation') return 1;
    if (goal === 'hybrid') return .55;
    const byCls = { 1: .6, 2: .35, 3: .3, 4: .35 };
    return byCls[cls] != null ? byCls[cls] : .4;
  }
  const DEFENSE_BUCKETS = new Set(['defense_flat', 'defense_pct', 'damage_reduction', 'max_health', 'max_health_pct', 'dodge']);
  /* Стихии: конверсия сама по себе нейтральна (тот же урон, другой элемент) — ценность даёт
     только связка с элементом питомца (+ amp на этой доле). Маг играет стихиями всегда;
     если в dashboard elementalConversions пуст, персонаж стихиями не играет — фактор срезается. */
  function elementalFactorOf(cls, dashLike) {
    const base = { 1: .3, 2: .45, 3: 1, 4: .3, 5: .6 }[cls];
    let f = base != null ? base : .4;
    const conv = dashLike && dashLike.elementalConversions;
    if (Array.isArray(conv)) f *= conv.length ? 1 : .35;
    return f;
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

  /* ---------------- Вклады предмета: аффиксы + имплициты + дроп-бонусы ---------------- */
  /* Дроп-бонусы (gilded): тип -> стат (снапшот itemization.drop_bonuses конфига) */
  const DROP_STAT = {
    fierce: 'attack_damage_percent', precise: 'critical_strike_chance', brutal: 'crit_damage',
    relentless: 'double_hit_chance', devastating: 'double_damage_chance', companions: 'pet_damage_bonus',
    slayers: 'boss_damage_bonus', fortified: 'max_health_percent', armored: 'defense_percent',
    resilient: 'damage_reduction', evasive: 'dodge_chance', vampiric: 'life_on_hit',
    draining: 'life_on_kill', bloodthirsty: 'bloodthirst_percent', prosperous: 'gold_gain',
    scholarly: 'exp_gain', scavengers: 'item_drop_chance', thorned: 'thorns_damage',
    lucky: 'lucky_tier_chance', elemental_surge: 'elemental_amp', frenzy: 'extra_kill_chance',
  };
  /* Статы-сплиты уникальных предметов: значение применяется к каждому целевому бакету */
  const MULTI_STAT = {
    all_attributes: ['strength', 'dexterity', 'intelligence'],
    strength_dexterity: ['strength', 'dexterity'],
    attack_pet_damage: ['attack_percent', 'pet_damage'],
    gold_exp_gain: ['gold', 'exp'],
  };
  function contributionsOf(item, ctx) {
    const byName = (ctx && ctx.cfgByName) || {};
    const out = {};
    const add = (stat, val) => {
      if (!stat || !isFinite(val)) return;
      const multi = MULTI_STAT[stat];
      if (multi) { for (const mb of multi) out[mb] = (out[mb] || 0) + val; return; }
      const b = bucketOf(stat);
      if (!b) return;
      out[b] = (out[b] || 0) + val;
      /* рядом с обобщённым damage_conversion держим подбакет по элементу — объектив различает
         конверсию в элемент питомца и чужую стихию */
      if (b === 'damage_conversion' && String(stat).startsWith('damage_conversion_')) out[stat] = (out[stat] || 0) + val;
    };
    for (const af of item.affixes || []) {
      if (!af || af.value == null) continue;
      add(statKeyOfAffix(af, byName), (+af.value || 0) * (af.dormant ? (ctx.dormantScale != null ? ctx.dormantScale : .25) : 1));
    }
    const impAdd = (imp) => { if (imp && imp.type && imp.value != null) add(imp.type, +imp.value || 0); };
    impAdd(item.implicit_bonus);
    impAdd(item.secondary_implicit_bonus);
    for (const imp of item.inherent_implicits || []) impAdd(imp);
    if (item.drop_bonus_type && item.drop_bonus_value != null) {
      const gd = ctx && ctx.gildedDrops && ctx.gildedDrops[item.drop_bonus_type];
      add((gd && gd.stat) || DROP_STAT[item.drop_bonus_type] || item.drop_bonus_type, +item.drop_bonus_value || 0);
    }
    /* Амулет (v10): урон атаки / питомца / возмездия на амулете переключается между
       собой в любой момент бесплатно — движок ценит сумму трёх в лучшем бакете под
       текущую цель/стойку, а не по жёстко написанному типу бонуса. */
    if ((item.slot === 'amulet' || item.type === 'amulet') && ctx && (ctx.goal || ctx.stance || ctx.cls != null)) {
      const pool = (+out.attack_percent || 0) + (+out.pet_damage || 0) + (+out.retaliation || 0);
      if (pool > 0) {
        const goalA = ctx.goal || 'attack';
        let pref = 'attack_percent';
        if (ctx.stance === 'bulwark' || goalA === 'retaliation') pref = 'retaliation';
        else {
          let bestW = -1;
          for (const bk of ['attack_percent', 'pet_damage', 'retaliation']) {
            const wA = weightOf(bk, goalA, ctx.cls);
            if (wA > bestW) { bestW = wA; pref = bk; }
          }
        }
        delete out.attack_percent; delete out.pet_damage; delete out.retaliation;
        out[pref] = pool;
      }
    }
    /* Запасной путь: нет фактических имплицитов — прокси из каталога по имени */
    if (!item.implicit_bonus && !item.secondary_implicit_bonus && !(item.inherent_implicits || []).length && ctx && ctx.catalogByName) {
      const cat = ctx.catalogByName[item.name];
      const tier = +item.tier || 1;
      const imp = cat && cat.implicit_by_tier && cat.implicit_by_tier[String(Math.min(6, tier))];
      if (cat && imp) add(cat.implicit_stat, ((imp.min + imp.max) / 2) * (1 + (+item.tier_level || 0) * .02));
    }
    return out;
  }
  const BUCKET_SCALE = { weapon_damage: .01, defense_flat: .004, max_health: .01, jewelry_flat: .05 };

  /* ---------------- Оценка предмета (быстрый скор: порядок, альтернативы, прокачка) ---------------- */
  /* Позолота дропа: Gilded (1) / Radiant (2) / Mythic (3). Само значение бонуса уже финальное
     в API, но метка повышает видимость в скоринге и должна показываться в UI. */
  function gildOf(item) {
    const lvl = Math.max(0, Math.min(3, Math.round(+((item && item.gild_level) || 0))));
    return lvl ? { level: lvl, label: ['Gilded', 'Radiant', 'Mythic'][lvl - 1] } : null;
  }
  function scoreItem(item, ctx) {
    const goal = (ctx && ctx.goal) || 'attack';
    const cls = ctx && ctx.cls;
    const tier = +item.tier || 0, level = +item.level || 0;
    const awaken = +item.awaken_level || +item.awaken || 0;
    const tierLevel = +item.tier_level || 0;
    /* level предмета — уровень дропа (уже сидит в значениях аффиксов/имплицитов);
       силу дают тир, tier_level кузницы и пробуждение */
    const base = tier * 80 + tierLevel * 5 + awaken * 30 + level * .2;
    const byBucket = {};
    let affixPoints = 0;
    const contrib = contributionsOf(item, ctx || {});
    const classMods = (ctx && ctx.classMods) || {};
    const defFItem = defenseFactorOf(goal, cls, ctx && ctx.stance);
    for (const [b, val] of Object.entries(contrib)) {
      if (b.startsWith('damage_conversion_')) continue; /* обобщённый бакет уже посчитан выше */
      const w = weightOf(b, goal, cls) * (classMods[b] != null ? classMods[b] : 1)
        * (DEFENSE_BUCKETS.has(b) ? defFItem : 1);
      const scale = BUCKET_SCALE[b] != null ? BUCKET_SCALE[b] : 1;
      const pts = w * 8 * Math.log1p(Math.max(0, val) * scale);
      affixPoints += pts;
      byBucket[b] = pts;
    }
    const gild = gildOf(item);
    if (gild && item.drop_bonus_type) {
      const dbBucket = bucketOf(DROP_STAT[item.drop_bonus_type] || item.drop_bonus_type);
      affixPoints += gild.level * 5 * weightOf(dbBucket, goal, cls);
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
      gild: gildOf(item),
      dropBonusType: item.drop_bonus_type || null,
      dropBonusValue: item.drop_bonus_value != null ? +item.drop_bonus_value : null,
      dropBonusTier: item.drop_bonus_tier != null ? +item.drop_bonus_tier : null,
      affixesFilled: item.affix_slots_filled != null ? +item.affix_slots_filled : (item.affixes || []).length,
      affixSlots: item.affix_slots != null ? +item.affix_slots : null,
      total: scored ? scored.total : 0,
    };
  }

  /* ---------------- Сет-тир и якорь dashboard ---------------- */
  function setTierOf(items) {
    const by = {};
    for (const i of items || []) if (i && i.slot) (by[i.slot] ||= []).push(i);
    const req = { main_hand: 1, off_hand: 1, head: 1, chest: 1, feet: 1, hands: 1, belt: 1, ring: 2, amulet: 1 };
    let tier = Infinity;
    for (const [slot, cnt] of Object.entries(req)) {
      const arr = by[slot] || [];
      if (arr.length < cnt) return 0;
      for (const i of arr.slice(0, cnt)) tier = Math.min(tier, +i.tier || 0);
    }
    return tier === Infinity ? 0 : tier;
  }
  function setBonusesFor(items, thresholds) {
    const out = {};
    if (!thresholds || !thresholds.length) return out;
    const t = setTierOf(items);
    if (!t) return out;
    for (const th of thresholds) {
      if ((+th.threshold || 0) > t) continue;
      for (const [k, v] of Object.entries(th.bonuses || {})) {
        const b = bucketOf(k);
        if (b) out[b] = (out[b] || 0) + (+v || 0);
      }
    }
    return out;
  }
  /* База вне предметов: итоги dashboard минус вклады надетого (и его сет-бонусов). */
  function anchorTotals(dash, equippedItems, ctx) {
    const base = {};
    if (!dash) return base;
    const bs = dash.bonusStats || {};
    const bd = dash.attackDamageBreakdown || {};
    const dashMap = {
      crit_chance: numOrNull(dash.criticalStrikeChance),
      crit_damage: numOrNull(dash.criticalDamage),
      double_hit: numOrNull(dash.doubleHitChanceExact != null ? dash.doubleHitChanceExact : dash.doubleHitChance),
      double_damage: numOrNull(dash.doubleDamageChanceExact != null ? dash.doubleDamageChanceExact : dash.doubleDamageChance),
      pet_damage: numOrNull(bs.petDamagePercent),
      exp: numOrNull(bs.expGainPercent),
      gold: numOrNull(bs.goldGainPercent),
      damage_reduction: numOrNull(dash.damageReduction),
      defense_flat: numOrNull(dash.defense),
      weapon_damage: bd.weapon ? numOrNull(bd.weapon.max) : null,
      jewelry_flat: bd.jewelryFlat ? numOrNull(bd.jewelryFlat.max) : null,
    };
    const eqContrib = {};
    for (const i of equippedItems || []) {
      const c = contributionsOf(i, ctx || {});
      for (const [b, v] of Object.entries(c)) eqContrib[b] = (eqContrib[b] || 0) + v;
    }
    const setB = setBonusesFor(equippedItems || [], ctx && ctx.setThresholds);
    for (const [b, v] of Object.entries(setB)) eqContrib[b] = (eqContrib[b] || 0) + v;
    for (const [b, total] of Object.entries(dashMap)) {
      if (total == null) continue;
      base[b] = Math.max(0, total - (eqContrib[b] || 0));
    }
    return base;
  }

  /* ---------------- Итоги набора ---------------- */
  function totalsOf(items, ctx) {
    const totals = { ...((ctx && ctx.baseTotals) || {}) };
    const list = (items || []).filter(Boolean);
    for (const i of list) {
      const c = contributionsOf(i, ctx || {});
      for (const [b, v] of Object.entries(c)) totals[b] = (totals[b] || 0) + v;
    }
    const setB = setBonusesFor(list, ctx && ctx.setThresholds);
    for (const [b, v] of Object.entries(setB)) totals[b] = (totals[b] || 0) + v;
    /* сценарий навыков (v4): дельта эффектов поверх якоря, до конверсии атрибутов */
    const scenAdds = (ctx && ctx.scenarioAdds) || {};
    for (const [b, v] of Object.entries(scenAdds)) totals[b] = (totals[b] || 0) + (+v || 0);
    const g0 = (b) => Math.max(0, +totals[b] || 0);
    const ps = (ctx && ctx.primaryStats) || {};
    totals.attack_percent = g0('attack_percent')
      + g0('strength') * (((ps.strength || {}).physical_damage_percent) ?? .75)
      + g0('intelligence') * (((ps.intelligence || {}).attack_damage_percent) ?? .38);
    totals.pet_damage = g0('pet_damage')
      + g0('dexterity') * (((ps.dexterity || {}).pet_damage_percent) ?? .1)
      + g0('intelligence') * (((ps.intelligence || {}).pet_damage_percent) ?? .05);
    totals.double_damage = g0('double_damage') + g0('intelligence') * (((ps.intelligence || {}).double_damage_chance_flat) ?? .2);
    totals.dodge = g0('dodge') + g0('dexterity') * (((ps.dexterity || {}).dodge_chance_flat) ?? .05);
    return totals;
  }
  function critEVOf(totals, ctx) {
    const g = (b) => Math.max(0, +totals[b] || 0);
    const capped = Math.min(100, g('crit_chance'));
    const over = Math.max(0, g('crit_chance') - 100);
    const critD = g('crit_damage') + over * ((ctx && ctx.overcapRatio != null) ? ctx.overcapRatio : 1);
    return { capped, critD, ev: (capped / 100) * (critD / 100) };
  }
  /* Индексы сторон урона для стойки: атака и питомец, масштабируются якорем dashboard */
  function attackIdxOf(totals, ctx) {
    const g = (b) => Math.max(0, +totals[b] || 0);
    const dbl = 1 + .35 * Math.min(300, g('double_hit')) / 100 + .35 * Math.min(300, g('double_damage')) / 100;
    return (g('weapon_damage') + g('jewelry_flat')) * (1 + g('attack_percent') / 100) * (1 + critEVOf(totals, ctx).ev) * dbl;
  }
  function petIdxOf(totals) {
    const g = (b) => Math.max(0, +totals[b] || 0);
    return (1 + g('pet_damage') / 100) * (1 + .3 * Math.min(300, g('double_damage')) / 100);
  }

  /* ---------------- Модель навыков класса (v4): эффекты, конверсии, сценарии ---------------- */
  const SHARED_BUCKET = {
    attack_pet_conversion: 'attack_pet_conversion', boss_damage_bonus: 'boss_damage',
    execute_threshold: 'execute_threshold', area_damage: 'area_damage', focus_damage: 'focus_damage',
    trap_damage: 'trap_damage', pet_egg_drop: 'pet_egg_drop', shadow_echo_chance: 'shadow_echo_chance',
    shadow_echo_damage: 'shadow_echo_damage', magic_blast_chance: 'magic_blast_chance',
    pyroclasm_damage: 'pyroclasm_damage', alpha_strike_chance: 'alpha_strike_chance',
    first_strike_damage: 'first_strike_damage', first_strike_boss_damage: 'boss_damage',
    counterstrike_block_bonus: 'block_chance', titanic_blow_chance: 'triple_chance',
    lucky_hands_duplicate: 'extra_kill_chance', lucky_tier: 'lucky', wild_attunement_amp: 'pet_damage',
    deep_roots_pet_xp: 'exp', arcane_surge_execute_threshold: 'execute_threshold',
  };
  function skillNumberValue(num, rank) {
    if (!num || !(rank > 0)) return 0;
    if (Array.isArray(num.ranks)) return +num.ranks[Math.min(rank, num.ranks.length) - 1] || 0;
    let v = (+num.per_rank || 0) * rank;
    if (num.limit != null) v = Math.min(v, +num.limit);
    return v;
  }
  /* Бакет для i-го числа навыка — по клаузе строки вокруг плейсхолдера {a}/{b}/… */
  function lineBucketForNumber(line, idx) {
    const txt = String(line || '');
    const re = /\{[a-z]\}/gi;
    let m, pos = -1, count = 0;
    while ((m = re.exec(txt))) { if (count === idx) { pos = m.index; break; } count++; }
    const from = pos >= 0 ? pos : 0;
    const start = Math.max(txt.lastIndexOf('.', from - 1), txt.lastIndexOf(',', from - 1)) + 1;
    let end = txt.length;
    const dot = txt.indexOf('.', from);
    if (dot >= 0) end = dot;
    const clause = txt.slice(start, end).toLowerCase();
    if (clause.includes('no single hit')) return ''; /* Iron Hide — кап входящего, не прирост здоровья */
    const has = (...ws) => ws.some((w) => clause.includes(w));
    if (has('pet damage', "pet's damage", 'pet deals', 'weak to your pet', 'monster you are attacking', 'pet also bites', 'active pet')) return 'pet_damage';
    if (has('crit chance', 'critical strike chance')) return 'crit_chance';
    if (has('crit damage', 'critical damage')) return 'crit_damage';
    if (has('double damage')) return 'double_damage';
    if (has('extra hit', 'double hit')) return 'double_hit';
    if (has('attack damage')) return 'attack_percent';
    if (has('focus damage')) return 'focus_damage';
    if (has('area damage')) return 'area_damage';
    if (has('boss', 'rare monsters')) return 'boss_damage';
    if (has('retaliation', 'thorns')) return 'retaliation';
    if (has('block chance')) return 'block_chance';
    if (has('dodge')) return 'dodge';
    if (has('max life', 'maximum life', 'max health')) return clause.includes('%') ? 'max_health_pct' : 'max_health';
    if (has('life on kill')) return 'life_on_kill';
    if (has('life on hit')) return 'life_on_hit';
    if (has('damage reduction', 'less damage taken')) return 'damage_reduction';
    if (has('defense')) return clause.includes('%') ? 'defense_pct' : 'defense_flat';
    if (has('material')) return 'material_drop';
    if (has('item drop')) return 'item_drop';
    if (has('rune drop')) return 'rune_drop';
    if (has('pet egg')) return 'pet_egg_drop';
    if (has('gold')) return 'gold';
    if (has('experience', 'pet xp')) return 'exp';
    if (has('bloodthirst')) return 'bloodthirst';
    if (has('lucky')) return 'lucky';
    if (has('strength')) return 'strength';
    if (has('dexterity')) return 'dexterity';
    if (has('intelligence')) return 'intelligence';
    if (has('damage conversion')) return 'damage_conversion';
    return '';
  }
  /* Эффекты навыков при заданной функции ранга: аддитивные бакеты + конверсия атака→питомец (%) */
  function skillEffectsAt(entry, rankFor) {
    const adds = {}; let conv = 0;
    if (!entry || !rankFor) return { adds, conv };
    for (const tree of entry.trees || []) for (const sk of tree.skills || []) {
      const r = +rankFor(sk) || 0;
      if (!(r > 0)) continue;
      (sk.numbers || []).forEach((num, i) => {
        const v = skillNumberValue(num, r);
        if (!v) return;
        const bucket = num.shared ? (SHARED_BUCKET[num.shared] || num.shared) : lineBucketForNumber(sk.line || '', i);
        if (!bucket) return;
        if (bucket === 'attack_pet_conversion') conv += v;
        else adds[bucket] = (adds[bucket] || 0) + v;
      });
    }
    return { adds, conv };
  }
  /* Текущая конверсия из живого разбора атаки (druidConversion: −35% → 35) */
  function convFromDash(dash) {
    const mult = dash && dash.attackDamageBreakdown && dash.attackDamageBreakdown.multiplicative;
    if (Array.isArray(mult)) for (const mm of mult) {
      if (mm && /conversion/i.test(String(mm.key || '')) && mm.pct != null && +mm.pct < 0) return Math.min(100, -(+mm.pct));
    }
    return null;
  }
  /* Сценарии навыков: текущий билд / середина / потенциал (все навыки на максимуме,
     ранги увеличены бонусом «все навыки», конверсия ограничена капом из конфига).
     adds в сценариях — дельта к якорю dashboard (текущие эффекты уже сидят в нём). */
  function skillScenarios(input) {
    const entry = input && input.clsEntry;
    if (!entry) return null;
    const limits = (input && input.skillLimits) || {};
    const capConv = limits.attack_pet_conversion && limits.attack_pet_conversion.cap != null ? +limits.attack_pet_conversion.cap : 75;
    const bonus = Math.max(0, Math.round(+((input && input.allSkillsBonus) || 0)));
    const maxRankFor = (sk) => (+sk.max || 0) + (sk.ultimate ? 0 : bonus);
    const curRanks = (input && input.skillRanks) || null;
    /* непромапленные навыки: средний достигнутый ранг по очкам пресета (все навыки класса) */
    let skillCount = 0;
    for (const tr of entry.trees || []) skillCount += (tr.skills || []).length;
    const avgRank = input.currentPoints != null && skillCount > 0 ? Math.max(0, +input.currentPoints || 0) / skillCount : 0;
    const curRankFor = (sk) => (curRanks && curRanks[sk.id] != null ? (+curRanks[sk.id] || 0) : Math.min(avgRank, maxRankFor(sk)));
    const effMax = skillEffectsAt(entry, (sk) => maxRankFor(sk));
    const effCur = skillEffectsAt(entry, curRankFor);
    const effMid = skillEffectsAt(entry, (sk) => { const c = curRankFor(sk); return c + (maxRankFor(sk) - c) * .5; });
    const convNow = Math.max(0, Math.min(capConv, input.dashConv != null ? +input.dashConv : effCur.conv));
    const convMax = Math.max(convNow, Math.min(capConv, effMax.conv));
    const deltaOf = (eff) => {
      const d = {};
      for (const [bk, v] of Object.entries(eff.adds)) { const dv = v - (effCur.adds[bk] || 0); if (dv > 0.001) d[bk] = dv; }
      return d;
    };
    const scenarios = [{ key: 'current', weight: .45, conv: convNow, adds: {} }];
    const dMax = deltaOf(effMax);
    if (convMax > convNow + 0.01 || Object.keys(dMax).length) {
      scenarios.push({ key: 'mid', weight: .2, conv: (convNow + convMax) / 2, adds: deltaOf(effMid) });
      scenarios.push({ key: 'potential', weight: .35, conv: convMax, adds: dMax });
    }
    /* прирост от +1 к «все навыки» на максимуме — кандидат с all_skills сдвигает сценарии */
    const effBonus1 = skillEffectsAt(entry, (sk) => maxRankFor(sk) + (sk.ultimate ? 0 : 1));
    const addsPerAllSkill = {};
    for (const [bk, v] of Object.entries(effBonus1.adds)) {
      const dv = v - (effMax.adds[bk] || 0);
      if (Math.abs(dv) > 0.001) addsPerAllSkill[bk] = dv;
    }
    const wsum = scenarios.reduce((a, s) => a + s.weight, 0) || 1;
    for (const s of scenarios) s.weight /= wsum;
    return { scenarios, convNow, convMax, capConv, addsMax: effMax.adds, addsCur: effCur.adds, convPerAllSkill: effBonus1.conv - effMax.conv, addsPerAllSkill };
  }

  /* ---------------- Объективная функция набора (v2 + стойка и класс) ---------------- */
  function objectiveOf(items, ctx) {
    const goal = (ctx && ctx.goal) || 'attack';
    const cls = ctx && ctx.cls;
    const list = (items || []).filter(Boolean);
    let totals = totalsOf(list, ctx || {});
    const g = (b) => Math.max(0, +totals[b] || 0);
    const mods = (ctx && ctx.classMods) || {};
    const W = (b) => weightOf(b, goal, cls) * (mods[b] != null ? mods[b] : 1);
    const logU = (b, scale) => W(b) * 6 * Math.log1p(g(b) / (scale || 1));
    const satU = (b, capScale) => W(b) * 6 * (1 - Math.exp(-g(b) / capScale));
    const stance = (ctx && ctx.stance) || null;
    const stanceAnchored = !!(stance && ctx && ctx.dashAttackAvg > 0 && ctx.dashPetAvg > 0);
    let u = 0;
    if (stanceAnchored) {
      /* Урон команды по формуле стойки от абсолютных сторон (якорь dashboard).
         v4: взвешенная сумма по сценариям навыков (текущий/средний/потенциальный билд).
         Конверсия атака→питомец в сценарии: атака умножается на (1−c)/(1−c0), а разница
         конверсии добавляет питомцу плоский урон атаки с рычагом petLeverage из разбора. */
      const scenarios = (ctx.scenarios && ctx.scenarios.length) ? ctx.scenarios : [{ weight: 1, conv: ctx.convNow || 0, adds: {} }];
      const convNow = ctx.convNow != null ? +ctx.convNow : 0;
      const bonusPct = ctx.stanceBonusPct != null ? ctx.stanceBonusPct : 25;
      const goalW = goal === 'economy' ? .5 : goal === 'sustain' ? .45 : goal === 'retaliation' ? .35 : 1; /* экономика: скорость убийства — прямой множитель фарма */
      const useEq = Array.isArray(ctx.eqItems);
      let scenU = 0, wsum = 0;
      for (const sc of scenarios) {
        let scCtx = { ...ctx, scenarioAdds: sc.adds || {} };
        let tS = totalsOf(list, scCtx);
        let eqS = useEq ? totalsOf(ctx.eqItems, scCtx) : null;
        /* кандидат с all_skills сдвигает сценарий: конверсия и эффекты навыков растут с его бонусом */
        const dAll = (+tS.all_skills || 0) - (eqS ? (+eqS.all_skills || 0) : (ctx.eqAllSkills || 0));
        const capC = ctx.convCap != null ? ctx.convCap : 100;
        const perConv = ctx.convPerAllSkill || 0;
        const convNowSet = convNow; /* якорь dashboard — конверсия надетого сета, её all_skills кандидата не двигает */
        const cSet = Math.max(0, Math.min(capC, (+sc.conv || 0) + dAll * perConv));
        if (dAll && ctx.addsPerAllSkill) {
          /* эталон (надетый сет) всегда считается с исходными эффектами сценария:
             сдвиг all_skills кандидата должен бить по отношению, а не сокращаться */
          const adjAdds = { ...(sc.adds || {}) };
          for (const [bk, v] of Object.entries(ctx.addsPerAllSkill)) adjAdds[bk] = (adjAdds[bk] || 0) + dAll * v;
          tS = totalsOf(list, { ...ctx, scenarioAdds: adjAdds });
        }
        const refA = eqS ? (attackIdxOf(eqS, ctx) || 1) : (ctx.refAIdx > 0 ? ctx.refAIdx : 1);
        const refP = eqS ? (petIdxOf(eqS) || 1) : (ctx.refPIdx > 0 ? ctx.refPIdx : 1);
        let A = ctx.dashAttackAvg * (attackIdxOf(tS, ctx) / refA);
        let P = ctx.dashPetAvg * (petIdxOf(tS) / refP);
        if (convNowSet < 100) A *= (1 - cSet / 100) / (1 - convNowSet / 100);
        const flatNow = Math.max(0, (+tS.weapon_damage || 0) + (+tS.jewelry_flat || 0));
        const flatRef = eqS ? Math.max(0, (+eqS.weapon_damage || 0) + (+eqS.jewelry_flat || 0)) : (ctx.refFlat || flatNow || 1);
        const flatAbs = (ctx.dashFlatAvg > 0 ? ctx.dashFlatAvg : 0) * (flatRef > 0 ? flatNow / flatRef : 1);
        P += ((cSet - convNowSet) / 100) * flatAbs * (ctx.petLeverage || 0);
        if (A < 0) A = 0;
        if (P < 0) P = 0;
        let D;
        if (stance === 'harmony') {
          const bonus = (ctx.harmonyMax || 50) * Math.pow(A + P > 0 ? 2 * Math.min(A, P) / (A + P) : 0, ctx.harmonyExp || 1);
          D = (A + P) * (1 + bonus / 100);
        } else if (stance === 'aggressive') D = A * (1 + bonusPct / 100) + P;
        else if (stance === 'beastmaster') D = A + P * (1 + bonusPct / 100);
        else D = A + P;
        const wSc = sc.weight != null ? +sc.weight : 1;
        scenU += wSc * 60 * Math.log1p(Math.max(0, D) / (ctx.dashAttackAvg + ctx.dashPetAvg)) * goalW;
        wsum += wSc;
      }
      u += wsum > 0 ? scenU / wsum : 0;
    } else {
      /* без якоря: сценарии навыков применяются взвешенной дельтой эффектов */
      if (ctx.scenarios && ctx.scenarios.length) {
        const wAdds = {};
        let ws = 0;
        for (const sc of ctx.scenarios) {
          const wSc = sc.weight != null ? +sc.weight : 1;
          ws += wSc;
          for (const [bk, v] of Object.entries(sc.adds || {})) wAdds[bk] = (wAdds[bk] || 0) + (+v || 0) * wSc;
        }
        if (ws > 0) for (const bk of Object.keys(wAdds)) wAdds[bk] /= ws;
        totals = totalsOf(list, { ...ctx, scenarioAdds: wAdds });
      }
      u += logU('attack_percent');
      u += logU('pet_damage');
      const { capped, critD, ev } = critEVOf(totals, ctx);
      u += Math.max(W('crit_chance'), W('crit_damage')) * 8 * Math.log1p(ev * 20);
      u += W('crit_damage') * 6 * Math.log1p(critD) * .8;
      u += W('crit_chance') * 6 * (1 - Math.exp(-capped / 45));
      u += satU('double_hit', 60) + satU('double_damage', 60);
      const weaponRef = (ctx && ctx.weaponRef) || 500;
      u += W('weapon_damage') * 8 * Math.min(2.5, (g('weapon_damage') + g('jewelry_flat')) / weaponRef);
    }
    /* стихии (v5): конверсия ценна только в элемент питомца; amp работает на совпадшей доле */
    {
      const petEl = ctx.petElement || null;
      const elF = ctx.elementalFactor != null ? ctx.elementalFactor : elementalFactorOf(cls, ctx);
      let elU = 0, convSum = 0, matchedSum = 0, hasSuffixed = false;
      for (const [bk, v] of Object.entries(totals)) {
        if (bk.startsWith('damage_conversion_')) hasSuffixed = true;
      }
      for (const [bk, v] of Object.entries(totals)) {
        const val = Math.max(0, +v || 0);
        if (bk.startsWith('damage_conversion_')) {
          convSum += val;
          const matched = !petEl || bk === 'damage_conversion_' + petEl;
          if (matched) matchedSum += val;
          elU += 4 * Math.sqrt(Math.min(100, val)) * (matched ? 1 : .1);
        } else if (bk === 'damage_conversion' && !hasSuffixed) {
          convSum += val; matchedSum += val * .7;
          elU += 4 * Math.sqrt(Math.min(100, val)) * .7;
        }
      }
      const amp = Math.max(0, +totals.elemental_amp || 0);
      const matchedShare = convSum > 0 ? matchedSum / convSum : 0;
      u += elF * elU + elF * 6 * Math.log1p(amp * matchedShare * 2);
    }
    const defF = defenseFactorOf(goal, cls, stance);
    u += defF * logU('defense_flat', 500);
    u += defF * satU('defense_pct', 60);
    u += defF * satU('damage_reduction', 20);
    u += defF * logU('max_health', 200);
    u += defF * W('max_health_pct') * 6 * Math.log1p(g('max_health_pct') / 25);
    if (stance !== 'bulwark') u += defF * satU('dodge', 25); /* Бастион отключает уклонение */
    u += logU('gold') + logU('exp');
    u += satU('item_drop', 50) + satU('material_drop', 50) + satU('rune_drop', 50) + satU('lucky', 50);
    const handled = new Set(['attack_percent', 'pet_damage', 'crit_chance', 'crit_damage', 'double_hit', 'double_damage', 'weapon_damage', 'jewelry_flat', 'damage_conversion', 'defense_flat', 'defense_pct', 'damage_reduction', 'max_health', 'max_health_pct', 'dodge', 'gold', 'exp', 'item_drop', 'material_drop', 'rune_drop', 'lucky', 'strength', 'dexterity', 'intelligence', 'elemental_amp']);
    for (const b of Object.keys(totals)) {
      if (handled.has(b) || b.startsWith('damage_conversion_')) continue;
      const boost = stance === 'bulwark' && b === 'retaliation' ? 1.6 : 1;
      u += W(b) * 6 * Math.log1p(Math.max(0, +totals[b] || 0)) * boost;
    }
    /* потенциал тира: при прочих равных старший тир лучше (выше капы кузницы) */
    for (const i of list) u += .35 * (+i.tier || 0) + .15 * (+i.tier_level || 0);
    if (ctx && ctx.setThresholds && ctx.setThresholds.length) u *= 1 + .02 * setTierOf(list);
    return u;
  }

  function weaponDamageOf(item) {
    let v = 0;
    const addImp = (imp) => { if (imp && imp.type && (imp.type.includes('damage') || imp.type === 'physical_damage' || imp.type === 'magic_damage') && imp.value != null) v += +imp.value || 0; };
    addImp(item && item.implicit_bonus);
    addImp(item && item.secondary_implicit_bonus);
    for (const imp of (item && item.inherent_implicits) || []) addImp(imp);
    return v;
  }

  /* ---------------- Лучший набор из своих предметов (объективная модель v2) ---------------- */
  function bestBuild(input) {
    const { equipped, inventory, goal, cls, cfgAffixes } = input || {};
    const byName = cfgAffixIndex(cfgAffixes);
    const catalogByName = {};
    for (const it of (input && input.catalogItems) || []) if (it && it.name) catalogByName[it.name] = it;
    const ctx = {
      goal: goal || 'attack', cls, cfgByName: byName, catalogByName,
      gildedDrops: (input && input.gildedDrops) || null,
      primaryStats: (input && input.primaryStats) || null,
      setThresholds: (input && input.setThresholds) || null,
      overcapRatio: (input && input.overcapRatio != null) ? input.overcapRatio : 1,
      weaponRef: (input && input.weaponRef) || null,
      stance: (input && input.stance) || null,
      harmonyMax: (input && input.harmonyMax) || null,
      harmonyExp: (input && input.harmonyExp) || null,
      stanceBonusPct: (input && input.stanceBonusPct != null) ? input.stanceBonusPct : null,
      classMods: (input && input.classMods) || null,
      dashAttackAvg: 0, dashPetAvg: 0, refAIdx: 0, refPIdx: 0,
      scenarios: null, convNow: 0, dashFlatAvg: 0, petLeverage: 0, eqItems: null, refFlat: 0,
      petElement: null, elementalFactor: null, convPerAllSkill: 0, addsPerAllSkill: null, convCap: 100, eqAllSkills: 0,
    };
    const dash = (input && input.dash) || null;
    if (dash) {
      if (!ctx.weaponRef) {
        const wmax = dash.attackDamageBreakdown && dash.attackDamageBreakdown.weapon && dash.attackDamageBreakdown.weapon.max;
        if (wmax) ctx.weaponRef = +wmax;
      }
      const aa = dash.attackDamage;
      ctx.dashAttackAvg = aa && aa.min != null ? ((+aa.min || 0) + (+aa.max || 0)) / 2 : 0;
      ctx.dashPetAvg = +((dash.bonusStats || {}).petDamageFinalAvg) || 0;
      if (!ctx.stance) ctx.stance = dash.activeCombatStance || (dash.bonusStats || {}).combatStance || null;
      if (!ctx.harmonyMax) ctx.harmonyMax = dash.activeCombatStanceHarmonyMax || null;
    }
    ctx.petElement = (input && input.petElement) || null;
    ctx.elementalFactor = (input && input.elementalFactor != null) ? input.elementalFactor
      : elementalFactorOf(cls, dash || input || null);
    const equippedItems = (equipped || []).filter((i) => i && i.name && i.slot);
    ctx.baseTotals = anchorTotals(dash, equippedItems, ctx);
    const eqTotals = totalsOf(equippedItems, ctx);
    ctx.refAIdx = attackIdxOf(eqTotals, ctx);
    ctx.refPIdx = petIdxOf(eqTotals);
    ctx.eqItems = equippedItems;
    ctx.refFlat = Math.max(0, (+eqTotals.weapon_damage || 0) + (+eqTotals.jewelry_flat || 0));
    /* v4: сценарии навыков (текущий билд → потенциал) и рычаг конверсии из разбора питомца */
    let skillMeta = null;
    if (input && input.skillScenarios) skillMeta = input.skillScenarios;
    else if (input && input.clsEntry) {
      skillMeta = skillScenarios({
        clsEntry: input.clsEntry, skillLimits: input.skillLimits || null,
        dashConv: convFromDash(dash), currentRanks: input.skillRanks || null,
        currentPoints: input.skillPointsNow != null ? input.skillPointsNow : null,
        budgetPoints: dash && dash.level ? 1 + Math.floor(((+dash.level || 1) - 1) / 3) : null,
        allSkillsBonus: Math.round(+eqTotals.all_skills || 0),
      });
    }
    if (skillMeta) {
      ctx.scenarios = skillMeta.scenarios; ctx.convNow = skillMeta.convNow || 0;
      ctx.convPerAllSkill = skillMeta.convPerAllSkill || 0;
      ctx.addsPerAllSkill = skillMeta.addsPerAllSkill || null;
      ctx.convCap = skillMeta.capConv != null ? skillMeta.capConv : 100;
    }
    ctx.eqAllSkills = Math.max(0, +eqTotals.all_skills || 0);
    if (dash) {
      const bd = dash.attackDamageBreakdown || {};
      const bs = dash.bonusStats || {};
      ctx.dashFlatAvg = bd.baseMin != null ? ((+bd.baseMin || 0) + (+bd.baseMax || 0)) / 2 : (bd.weapon && bd.weapon.max ? +bd.weapon.max : 0);
      let pool = 0;
      for (const f of bs.petDamageFlatBreakdown || []) pool += +f.amount || 0;
      if (!(pool > 0)) pool = ctx.dashFlatAvg * 2;
      pool = Math.max(pool, ctx.dashFlatAvg * .25, 1);
      ctx.petLeverage = ctx.dashPetAvg > 0 ? Math.max(0, Math.min(5000, ctx.dashPetAvg / pool)) : 0;
    }
    /* быстрый скор предметов тоже видит потенциал конверсии: атака/оружие дороже для друида с пет-целью */
    if (skillMeta && skillMeta.convMax > skillMeta.convNow) {
      const boost = (skillMeta.convMax - skillMeta.convNow) / 100;
      const mods = { ...((ctx.classMods) || {}) };
      mods.attack_percent = (mods.attack_percent != null ? mods.attack_percent : 1) * (1 + boost * .9);
      mods.weapon_damage = (mods.weapon_damage != null ? mods.weapon_damage : 1) * (1 + boost * .9);
      mods.pet_damage = (mods.pet_damage != null ? mods.pet_damage : 1) * (1 + boost * .3);
      ctx.classMods = mods;
    }

    const all = []
      .concat(equippedItems.map((i) => ({ i, eq: true })))
      .concat((inventory || []).map((i) => ({ i, eq: false })))
      .filter((x) => x.i && x.i.name && x.i.slot && x.i.can_equip !== false);
    /* один предмет с одним id не должен встречаться дважды (надетая копия из dashboard +
       та же копия из инвентаря) — иначе пара колец «выбирает» один предмет дважды, и кольца крутятся */
    {
      const seenIds = new Set();
      for (const x of all) {
        const id = x.i.id;
        if (id == null) continue;
        const k = String(id);
        if (seenIds.has(k)) x.i = null; /* позже встреченная копия — дубль (надетая копия идёт первой) */
        else seenIds.add(k);
      }
      for (let i = all.length - 1; i >= 0; i--) if (!all[i].i) all.splice(i, 1);
    }
    ctx.dormantScale = 1; /* быстрый скор видит потенциал dormant-аффиксов после прокачки */
    const scored = all.map((x) => ({ ...x, sc: scoreItem(x.i, ctx) }));
    delete ctx.dormantScale; /* объектив набора считает текущую силу (×0.25) */
    const bySlot = {};
    for (const x of scored) (bySlot[x.i.slot] ||= []).push(x);
    const sortDesc = (arr) => arr.slice().sort((a, b) => b.sc.total - a.sc.total || (+b.i.tier || 0) - (+a.i.tier || 0) || (+b.i.level || 0) - (+a.i.level || 0));
    const currentBySlot = {};
    for (const x of scored.filter((x) => x.eq)) (currentBySlot[x.i.slot] ||= []).push(x);

    const curMap = {};
    for (const slot of SLOT_ORDER) {
      if (slot === 'ring') continue;
      curMap[slot] = sortDesc(currentBySlot[slot] || [])[0] || null;
    }
    const curRings = sortDesc(currentBySlot.ring || []);
    /* строки колец привязываем к реальным под-слотам, если сервер их отдаёт */
    const curRingsBySubSlot = curRings.slice().sort((a, b2) =>
      ((+a.i.equipped_sub_slot || 99) - (+b2.i.equipped_sub_slot || 99)) || sortDesc([a, b2]).indexOf(a) - sortDesc([a, b2]).indexOf(b2));
    /* надетые кольца по настоящим под-слотам (серверный equipped_sub_slot); если сервер
       под-слот не отдал — позиция в списке по скору. Индекс списка ≠ номер пальца,
       когда надето одно кольцо во 2-м пальце */
    const curRingsBySub = [null, null];
    curRingsBySubSlot.forEach((x, pos) => {
      const ss = +((x.i && x.i.equipped_sub_slot) != null ? x.i.equipped_sub_slot : NaN);
      const si = (ss === 1 || ss === 2) ? ss - 1 : pos;
      if (si >= 0 && si < 2 && !curRingsBySub[si]) curRingsBySub[si] = x;
    });
    const setItemsOf = (map, rings) => {
      const arr = [];
      for (const slot of SLOT_ORDER) {
        if (slot === 'ring') { for (const r of rings || []) if (r) arr.push(r.i); }
        else if (map[slot]) arr.push(map[slot].i);
      }
      return arr;
    };
    const objOf = (map, rings) => objectiveOf(setItemsOf(map, rings), ctx);
    const quickOf = (x) => (x ? x.sc.total : 0);
    const betterKey = (key, bestKey) => !bestKey || key[0] > bestKey[0] + 1e-9
      || (Math.abs(key[0] - bestKey[0]) <= 1e-9 && key[1] > bestKey[1]);

    let chosen = { ...curMap };
    let chosenRings = [curRings[0] || null, curRings[1] || null];
    /* два прохода жадного выбора по объективной функции всего набора */
    for (let pass = 0; pass < 2; pass++) {
      for (const slot of SLOT_ORDER) {
        if (slot === 'ring') {
          const top = sortDesc(bySlot.ring || []).slice(0, 12);
          let bestPair = [chosenRings[0], chosenRings[1]];
          let bestKey = null;
          const consider = (a, b) => {
            if (a && b && a.i.id != null && String(a.i.id) === String(b.i.id)) return;
            const key = [objOf(chosen, [a, b]), quickOf(a) + quickOf(b)];
            if (betterKey(key, bestKey)) { bestKey = key; bestPair = [a, b]; }
          };
          consider(null, null);
          for (const a of top) consider(a, null);
          for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) consider(top[i], top[j]);
          chosenRings = bestPair;
          continue;
        }
        if (slot === 'main_hand') {
          const weapPool = (arr) => {
            const byScore = sortDesc(arr).slice(0, 10);
            const seen = new Set(byScore.map((x) => String(x.i.id)));
            const byImplicit = arr.slice().sort((a, b2) => weaponDamageOf(b2.i) - weaponDamageOf(a.i)).slice(0, 3);
            for (const x of byImplicit) if (!seen.has(String(x.i.id))) { byScore.push(x); seen.add(String(x.i.id)); }
            return byScore;
          };
          const topMains = weapPool(bySlot.main_hand || []);
          const topOffs = weapPool(bySlot.off_hand || []);
          let best = null, bestKey = null;
          const consider = (m, o) => {
            const trial = { ...chosen, main_hand: m, off_hand: o };
            const key = [objOf(trial, chosenRings), quickOf(m) + quickOf(o)];
            if (betterKey(key, bestKey)) { bestKey = key; best = { m, o }; }
          };
          consider(null, null);
          for (const m of topMains) consider(m, null);
          for (const m of topMains.filter((x) => !x.i.two_handed)) for (const o of topOffs) consider(m, o);
          if (best) { chosen.main_hand = best.m; chosen.off_hand = best.o; }
          continue;
        }
        if (slot === 'off_hand') continue; /* решается вместе с main_hand */
        let bestX = chosen[slot], bestKey = [objOf(chosen, chosenRings), quickOf(chosen[slot])];
        const considerX = (x) => {
          const trial = { ...chosen, [slot]: x };
          const key = [objOf(trial, chosenRings), quickOf(x)];
          if (betterKey(key, bestKey)) { bestKey = key; bestX = x; }
        };
        considerX(null);
        for (const x of sortDesc(bySlot[slot] || [])) considerX(x);
        chosen[slot] = bestX;
      }
    }

    /* Раскладываем выбранную пару по под-слотам: кольцо, уже надетое в пальце N,
       остаётся в строке N (иначе пара, уже оптимальная как множество, но в обратном
       порядке, вечно показывала «надеть» на обоих кольцах и гоняла свапы по кругу).
       Новые кольца достраиваются в свободные под-слоты. Набор по объективу не меняется. */
    {
      const assigned = [null, null];
      for (const cr of chosenRings) {
        if (!cr) continue;
        const idx = curRingsBySub.findIndex((x) => x && String(x.i.id) === String(cr.i.id));
        if (idx >= 0 && !assigned[idx]) assigned[idx] = cr;
      }
      for (const cr of chosenRings) {
        if (!cr || assigned.includes(cr)) continue;
        const free = assigned.findIndex((a) => !a);
        if (free >= 0) assigned[free] = cr;
      }
      chosenRings = assigned;
    }

    const finalObj = objOf(chosen, chosenRings);
    const curObj = objOf(curMap, [curRings[0] || null, curRings[1] || null]);
    const rows = [];
    for (const slot of SLOT_ORDER) {
      if (slot === 'ring') {
        for (let n = 0; n < 2; n++) {
          const currentX = curRingsBySub[n] || null;
          const chosenX = chosenRings[n] || null;
          let verdict = 'empty';
          if (chosenX && currentX && String(chosenX.i.id) === String(currentX.i.id)) verdict = 'already';
          else if (chosenX && currentX) verdict = 'equip';
          else if (chosenX) verdict = 'equip-empty';
          else if (currentX) verdict = 'keep';
          let delta = 0;
          if (chosenX && currentX) {
            const ringsWith = chosenRings.map((r, idx) => (idx === n ? currentX : r));
            delta = Math.round((objOf(chosen, chosenRings) - objOf(chosen, ringsWith)) * 1000);
          } else if (chosenX) delta = Math.round(chosenX.sc.total);
          rows.push({
            slot: 'ring', slotIndex: n + 1, verdict,
            chosen: chosenX ? itemRef(chosenX.i, chosenX.sc) : null,
            current: currentX ? itemRef(currentX.i, currentX.sc) : null,
            delta,
            alternatives: sortDesc(bySlot.ring || []).filter((x) => !chosenX || String(x.i.id) !== String(chosenX.i.id)).slice(0, 2).map((x) => itemRef(x.i, x.sc)),
          });
        }
        continue;
      }
      const currentX = curMap[slot] || null;
      const chosenX = chosen[slot] || null;
      const blocked = slot === 'off_hand' && !chosenX && !!(chosen.main_hand && chosen.main_hand.i.two_handed);
      let verdict;
      if (blocked) verdict = 'blocked';
      else if (chosenX && currentX && String(chosenX.i.id) === String(currentX.i.id)) verdict = 'already';
      else if (chosenX && currentX) verdict = 'equip';
      else if (chosenX) verdict = 'equip-empty';
      else if (currentX) verdict = 'keep';
      else verdict = 'empty';
      let delta = 0;
      if (chosenX && currentX) {
        const withCurrent = { ...chosen, [slot]: currentX };
        delta = Math.round((objOf(chosen, chosenRings) - objOf(withCurrent, chosenRings)) * 1000);
      } else if (chosenX) delta = Math.round(chosenX.sc.total);
      rows.push({
        slot, verdict,
        chosen: chosenX ? itemRef(chosenX.i, chosenX.sc) : null,
        current: currentX ? itemRef(currentX.i, currentX.sc) : null,
        delta,
        alternatives: sortDesc(bySlot[slot] || []).filter((x) => !chosenX || String(x.i.id) !== String(chosenX.i.id)).slice(0, 2).map((x) => itemRef(x.i, x.sc)),
      });
    }
    rows.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot) || (a.slotIndex || 0) - (b.slotIndex || 0));
    return {
      rows,
      currentScore: Math.round(curObj * 1000),
      chosenScore: Math.round(finalObj * 1000),
      goal: goal || 'attack',
      defenseFactor: defenseFactorOf(goal || 'attack', cls, ctx.stance),
      elementalFactor: ctx.elementalFactor, petElement: ctx.petElement || null,
      skillMeta: skillMeta ? {
        convNow: Math.round(skillMeta.convNow * 10) / 10, convMax: Math.round(skillMeta.convMax * 10) / 10,
        capConv: skillMeta.capConv,
        scenarios: skillMeta.scenarios.map((sc) => ({ key: sc.key, weight: Math.round(sc.weight * 100) / 100, conv: Math.round(sc.conv * 10) / 10 })),
      } : null,
    };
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
  /* ---------------- План аффиксов (v6): заполнить пустые слоты, перековать слабые, ретайп дроп-бонуса ---------------- */
  function affixPlan(input) {
    const items = (input && input.items) || [];
    const goal = (input && input.goal) || 'attack';
    const cls = input && input.cls;
    const stance = (input && input.stance) || null;
    const cfgAffixes = (input && input.cfgAffixes) || [];
    const byName = cfgAffixIndex(cfgAffixes);
    const forgeCfg = (input && input.forge) || {};
    const fillCosts = (forgeCfg.forge && forgeCfg.forge.fill_costs) || {};
    const retypeCfg = (forgeCfg.itemization && forgeCfg.itemization.drop_bonus_retype) || {};
    const gildedDrops = (input && input.gildedDrops) || (forgeCfg.itemization && forgeCfg.itemization.drop_bonuses) || null;
    const matsHave = (input && input.matsHave) || {};
    const goldHave = input && input.goldHave != null ? +input.goldHave : null;
    const ctx = { goal, cls, cfgByName: byName, gildedDrops, stance };
    const defF = defenseFactorOf(goal, cls, stance);
    const effW = (bucket) => weightOf(bucket, goal, cls) * (DEFENSE_BUCKETS.has(bucket) ? defF : 1);
    const retypeTarget = { attack: 'fierce', pet: 'companions', hybrid: 'fierce', retaliation: 'thorned', sustain: 'thorned', economy: 'fierce' }[goal] || 'fierce';
    const out = [];
    for (const item of items) {
      if (!item || !item.slot) continue;
      const base = {
        id: item.id != null ? item.id : null, name: item.name || '', slot: item.slot,
        tier: +item.tier || 0, level: +item.level || 0,
      };
      const contrib = contributionsOf(item, ctx);
      const present = new Set(Object.keys(contrib));
      const slotsTotal = +item.affix_slots || (item.affixes || []).length;
      const filled = item.affix_slots_filled != null ? +item.affix_slots_filled : (item.affixes || []).length;
      const empty = Math.max(0, slotsTotal - filled);
      if (empty > 0) {
        const targets = targetAffixes({ slot: item.slot, goal, cls, cfgAffixes, limit: 6 })
          .filter((t) => !present.has(t.bucket));
        const want = targets[0] || null;
        const fc = fillCosts[String(Math.min(5, Math.max(1, +item.tier || 1)))] || null;
        for (let i = 0; i < empty; i++) {
          out.push({
            ...base, kind: 'fill', slotIndex: i + 1,
            wantName: want ? want.name : '', wantBucket: want ? want.bucket : '',
            essence: fc ? fc.material : '', essenceQty: fc ? +fc.quantity || 1 : 0,
            essenceHave: fc ? Math.max(0, +matsHave[fc.material] || 0) : 0,
            gold: fc ? +fc.gold || 0 : null,
            affordable: !!(fc && goldHave != null && goldHave >= (+fc.gold || 0) && (+matsHave[fc.material] || 0) >= (+fc.quantity || 1)),
          });
        }
      }
      for (const af of item.affixes || []) {
        if (!af || af.dormant) continue;
        const bucket = bucketOf(statKeyOfAffix(af, byName));
        if (!bucket || bucket.startsWith('damage_conversion_')) continue;
        const w = effW(bucket);
        const q = af.roll_quality != null ? +af.roll_quality : null;
        if (w <= .2 || (q != null && q < .34 && w < .5)) {
          out.push({
            ...base, kind: 'reroll', slotIndex: af.slot_index != null ? +af.slot_index : null,
            affixName: af.name || '', bucket, weight: Math.round(w * 100) / 100,
            quality: q != null ? Math.round(q * 100) / 100 : null,
          });
        }
      }
      if (item.drop_bonus_type) {
        const dbStat = DROP_STAT[item.drop_bonus_type] || item.drop_bonus_type;
        const dbBucket = bucketOf(dbStat);
        const dbW = effW(dbBucket);
        if (dbW <= .2 && retypeCfg.costs) {
          const bt = +item.drop_bonus_tier || 0;
          const baseCost = retypeCfg.costs[String(bt)] != null ? +retypeCfg.costs[String(bt)] : null;
          const mult = 1 + (+retypeCfg.level_scaling || 0) * Math.floor((+item.level || 0) / (+retypeCfg.level_step || 25));
          const gold = baseCost != null ? Math.round(baseCost * mult) : null;
          out.push({
            ...base, kind: 'retype', fromType: item.drop_bonus_type, toType: retypeTarget,
            fromBucket: dbBucket, value: +item.drop_bonus_value || 0,
            gold, affordable: gold != null && goldHave != null && goldHave >= gold,
          });
        }
      }
    }
    return out.slice(0, (input && input.limit) || 14);
  }

  function upgradePlan(input) {
    const { equipped, forge, matsHave, goldHave, goal, cls, cfgAffixes, limit, catalogItems, gildedDrops } = input || {};
    const byName = cfgAffixIndex(cfgAffixes);
    const catalogByName = {};
    for (const it of catalogItems || []) if (it && it.name) catalogByName[it.name] = it;
    const ctx = { goal: goal || 'attack', cls, cfgByName: byName, catalogByName, gildedDrops: gildedDrops || null, dormantScale: 1 };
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
    contributionsOf, anchorTotals, objectiveOf, totalsOf, attackIdxOf, petIdxOf, setTierOf, setBonusesFor, weightOf,
    skillEffectsAt, skillScenarios, convFromDash, defenseFactorOf, elementalFactorOf, gildOf,
    nextUpgrade, upgradePlan, affixPlan,
    runeScore, runePlan,
    GOAL_WEIGHTS,
  };
  global.IA = global.IA || {};
  global.IA.optimizer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
