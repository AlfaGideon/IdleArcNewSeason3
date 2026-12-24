/* «Сейчас»: чистый движок персональных шагов + история прогресса.
   Без DOM и без IA.* — только входные данные (dashboard/конфиг/живые ответы).
   Загружается обычным <script> (window.IA.nextSteps), в Node — через module.exports,
   поэтому tools/test-now.mjs гоняет его без браузера. */
(function (global) {
  'use strict';

  const L = (lang, ru, en) => (lang === 'en' ? en : ru);
  const fmt = (n, lang) => {
    if (n == null || isNaN(+n)) return '—';
    return (+n).toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU', { maximumFractionDigits: 0 });
  };
  const numOrNull = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);
  const titleCase = (s) => String(s || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  /* ---------------- ML и гейты ---------------- */
  function mlProgress(dash) {
    const kp = (dash && dash.monsterLevelProgress) || {};
    const kills = numOrNull(kp.kills), req = numOrNull(kp.kills_required);
    if (kills == null || req == null || req <= 0) return null;
    return { kills, required: req, left: Math.max(0, req - kills), pct: Math.min(100, Math.round((kills / req) * 100)) };
  }

  const GATE_NAME = {
    gear: ['Экипировка', 'Gear'], dungeon: ['Подземелье', 'Dungeon'], pets: ['Питомцы', 'Pets'],
    forge: ['Кузница', 'Forge'], star_map: ['Карта звёзд', 'Star Map'], class_skills: ['Навыки класса', 'Class skills'],
    time_boosts: ['Тайм-бусты', 'Time boosts'], boss: ['Босс', 'Boss'], runes: ['Руны', 'Runes'],
    gems: ['Гемы', 'Gems'], mastery: ['Мастерство', 'Mastery'],
    trinket_1: ['1-й слот тринкета', 'Trinket slot 1'], trinket_2: ['2-й слот тринкета', 'Trinket slot 2'],
    trinket_3: ['3-й слот тринкета', 'Trinket slot 3'],
    gem_socket_1: ['1-й сокет гема', 'Gem socket 1'], gem_socket_2: ['2-й сокет гема', 'Gem socket 2'],
    gem_socket_3: ['3-й сокет гема', 'Gem socket 3'], gem_socket_4: ['4-й сокет гема', 'Gem socket 4'],
    pet_evolve: ['Эволюция питомца', 'Pet evolve'],
  };
  const GATE_EXTRA = [
    { ml: 30, key: 'trinket_1' }, { ml: 100, key: 'trinket_2' }, { ml: 185, key: 'trinket_3' },
    { ml: 20, key: 'gem_socket_1' }, { ml: 65, key: 'gem_socket_2' }, { ml: 115, key: 'gem_socket_3' }, { ml: 160, key: 'gem_socket_4' },
    { ml: 100, key: 'pet_evolve' },
  ];
  function allGates(locks) {
    const out = [], seen = new Set();
    for (const [k, v] of Object.entries(locks || {})) {
      const ml = v && numOrNull(v.monster_level);
      if (ml == null || seen.has(k)) continue;
      seen.add(k); out.push({ ml, key: k });
    }
    for (const g of GATE_EXTRA) if (!seen.has(g.key)) { seen.add(g.key); out.push({ ...g }); }
    return out.sort((a, b) => a.ml - b.ml);
  }
  function nextGate(ml, locks) {
    return allGates(locks).find((g) => ml < g.ml) || null;
  }
  const gateLabel = (key, lang) => {
    const n = GATE_NAME[key];
    return n ? L(lang, n[0], n[1]) : titleCase(key);
  };

  /* ---------------- Глава гида ---------------- */
  function guideChapter(ml, chapters) {
    const list = (chapters || []).slice().sort((a, b) => a.until_monster_level - b.until_monster_level);
    if (!list.length) return null;
    const cur = list.find((c) => ml < c.until_monster_level) || list[list.length - 1];
    const goals = (cur.goals || []).filter((g) => !g.side);
    return {
      key: cur.key, until: cur.until_monster_level,
      goals: goals.map((g) => g.key), goalsCount: goals.length,
      reward: cur.reward || null,
      isLast: cur === list[list.length - 1],
      passed: ml >= cur.until_monster_level,
    };
  }

  /* ---------------- Снаряжение ---------------- */
  function floorTier(table, ml) {
    let tier = 1;
    for (const [k, v] of Object.entries(table || {})) if (ml >= +k) tier = Math.max(tier, +v || tier);
    return tier;
  }
  function weakestGear(items, floor) {
    return (items || [])
      .filter((i) => i && i.name && numOrNull(i.tier) != null && +i.tier < floor)
      .slice()
      .sort((a, b) => (+a.tier - +b.tier) || ((+a.level || 0) - (+b.level || 0)) || ((+a.awaken_level || 0) - (+b.awaken_level || 0)))
      .slice(0, 3)
      .map((i) => ({
        name: i.name, slot: i.slot || '', tier: +i.tier,
        level: numOrNull(i.level) ?? 0, awaken: numOrNull(i.awaken_level) ?? 0,
        tierLevel: numOrNull(i.tier_level) ?? 0,
      }));
  }

  /* Следующий шаг кузницы по предмету: цены — та же логика, что в view-forge.js. */
  function nextUpgrade(item, forge, haveMats, goldHave) {
    if (!item || !forge) return null;
    const it = forge.itemization || {};
    const tier = +item.tier, level = +item.level || 1, awaken = +item.awaken || 0;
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
      goldCost = forge.gold?.fixed_prices?.awaken ?? null;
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

  /* ---------------- Карта звёзд (ответ /api/constellations?stats=0) ---------------- */
  function hexPopcount(hex) {
    let n = 0;
    for (const ch of String(hex || '')) {
      const v = parseInt(ch, 16);
      if (isNaN(v)) continue;
      let x = v; while (x) { n += x & 1; x >>= 1; }
    }
    return n;
  }
  function constellationsSummary(data) {
    const map = data && data.map;
    if (!map || !Array.isArray(map.chapters)) return null;
    let stars = 0, beacons = 0;
    for (const row of map.chapters) { stars += hexPopcount(row.stars); beacons += (row.beacons || []).length; }
    return {
      current: numOrNull(map.current) ?? 0, chaptersCount: map.chapters.length,
      stars, beacons, pack: !!map.pack, level: numOrNull(data.level),
    };
  }

  /* ---------------- Дифф навыков: живые ранги vs приоритеты планировщика ---------------- */
  function skillDiff(skillsLive, priorities, maxById) {
    if (!skillsLive || !priorities) return null;
    const ranks = skillsLive.characterClassSkills || {};
    const missing = [];
    for (const tree of priorities || []) {
      for (const top of (tree && tree.top) || []) {
        const rank = +(ranks[top.id] || 0);
        const max = maxById && maxById[top.id] != null ? +maxById[top.id] : null;
        if (max != null ? rank < max : rank === 0) {
          missing.push({ tree: tree.name || '', name: top.name, id: top.id, rank, max });
        }
      }
    }
    return { missing: missing.slice(0, 6), totalMissing: missing.length };
  }

  /* ---------------- Дифф карты звёзд: взятые силы vs официальная сборка ---------------- */
  const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  function resolvePower(powers, id) {
    for (const [k, p] of Object.entries(powers || {})) {
      if (slugify(p.name) === id) return { key: k, name: p.name };
    }
    if (powers && powers[id]) return { key: id, name: powers[id].name };
    return { key: null, name: titleCase(id) };
  }
  function starmapDiff(constellationsData, build, powers) {
    const map = constellationsData && constellationsData.map;
    if (!map || !Array.isArray(map.chapters) || !build) return null;
    const chosen = (map.chapters || []).map((r) => r.power).filter(Boolean);
    const chosenKeys = new Set(chosen);
    const chosenSlugs = new Set(chosen.map((id) => slugify((powers && powers[id] && powers[id].name) || id)));
    const keystones = [];
    for (const step of build.steps || []) {
      if (!step.keystone) continue;
      const r = resolvePower(powers, step.keystone);
      const taken = (r.key && chosenKeys.has(r.key)) || chosenSlugs.has(slugify(r.name));
      keystones.push({ id: step.keystone, name: r.name, taken });
    }
    const missing = keystones.filter((k) => !k.taken);
    return {
      buildName: build.name_en || build.id, buildId: build.id || null,
      missing: missing.slice(0, 3), missingCount: missing.length,
      takenCount: keystones.length - missing.length, totalKeystones: keystones.length,
    };
  }

  /* ---------------- Триаж инвентаря: надеть / в разбор / на перековку ---------------- */
  const normItem = (i) => ({
    name: i.name, slot: i.slot || '', tier: +i.tier || 0,
    level: +i.level || 0, awaken: +i.awaken_level || 0, tierLevel: +i.tier_level || 0,
  });
  const scoreOf = (i) => [+i.tier || 0, +i.level || 0, +i.awaken_level || 0, +i.tier_level || 0];
  const cmpScore = (a, b) => {
    const sa = scoreOf(a), sb = scoreOf(b);
    for (let k = 0; k < 4; k++) { if (sa[k] !== sb[k]) return sa[k] - sb[k]; }
    return 0;
  };
  function saleGold(it) {
    const s = it.sale_cost;
    if (typeof s === 'number') return s;
    if (s && typeof s === 'object') return Object.entries(s).reduce((sum, [k, v]) => (/gold/i.test(k) && typeof v === 'number' ? sum + v : sum), 0);
    return 0;
  }
  function inventoryTriage(items, equipped, floor) {
    const uneq = (items || []).filter((i) => i && i.name && !i.equipped);
    const eq = (equipped || []).filter((i) => i && i.name);
    const eqBySlot = {};
    for (const e of eq) (eqBySlot[e.slot] ||= []).push(e);
    const mainTwoHanded = (eqBySlot.main_hand || []).some((e) => e.two_handed);
    const upgrades = [];
    for (const cand of uneq) {
      if (cand.can_equip === false || !cand.slot) continue;
      if (cand.slot === 'off_hand' && mainTwoHanded) continue;
      const currents = (eqBySlot[cand.slot] || []).slice().sort(cmpScore);
      const current = currents[0] || null;
      if (!current || cmpScore(cand, current) > 0) {
        upgrades.push({ candidate: normItem(cand), current: current ? normItem(current) : null, slot: cand.slot });
      }
    }
    // По одному лучшему кандидату на слот: иначе пустой слот плодит дубли одного предмета.
    const bestBySlot = new Map();
    for (const u of upgrades) {
      const prev = bestBySlot.get(u.slot);
      if (!prev || cmpScore(u.candidate, prev.candidate) > 0) bestBySlot.set(u.slot, u);
    }
    upgrades.length = 0;
    upgrades.push(...bestBySlot.values());
    upgrades.sort((a, b) => cmpScore(b.candidate, a.candidate));
    const salvage = uneq.filter((i) => !i.locked && +i.tier < floor);
    const groups = new Map();
    for (const i of uneq) {
      if (i.locked) continue;
      const key = i.name + '|' + i.slot + '|' + i.tier;
      const g = groups.get(key) || { name: i.name, slot: i.slot || '', tier: +i.tier || 0, count: 0 };
      g.count++; groups.set(key, g);
    }
    return {
      upgrades: upgrades.slice(0, 3), upgradesCount: upgrades.length,
      salvageCount: salvage.length, salvageGold: salvage.reduce((s, i) => s + saleGold(i), 0),
      reforge: [...groups.values()].filter((g) => g.count >= 3).sort((a, b) => b.count - a.count),
      scanned: uneq.length,
    };
  }

  /* ---------------- Подземелье ---------------- */
  function dungeonReady(dungeon, nowSec) {
    if (!dungeon) return null;
    const left = dungeon.isDungeonOnCooldown && dungeon.dungeonCooldownExpirationTime
      ? Math.max(0, dungeon.dungeonCooldownExpirationTime - (nowSec ?? Date.now() / 1000)) : 0;
    return { ready: left <= 0, leftSec: Math.round(left), tickets: numOrNull(dungeon.dungeon_tickets) };
  }

  /* ---------------- История прогресса ---------------- */
  const history = {
    snapshot(dash, atMs) {
      const d = dash || {};
      return {
        at: atMs, char: d.characterId ?? null, cls: numOrNull(d.characterClassId),
        level: numOrNull(d.level), ml: numOrNull(d.monsterLevel),
        gold: numOrNull(d.goldAmount), rubies: numOrNull(d.rubyAmount),
        eggs: numOrNull(d.petEggsAmount), arc: numOrNull(d.arcstone ?? d.account_arcstone),
        kills: numOrNull(d.monsterLevelProgress && d.monsterLevelProgress.kills),
        gs: numOrNull(d.gear_score),
      };
    },
    /* Автосинк в ядре ходит каждые 30 с: снимок внутри окна дедупа заменяет предыдущий,
       чтобы история не раздувалась дублями одного состояния. */
    merge(list, snap, opts) {
      const { max = 400, dedupeMs = 10 * 60 * 1000 } = opts || {};
      const out = (list || []).filter((s) => s && s.at != null).slice().sort((a, b) => a.at - b.at);
      if (!snap || snap.at == null) return out;
      const prev = out[out.length - 1];
      // Окно не скользящее: метка бакета фиксируется первым снимком, иначе вечный
      // 30-секундный автосинк никогда не даст истории пополняться.
      if (prev && snap.char === prev.char && snap.at - prev.at < dedupeMs && snap.at >= prev.at) out[out.length - 1] = { ...snap, at: prev.at };
      else out.push(snap);
      out.sort((a, b) => a.at - b.at);
      return out.length > max ? out.slice(out.length - max) : out;
    },
    deltaSince(list, field, days, nowMs) {
      const s = (list || []).filter((x) => x && x.at != null && numOrNull(x[field]) != null).sort((a, b) => a.at - b.at);
      if (s.length < 2) return null;
      const target = nowMs - days * 86400000;
      let from = s[0];
      for (const x of s) { if (x.at <= target) from = x; else break; }
      const to = s[s.length - 1];
      if (to.at - from.at < 60000) return null;
      return { field, fromAt: from.at, toAt: to.at, from: +from[field], to: +to[field], diff: +to[field] - +from[field] };
    },
    series(list, field, maxPoints) {
      const s = (list || []).filter((x) => x && x.at != null && numOrNull(x[field]) != null).sort((a, b) => a.at - b.at);
      const lim = maxPoints || 48;
      if (s.length <= lim) return s.map((x) => ({ at: x.at, v: +x[field] }));
      const step = (s.length - 1) / (lim - 1), out = [];
      for (let i = 0; i < lim; i++) out.push(s[Math.round(i * step)]);
      return out.map((x) => ({ at: x.at, v: +x[field] }));
    },
  };

  /* ==================== Сборка шагов ==================== */
  function compute(ctx) {
    const { dash, lang } = ctx || {};
    if (!dash) return [];
    const steps = [];
    const ml = numOrNull(dash.monsterLevel) ?? 1;

    /* --- ML-прогресс --- */
    const kp = mlProgress(dash);
    if (kp) steps.push({
      id: 'ml', pri: 10, view: 'battle',
      title: L(lang, `Следующий ML ${ml + 1}`, `Next ML ${ml + 1}`),
      text: kp.left > 0
        ? L(lang, `Осталось ${fmt(kp.left, lang)} киллов из ${fmt(kp.required, lang)} — это ближайший общий гейт прогресса.`, `Only ${fmt(kp.left, lang)} kills left of ${fmt(kp.required, lang)} — the nearest overall progress gate.`)
        : L(lang, 'Лимит киллов набран — ML должен подняться при следующем бое.', 'Kill quota reached — ML should rise after the next fight.'),
      progress: { value: kp.kills, max: kp.required, label: `${fmt(kp.kills, lang)} / ${fmt(kp.required, lang)}` },
      facts: [{ label: L(lang, 'Монстр-уровень', 'Monster level'), value: String(ml) }],
      chips: [],
    });

    /* --- Свободные очки навыков --- */
    const freePts = ctx.skills && numOrNull(ctx.skills.availableSkillPoints);
    if (freePts && freePts > 0) steps.push({
      id: 'skills', pri: 12, view: 'skills',
      title: L(lang, `Свободны ${fmt(freePts, lang)} очк. навыков`, `${fmt(freePts, lang)} skill points free`),
      text: L(lang, 'Вложи их по приоритету класса — сначала ранние ступени и ульты.', 'Spend them by class priority — early tiers and ultimates first.'),
      facts: [], chips: [{ text: `★ ${fmt(freePts, lang)}`, cls: 'violet' }],
    });

    /* --- Дифф навыков vs приоритеты --- */
    const sd = skillDiff(ctx.skills, ctx.skillPriorities, ctx.skillMaxById);
    if (sd && sd.missing.length) steps.push({
      id: 'skills-diff', pri: 13, view: 'skills',
      title: L(lang, `Приоритетные навыки не докачаны: ${sd.totalMissing}`, `Priority skills under-leveled: ${sd.totalMissing}`),
      text: L(lang,
        'Топ-навыки деревьев по приоритету планировщика отстают от максимума — докачай в этом порядке.',
        'Planner top skills lag behind max ranks — level them in this order.'),
      facts: sd.missing.map((m) => ({
        label: `${m.name} · ${m.tree}`,
        value: m.max != null ? `${fmt(m.rank, lang)} / ${fmt(m.max, lang)}` : `${fmt(m.rank, lang)}`,
      })),
      chips: [],
    });

    /* --- Слабое снаряжение --- */
    const floor = floorTier(ctx.floorTierTable, ml);
    const weak = weakestGear(dash.characterEquippedItems, floor);
    if (weak.length) {
      const first = weak[0];
      const rec = ctx.recommendBySlot && ctx.recommendBySlot[first.slot];
      const recTxt = rec && rec.name && rec.name !== first.name
        ? L(lang, ` По советнику на ML ${ml} в этот слот лучше: ${rec.name} (T${rec.tier}).`, ` Advisor pick for ML ${ml} in this slot: ${rec.name} (T${rec.tier}).`)
        : '';
      steps.push({
        id: 'gear', pri: 15, view: 'equip',
        title: L(lang, `Слабые слоты ниже T${floor}`, `Weak slots below T${floor}`),
        text: L(lang, `Надетое ниже этажного тира для ML ${ml}: `, `Equipped below the floor tier for ML ${ml}: `)
          + weak.map((w) => `${w.name} (T${w.tier}, ур. ${w.level})`).join(' · ') + '.' + recTxt,
        facts: weak.map((w) => ({
          label: L(lang, `Слот ${titleCase(w.slot)}`, `Slot ${titleCase(w.slot)}`),
          value: `${w.name} · T${w.tier} · ${L(lang, 'ур.', 'lv.')} ${w.level}` + (w.awaken ? ` · Awaken ${w.awaken}` : ''),
        })),
        chips: [{ text: L(lang, `Этажный тир при ML ${ml}: T${floor}`, `Floor tier at ML ${ml}: T${floor}`), cls: 'gold' }],
      });

      /* --- Следующая прокачка слабейшего --- */
      const up = ctx.forge && nextUpgrade(first, ctx.forge, dash.craftingMaterials || {}, dash.goldAmount);
      if (up) {
        const matName = (slug) => (ctx.matNames && ctx.matNames[slug]) || slug;
        const matTxt = up.mats.map((m) => `${fmt(m.have, lang)}/${fmt(m.need, lang)}× ${matName(m.slug)}`).join(', ') || '—';
        const farm = up.mats.filter((m) => m.have < m.need)
          .map((m) => ctx.farmBySlug && ctx.farmBySlug[m.slug]).filter(Boolean).flat();
        const farmTxt = farm.length
          ? L(lang, ` Фарми недостачу: ${[...new Set(farm)].join(', ')}.`, ` Farm the shortage: ${[...new Set(farm)].join(', ')}.`)
          : '';
        const what = up.action === 'level'
          ? L(lang, `уровень ${up.from.level} → ${up.from.level + 1}`, `level ${up.from.level} → ${up.from.level + 1}`)
          : up.action === 'tier'
            ? L(lang, `тир T${up.from.tier} → T${up.from.tier + 1}`, `tier T${up.from.tier} → T${up.from.tier + 1}`)
            : `Awaken ${up.from.awaken} → ${up.from.awaken + 1}`;
        steps.push({
          id: 'forge', pri: 16, view: 'forge',
          title: up.affordable
            ? L(lang, `Можешь прокачать: ${first.name}`, `You can afford: ${first.name}`)
            : L(lang, `Не хватает на прокачку: ${first.name}`, `Short for upgrading: ${first.name}`),
          text: L(lang, `Следующий шаг (${what}): золото ${fmt(up.goldHave, lang)}/${fmt(up.goldCost, lang)}, материалы ${matTxt}.`, `Next step (${what}): gold ${fmt(up.goldHave, lang)}/${fmt(up.goldCost, lang)}, materials ${matTxt}.`) + farmTxt,
          facts: up.mats.map((m) => ({
            label: matName(m.slug),
            value: `${fmt(m.have, lang)} / ${fmt(m.need, lang)}` + (m.have >= m.need ? ' ✓' : ''),
          })),
          chips: [{ text: up.affordable ? L(lang, 'по карману', 'affordable') : L(lang, 'не хватает', 'short'), cls: up.affordable ? 'good' : 'bad' }],
        });
      }
    }

    /* --- Триаж инвентаря --- */
    if (ctx.inventoryItems) {
      const tr = inventoryTriage(ctx.inventoryItems, dash.characterEquippedItems, floor);
      if (tr.upgradesCount || tr.salvageCount || tr.reforge.length) {
        const bits = [];
        if (tr.upgradesCount) bits.push(L(lang, `кандидатов надеть сильнее текущего: ${fmt(tr.upgradesCount, lang)}`, `${fmt(tr.upgradesCount, lang)} upgrade candidates over what you wear`));
        if (tr.salvageCount) bits.push(L(lang, `в разбор ниже T${floor}: ${fmt(tr.salvageCount, lang)} шт`, `${fmt(tr.salvageCount, lang)} items below T${floor} to salvage`));
        if (tr.reforge.length) bits.push(L(lang, `групп на перековку (3+ одинаковых): ${fmt(tr.reforge.length, lang)}`, `${fmt(tr.reforge.length, lang)} reforge-ready groups (3+ identical)`));
        steps.push({
          id: 'inventory', pri: 38, view: 'storage',
          title: L(lang, 'Разбор хранилища', 'Storage triage'),
          text: L(lang,
            `Просмотрено предметов: ${fmt(tr.scanned, lang)}. Найдено: ${bits.join('; ')}. Проверь в Хранилище перед любыми действиями — приложение ничего не отправляет.`,
            `Scanned: ${fmt(tr.scanned, lang)} items. Found: ${bits.join('; ')}. Review in Storage before acting — the app sends nothing.`),
          facts: [
            ...tr.upgrades.map((u) => ({
              label: L(lang, `Надеть в слот ${titleCase(u.slot)}`, `Equip into ${titleCase(u.slot)}`),
              value: `${u.candidate.name} (T${u.candidate.tier}, ур. ${u.candidate.level})` + (u.current ? L(lang, ` вместо ${u.current.name} (T${u.current.tier})`, ` over ${u.current.name} (T${u.current.tier})`) : L(lang, ' — слот пуст', ' — slot empty')),
            })),
            ...(tr.salvageCount ? [{ label: L(lang, `В разбор (ниже T${floor})`, `Salvage (below T${floor})`), value: `${fmt(tr.salvageCount, lang)} ${L(lang, 'шт', 'items')}` + (tr.salvageGold ? ` · ~${fmt(tr.salvageGold, lang)} ${L(lang, 'золота', 'gold')}` : '') }] : []),
            ...tr.reforge.slice(0, 2).map((g) => ({
              label: L(lang, 'Перековка', 'Reforge'),
              value: `${g.name} ×${fmt(g.count, lang)} (T${g.tier})`,
            })),
          ],
          chips: [],
        });
      }
    }

    /* --- Следующий ML-гейт --- */
    const gate = nextGate(ml, ctx.guideLocks);
    if (gate) steps.push({
      id: 'gate', pri: 20, view: 'progress',
      title: L(lang, `Следующее открытие: ML ${gate.ml}`, `Next unlock: ML ${gate.ml}`),
      text: L(lang, `«${gateLabel(gate.key, lang)}» откроется на ML ${gate.ml} — осталось ${gate.ml - ml} ML.`, `"${gateLabel(gate.key, lang)}" unlocks at ML ${gate.ml} — ${gate.ml - ml} ML to go.`),
      facts: [], chips: [{ text: `ML ${gate.ml}`, cls: 'plain' }],
    });

    /* --- Глава гида --- */
    const ch = guideChapter(ml, ctx.guideChapters);
    if (ch) steps.push({
      id: 'guide', pri: 25, view: 'progress',
      title: L(lang, `Глава гида: ${titleCase(ch.key)} · до ML ${ch.until}`, `Guide chapter: ${titleCase(ch.key)} · until ML ${ch.until}`),
      text: L(lang,
        `В главе ${ch.goalsCount} основных целей${ch.goals.length ? ': ' + ch.goals.slice(0, 4).map(titleCase).join(', ') : ''}. Отмечай выполненное в «Прогрессе».`,
        `${ch.goalsCount} main goals in this chapter${ch.goals.length ? ': ' + ch.goals.slice(0, 4).map(titleCase).join(', ') : ''}. Tick them off in Progress.`),
      facts: [], chips: ch.reward && (ch.reward.rubies || ch.reward.pet_eggs)
        ? [{ text: [ch.reward.rubies ? `${fmt(ch.reward.rubies, lang)} ${L(lang, 'руб.', 'rub.')}` : '', ch.reward.pet_eggs ? `${fmt(ch.reward.pet_eggs, lang)} ${L(lang, 'яиц', 'eggs')}` : ''].filter(Boolean).join(' · '), cls: 'gold' }]
        : [],
    });

    /* --- Подземелье готово --- */
    const dg = dungeonReady(ctx.dungeon, ctx.nowSec);
    if (dg && dg.ready) steps.push({
      id: 'dungeon', pri: 30, view: 'acts',
      title: L(lang, 'Подземелье готово', 'Dungeon ready'),
      text: L(lang, 'Кулдаун пуст — можно сходить в поход за золотом и материалами.', 'Cooldown is empty — run a dungeon for gold and materials.'),
      facts: dg.tickets != null ? [{ label: L(lang, 'Билеты', 'Tickets'), value: fmt(dg.tickets, lang) }] : [],
      chips: [{ text: L(lang, 'готово', 'ready'), cls: 'good' }],
    });

    /* --- Карта звёзд + дифф с официальной сборкой --- */
    const sm = constellationsSummary(ctx.constellations);
    if (sm) {
      const diff = starmapDiff(ctx.constellations, ctx.recommendedBuild, ctx.smPowers);
      const missingTxt = diff && diff.missing.length
        ? L(lang, ` Не взяты силы официальной сборки: ${diff.missing.map((m) => m.name).join(', ')}.`, ` Missing official-build powers: ${diff.missing.map((m) => m.name).join(', ')}.`)
        : diff && diff.totalKeystones
          ? L(lang, ' Все ключевые силы официальной сборки взяты.', ' All official-build keystone powers are taken.')
          : '';
      steps.push({
        id: 'starmap', pri: 35, view: 'starmap',
        title: L(lang, `Карта звёзд: глава ${sm.current + 1}`, `Star map: chapter ${sm.current + 1}`),
        text: L(lang,
          `Зажжено звёзд: ${fmt(sm.stars, lang)}, маяков: ${fmt(sm.beacons, lang)}.`,
          `Stars lit: ${fmt(sm.stars, lang)}, beacons: ${fmt(sm.beacons, lang)}.`) + missingTxt,
        facts: [
          { label: L(lang, 'Текущая глава', 'Current chapter'), value: String(sm.current + 1) },
          ...(sm.level != null ? [{ label: L(lang, 'Очки карты', 'Map points'), value: fmt(sm.level, lang) }] : []),
          ...(diff ? [
            { label: L(lang, 'Официальная сборка', 'Official build'), value: diff.buildName },
            { label: L(lang, 'Силы пересечения', 'Crossing powers'), value: `${diff.takenCount} / ${diff.totalKeystones}` },
          ] : []),
        ],
        chips: diff && diff.missing.length ? [{ text: L(lang, `нет ${fmt(diff.missingCount, lang)} сил`, `${fmt(diff.missingCount, lang)} powers missing`), cls: 'bad' }] : [],
      });
    }

    return steps.sort((a, b) => a.pri - b.pri);
  }

  const api = {
    compute, mlProgress, nextGate, allGates, gateLabel, guideChapter,
    floorTier, weakestGear, nextUpgrade, constellationsSummary, hexPopcount,
    dungeonReady, history, skillDiff, starmapDiff, resolvePower, inventoryTriage,
  };
  global.IA = global.IA || {};
  global.IA.nextSteps = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
