/* Автоматический сборщик питомцев (B6+): под класс и стойку подбирает команду,
   предлагает мутации, перенос сигнатуры (signature_transfer) и кого слить
   в compound. Чистые функции поверх www/data/systems.json (pet_growth:
   species/signatures/natures/instincts/stat_cards/bond_cards/quality,
   pet_compound, pet_evolve) и живого ответа /api/pets (поля — как в petCard).
   Веса профиля поверх статов конфига — эвристика приложения (см. STANCE_PROFILES):
   стойка задаёт главный стат (attack/pet/retaliation/harmony из combat_stances),
   класс добавляет тематические модификаторы деревьев навыков. */
(function (global) {
  'use strict';
  const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const CLASS_MAP = { 1: 'warrior', 2: 'archer', 3: 'mage', 4: 'rogue', 5: 'druid' };
  const CLASS_KEYS = ['warrior', 'archer', 'mage', 'rogue', 'druid'];
  const STANCE_KEYS = ['aggressive', 'beastmaster', 'bulwark', 'harmony'];
  const BASE_W = {
    gold_gain: .25, exp_gain: .25, item_find: .25, defense: .25, max_health: .25,
    dodge: .25, block_chance: .2, crit_chance: .2, double_hit_chance: .2,
    double_damage_chance: .2, life_on_hit: .15, life_on_kill: .15,
    strength: .15, dexterity: .15, intelligence: .15,
  };
  const STANCE_PROFILES = {
    aggressive: { attack_damage: 2, critical_damage: 1.3, crit_chance: 1, double_damage_chance: 1, double_hit_chance: .8, pet_damage: .5, retaliation: .4, max_health: .4 },
    beastmaster: { pet_damage: 2, double_hit_chance: 1.3, attack_damage: .5, critical_damage: .8, crit_chance: .6, max_health: .4 },
    bulwark: { retaliation: 2, defense: 1.3, block_chance: 1.1, max_health: .9, attack_damage: .5, pet_damage: .4, dodge: .4 },
    harmony: { attack_damage: 1.2, pet_damage: 1.2, retaliation: .8, critical_damage: .8, double_hit_chance: .8, crit_chance: .6, max_health: .6, defense: .4 },
  };
  const CLASS_MODS = {
    warrior: { retaliation: .35, defense: .2, attack_damage: .2 },
    archer: { crit_chance: .3, critical_damage: .3, double_hit_chance: .2 },
    mage: { attack_damage: .3, double_damage_chance: .25, critical_damage: .15 },
    rogue: { crit_chance: .4, dodge: .3, double_damage_chance: .2 },
    druid: { pet_damage: .3, max_health: .2, retaliation: .1 },
  };
  /* Аффиксы питомца (/api/pets affixes[].name) → стат профиля; all_skills — особый. */
  const AFFIX_STAT = {
    exp_gain: 'exp_gain', gold_gain: 'gold_gain', item_quantity: 'item_find',
    material_quantity: 'item_find', damage_conversion: 'attack_damage',
    ruby_drops: 'gold_gain', rune_drops: 'item_find', extra_kill_chance: 'double_hit_chance',
  };
  const num = (v, d) => (v == null || isNaN(+v)) ? d : +v;

  /* Профиль боя: стойка (тип из combat_stances) + класс. */
  function profile(sy, clsKey, stanceKey) {
    const stances = (((sy || {}).combat_stances || {}).stances) || {};
    const st = stances[stanceKey] || stances.harmony || {};
    const type = st.type === 'attack' ? 'aggressive' : st.type === 'pet' ? 'beastmaster'
      : st.type === 'retaliation' ? 'bulwark' : 'harmony';
    const w = { ...BASE_W, ...(STANCE_PROFILES[type] || STANCE_PROFILES.harmony) };
    const mods = CLASS_MODS[clsKey] || {};
    for (const k in mods) w[k] = (w[k] || 0) + mods[k];
    return { weights: w, stance: stanceKey, stanceType: type, cls: clsKey };
  }
  const wt = (prof, stat) => (prof && prof.weights && +prof.weights[stat]) || 0;

  /* Индексы видов/сигнатур/карт из pet_growth. */
  function indexes(sy) {
    const g = (sy || {}).pet_growth || {};
    const species = new Map(), byName = new Map(), sigBySpecies = new Map(), sigByKey = new Map();
    for (const sp of g.species || []) {
      species.set(sp.slug, sp);
      if (sp.name) byName.set(String(sp.name).toLowerCase().replace(/[^a-z0-9]/g, ''), sp.slug);
    }
    for (const s of g.signatures || []) { sigBySpecies.set(s.species, s); sigByKey.set(s.key, s); }
    const cards = new Map(), bonds = new Map(), natures = new Map();
    for (const c of g.stat_cards || []) cards.set(c.key, c);
    for (const c of g.bond_cards || []) bonds.set(c.key, c);
    for (const n of g.natures || []) natures.set(n.key, n);
    return { species, byName, sigBySpecies, sigByKey, cards, bonds, natures, growth: g };
  }

  function petSlug(ix, p) {
    const direct = p.species_slug || p.species || p.slug;
    if (direct && ix.species.has(direct)) return direct;
    const name = String(p.custom_name || p.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return ix.byName.get(name) || (direct || null);
  }

  /* Сигнатура, которую держит питомец: явные поля API → мутация sig_* → своя видовая (потенциал). */
  function heldSignature(ix, p, mutations) {
    const g = p.growth || {};
    const cand = [g.signature, p.signature_key, p.signature, g.signature_key];
    for (const c of cand) {
      const key = typeof c === 'string' ? c : (c && (c.key || c.signature_key));
      if (key && ix.sigByKey.has(key)) return { key, held: true };
    }
    for (const m of mutations) {
      if (ix.sigByKey.has(m.key)) return { key: m.key, held: true };
    }
    return { key: null, held: false };
  }

  function normPet(sy, pIn) {
    const ix = indexes(sy);
    return normPetIx(ix, pIn);
  }
  function normPetIx(ix, p) {
    const g = p.growth || {};
    const slug = petSlug(ix, p);
    const sp = slug ? ix.species.get(slug) : null;
    const mutations = (g.mutations || []).map((m) => ({
      key: m.card_key || m.key,
      value: Object.values(m.values || {}).reduce((s, v) => s + (+v || 0), 0) || +m.value || 0,
    })).filter((m) => m.key);
    const sig = heldSignature(ix, p, mutations);
    const sigRec = sig.key ? ix.sigByKey.get(sig.key) : (slug ? ix.sigBySpecies.get(slug) : null);
    const rarityIdx = RARITIES.indexOf(p.rarity);
    return {
      id: p.character_pet_id ?? null,
      name: p.custom_name || p.name || (sp && sp.name) || slug || 'Pet',
      slug, element: p.type || (sp && sp.element) || null,
      rarity: p.rarity || null, rarityIdx: rarityIdx >= 0 ? rarityIdx + 1 : 1,
      stars: +g.stars || 0,
      quality: g.quality != null ? +g.quality : 100,
      nature: g.nature || null,
      mutations, hasBond: mutations.some((m) => ix.bonds.has(m.key)),
      signatureKey: sigRec ? sigRec.key : null, signatureHeld: !!sig.held,
      signatureLabel: sigRec ? sigRec.label : null,
      signatureStats: sigRec ? [...(sigRec.stats || [])] : [],
      signatureSpecies: slug,
      specialType: p.special_bonus_type || null, specialValue: +p.special_bonus_value || 0,
      affixes: (p.affixes || []).map((a) => ({ type: a.name || a.type || '', value: +a.value || 0 })),
      equipped: !!p.is_equipped, raw: p,
    };
  }
  function petRank(np) { return np.rarityIdx + np.stars; } // R = rarity index + Stars (конфиг)

  /* Ценность сигнатуры под профиль: Σ вес×база стата (база — stat_cards.base, фолбэк 5). */
  function sigScore(ix, stats, prof) {
    let s = 0;
    for (const st of stats || []) {
      const c = ix.cards.get(st);
      s += wt(prof, st) * (c ? (+c.base || 5) : 5);
    }
    return s;
  }

  /* Скоринг одного питомца с разбивкой. ctx — уже выбранная команда (дубли/третьи копии). */
  function scorePetIx(ix, np, prof, ctx) {
    let mut = 0;
    const reasons = [];
    for (const m of np.mutations) {
      const card = ix.cards.get(m.key) || ix.bonds.get(m.key);
      const w = card ? wt(prof, card.bonus_key) : .1;
      let v = m.value * w;
      if (ctx && (ctx.mutationCounts[m.key] || 0) >= 2) v *= .3; // третья копия «спит» (team_rule)
      mut += v;
      if (v > 1.2) reasons.push({ text: `${m.key} +${m.value}`, score: v });
    }
    let sig = sigScore(ix, np.signatureStats, prof);
    if (!np.signatureHeld) sig *= .85;
    if (ctx && np.signatureKey && ctx.sigKeys.has(np.signatureKey)) sig *= .25;
    let nat = 0;
    const nRec = ix.natures.get(np.nature);
    if (nRec) for (const st of nRec.instinct_stats || []) nat += wt(prof, st) * 6;
    const q = (np.quality || 100) / 100; // качество масштабирует мутации/сигнатуру/инстинкт (конфиг)
    let aff = 0;
    for (const a of np.affixes) {
      if (a.type === 'all_skills') aff += a.value * (wt(prof, 'attack_damage') + wt(prof, 'pet_damage')) * .5;
      else aff += a.value * wt(prof, AFFIX_STAT[a.type] || a.type);
    }
    const spec = np.specialType ? np.specialValue * wt(prof, np.specialType) : 0;
    const rankTerm = petRank(np) * .6;
    const parts = {
      mutations: mut * q, signature: sig * q, nature: nat * q,
      affixes: aff, special: spec, rank: rankTerm, quality: np.quality,
    };
    const total = parts.mutations + parts.signature + parts.nature + aff + spec + rankTerm;
    reasons.sort((a, b) => b.score - a.score);
    return { total, parts, reasons: reasons.slice(0, 3) };
  }
  function scorePet(sy, petRaw, prof, ctx) {
    const ix = indexes(sy);
    return scorePetIx(ix, normPetIx(ix, petRaw), prof, ctx || null);
  }

  /* Подбор команды жадно: каждый следующий — лучший по вкладу с учётом уже выбранных. */
  function recommendTeam(sy, petsRaw, prof, slots) {
    const ix = indexes(sy);
    const npets = (petsRaw || []).map((p) => normPetIx(ix, p));
    const want = Math.min(npets.length, Math.max(1, Math.round(num(slots, 2))));
    const team = [], used = new Set();
    const sigKeys = new Set(), mutCounts = {}, elements = [];
    while (team.length < want) {
      let best = null;
      for (const np of npets) {
        if (used.has(np)) continue;
        const s = scorePetIx(ix, np, prof, { sigKeys, mutationCounts: mutCounts });
        const total = s.total + (np.element && !elements.includes(np.element) ? .4 : 0);
        if (!best || total > best.total) best = { pet: np, score: s, total };
      }
      if (!best) break;
      team.push({ pet: best.pet, score: best.score });
      used.add(best.pet);
      if (best.pet.signatureKey) sigKeys.add(best.pet.signatureKey);
      if (best.pet.element) elements.push(best.pet.element);
      for (const m of best.pet.mutations) mutCounts[m.key] = (mutCounts[m.key] || 0) + 1;
    }
    const solo = { sigKeys: new Set(), mutationCounts: {} };
    const bench = npets.filter((np) => !used.has(np))
      .map((np) => ({ pet: np, score: scorePetIx(ix, np, prof, solo) }))
      .sort((a, b) => b.score.total - a.score.total);
    return { team, bench, pets: npets };
  }

  /* Достижимые инстинкты команды по условиям (pet_growth.instincts). */
  function teamInstincts(teamPets) {
    const out = [];
    const byElem = {};
    for (const p of teamPets) if (p.element) (byElem[p.element] = byElem[p.element] || []).push(p);
    const uniq = teamPets.filter((p) => p.element && byElem[p.element].length === 1);
    if (uniq.length) out.push({ key: 'lone_wolf', pets: uniq.map((p) => p.name) });
    if (teamPets.length === 4) {
      const elems = new Set(teamPets.map((p) => p.element).filter(Boolean));
      if (elems.size === 1) out.push({ key: 'one_blood', pets: teamPets.map((p) => p.name) });
      if (elems.size === 4) out.push({ key: 'rainbow_pact', pets: teamPets.map((p) => p.name) });
      const byNat = {};
      for (const p of teamPets) if (p.nature) (byNat[p.nature] = byNat[p.nature] || []).push(p);
      for (const [nat, ps] of Object.entries(byNat)) if (ps.length >= 4) out.push({ key: 'specialist', pets: ps.map((p) => p.name), nature: nat });
    }
    const noBond = teamPets.filter((p) => !p.hasBond);
    if (noBond.length) out.push({ key: 'purebred', pets: noBond.map((p) => p.name) });
    if (teamPets.length > 1) {
      const ranks = teamPets.map((p) => petRank(p));
      const mx = Math.max(...ranks), mn = Math.min(...ranks);
      if (ranks.filter((r) => r === mx).length === 1) out.push({ key: 'elder', pets: [teamPets[ranks.indexOf(mx)].name] });
      if (ranks.filter((r) => r === mn).length === 1) out.push({ key: 'runts_luck', pets: [teamPets[ranks.indexOf(mn)].name] });
    }
    return out;
  }

  /* Советы по мутациям: карты вне набора питомца, лучшие под профиль (+природа, +бонды). */
  function mutationAdvice(sy, np, prof, ctx) {
    const ix = indexes(sy);
    const held = new Set(np.mutations.map((m) => m.key));
    const teamSpecies = (ctx && ctx.speciesCount) || {};
    const distinctElems = (ctx && ctx.distinctElements) || 0;
    const out = [];
    for (const c of ix.cards.values()) {
      if (held.has(c.key)) continue;
      let s = wt(prof, c.bonus_key) * (+c.base || 5);
      if (np.nature && c.nature === np.nature) s *= 1.5;
      out.push({ key: c.key, label: c.label, bonus: c.bonus_key, score: s, kind: 'stat', nature: c.nature === np.nature });
    }
    for (const c of ix.bonds.values()) {
      if (held.has(c.key)) continue;
      let mult = c.counts === 'kin' ? .25 : .35;
      if (c.counts === 'kin' && (teamSpecies[np.slug] || 0) >= 2) mult = 1;
      if (c.counts === 'elements' && distinctElems >= 3) mult = 1;
      out.push({ key: c.key, label: c.label, bonus: c.bonus_key, score: wt(prof, c.bonus_key) * (+c.per_unit || 2) * 3 * mult, kind: 'bond', counts: c.counts });
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 3);
  }

  /* Перенос сигнатуры: лучший донор вне команды против текущей сигнатуры питомца. */
  function signatureTransfers(sy, team, allPets, prof) {
    const ix = indexes(sy);
    const tr = ix.growth.signature_transfer || {};
    const cost = +tr.essence || 100;
    const teamIds = new Set(team.map((t) => t.pet.id ?? t.pet.name));
    const teamSigKeys = new Set(team.map((t) => t.pet.signatureKey).filter(Boolean));
    const out = [];
    for (const { pet: np } of team) {
      const cur = sigScore(ix, np.signatureStats, prof) * (np.signatureHeld ? 1 : .85);
      let best = null;
      for (const donor of allPets) {
        if ((donor.id ?? donor.name) && teamIds.has(donor.id ?? donor.name)) continue;
        const dKey = donor.signatureKey;
        if (!dKey || dKey === np.signatureKey || teamSigKeys.has(dKey)) continue;
        const s = sigScore(ix, donor.signatureStats, prof);
        if (!best || s > best.score) best = { donor, score: s };
      }
      if (best && best.score - cur > 4) {
        out.push({
          pet: np, donor: best.donor, gain: best.score - cur,
          essence: cost, donorsAlone: +tr.donors_alone || 3,
        });
      }
    }
    return out.sort((a, b) => b.gain - a.gain);
  }

  /* План слияний: запас, кроме одного «про запас» (сильнейший с учётом редкости —
     стойку можно сменить), — в жертву команде, очки по редкости жертвы.
     Ценные жертвы (legendary / качество 110+) помечаются warn. */
  function fusionPlan(sy, team, bench) {
    const points = ((((sy || {}).pet_compound || {}).rarity_points) || { common: 1, uncommon: 3, rare: 4, epic: 5, legendary: 8 });
    let spare = null;
    for (const b of bench) {
      const v = b.score.total + b.pet.rarityIdx * 8 + (b.pet.quality > 100 ? 6 : 0);
      if (!spare || v > spare.v) spare = { pet: b.pet, v };
    }
    const sacrifices = bench.filter((b) => b.pet !== (spare && spare.pet)).sort((a, b) => a.score.total - b.score.total);
    const lines = team.map((t) => ({ pet: t.pet, sacrifices: [], points: 0 }));
    sacrifices.forEach((b, i) => {
      const line = lines[i % Math.max(1, lines.length)];
      line.sacrifices.push({
        pet: b.pet, points: +points[b.pet.rarity] || 0,
        warn: b.pet.rarity === 'legendary' || b.pet.quality > 100,
      });
      line.points += +points[b.pet.rarity] || 0;
    });
    return { lines, keepSpare: spare ? spare.pet : null, totalPoints: lines.reduce((s, l) => s + l.points, 0) };
  }

  /* Офлайн-рейтинг видов под профиль (нет живого ростера). */
  function speciesRanking(sy, prof) {
    const ix = indexes(sy);
    const rows = [];
    for (const sp of ix.species.values()) {
      const sig = ix.sigBySpecies.get(sp.slug);
      const rarityBonus = { legendary: 2, epic: 1.4, rare: 1, uncommon: .6, common: .3 }[sp.catalogue_rarity] || 0;
      rows.push({
        slug: sp.slug, name: sp.name, element: sp.element, rarity: sp.catalogue_rarity,
        sigLabel: sig ? sig.label : null, sigStats: sig ? [...sig.stats] : [],
        score: (sig ? sigScore(ix, sig.stats, prof) : 0) + rarityBonus,
      });
    }
    return rows.sort((a, b) => b.score - a.score);
  }

  const api = {
    RARITIES, CLASS_MAP, CLASS_KEYS, STANCE_KEYS,
    profile, wt, indexes, normPet, petRank, sigScore, scorePet,
    recommendTeam, teamInstincts, mutationAdvice, signatureTransfers, fusionPlan, speciesRanking,
  };
  global.IA = global.IA || {};
  global.IA.petBuild = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
