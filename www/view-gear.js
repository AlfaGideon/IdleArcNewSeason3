/* Экипировка: что надевать по классу/ML/цели + гемы, тринкеты, питомцы. */
(function () {
  'use strict';
  const { el, clear, t, fmtNum } = IA;

  /* Человекочитаемый формат плоских значений вместо сырого JSON в UI. */
  const fmtVal = (v) => Array.isArray(v)
    ? v.slice(0, 6).map(fmtVal).join(', ')
    : (v && typeof v === 'object' ? Object.entries(v).slice(0, 6).map(([k, x]) => `${k}: ${fmtVal(x)}`).join(' · ') : String(v ?? '—'));
  const fmtParams = (o) => (o && typeof o === 'object') ? Object.entries(o).slice(0, 8).map(([k, x]) => `${k}: ${fmtVal(x)}`).join(' · ') : '';

  /* ================= общий советник (его зовёт «Советы») ================= */
  const JEWEL_VARIANT = { 1: 'warrior', 2: 'ranger', 3: 'scholar', 4: 'adventurer', 5: 'adventurer' };
  const GOAL_AFFIX = {
    attack: ['crit', 'double', 'attack_damage', 'boss', 'damage_conversion', 'jewelry_flat'],
    pet: ['pet_damage', 'attack_damage', 'crit', 'exp'],
    retaliation: ['thorns', 'reflecting', 'defense', 'max_health', 'damage_reduction'],
    economy: ['gold', 'exp', 'item_drop', 'material_drop', 'lucky'],
    sustain: ['life_on', 'max_health', 'damage_reduction', 'bloodthirst', 'defense'],
    hybrid: ['attack_damage', 'pet_damage', 'crit', 'defense', 'max_health'],
  };
  const GOAL_DROP = { attack: ['offensive'], pet: ['offensive'], retaliation: ['new_mechanic', 'defensive'], economy: ['farming'], sustain: ['sustain', 'defensive'], hybrid: ['offensive', 'defensive'] };
  const GOAL_GEM = { attack: 'garnet', pet: 'jade', retaliation: 'lapis', economy: 'amber', sustain: 'garnet', hybrid: 'lapis' };

  function slotTypeOf(track) {
    return { weapon_1: 'weapon', weapon_2: 'weapon', shield: 'shield', torch: 'torch', helmet: 'helmet', chest_armor: 'chest_armor', boots: 'boots', gloves: 'gloves', belt: 'belt', amulet: 'amulet', ring_1: 'ring', ring_2: 'ring' }[track] || track;
  }
  const SLOT_LABEL = {
    weapon_1: ['Оружие', 'Weapon'], weapon_2: ['2-е оружие', 'Weapon 2'], shield: ['Щит', 'Shield'],
    torch: ['Факел', 'Torch'], helmet: ['Шлем', 'Helm'], chest_armor: ['Грудь', 'Chest'],
    boots: ['Ботинки', 'Boots'], gloves: ['Перчатки', 'Gloves'], belt: ['Пояс', 'Belt'],
    amulet: ['Амулет', 'Amulet'], ring_1: ['Кольцо 1', 'Ring 1'], ring_2: ['Кольцо 2', 'Ring 2'],
  };
  function slotLabel(track) { const l = SLOT_LABEL[track]; return l ? (IA.lang === 'ru' ? l[0] : l[1]) : IA.titleCase(track); }

  function itemUsable(item, cls, ml) {
    if ((item.min_monster_level || 0) > ml) return false;
    if (item.allowed_classes && item.allowed_classes.length && !item.allowed_classes.includes(cls)) return false;
    if (item.jewelry_variant && item.jewelry_variant !== JEWEL_VARIANT[cls]) return false;
    return true;
  }

  function gearAdvice(cls, ml, goal) {
    const ge = IA.data.gear, fg = IA.data.forge;
    const tracks = (fg.forge.tracks_by_class || {})[String(cls)] || fg.forge.tracks || [];
    const floorTier = (ge.item_floor_tier_by_level && nearestFloorTier(ge.item_floor_tier_by_level, ml)) || 1;
    const slots = [];
    for (const track of tracks) {
      const type = slotTypeOf(track);
      const cands = ge.items.filter((it) => it.type === type && itemUsable(it, cls, ml));
      cands.sort((a, b) => (b.min_monster_level || 0) - (a.min_monster_level || 0) || (b.base_value || 0) - (a.base_value || 0));
      const best = cands[0];
      if (!best) { slots.push({ track, slot: slotLabel(track), item: null, tier: null }); continue; }
      const impTier = (best.implicit_by_tier && best.implicit_by_tier[String(Math.min(6, floorTier))]) || null;
      const affixSlots = impTier ? impTier.affix_slots : null;
      const noteParts = [];
      if (best.min_monster_level) noteParts.push('ML ' + best.min_monster_level);
      if (affixSlots != null) noteParts.push(affixSlots + ' ' + (IA.lang === 'ru' ? 'аффикс-слотов' : 'affix slots'));
      if (best.two_handed) noteParts.push('2H');
      slots.push({ track, image: best.image, slot: slotLabel(track), item: best.name, note: noteParts.join(' · '), tier: Math.min(6, floorTier) });
    }
    // аффиксы по цели
    const want = GOAL_AFFIX[goal] || GOAL_AFFIX.attack;
    const affixes = ge.affixes
      .filter((a) => want.some((w) => String(a.stat).includes(w)))
      .sort((a, b) => (b.base_max || 0) - (a.base_max || 0))
      .slice(0, 8)
      .map((a) => ({ name: a.name + ' (' + (a.type === 'prefix' ? '+' : '−') + ')', en: IA.statName(a.stat), stat: a.stat }));
    return { slots, affixes, floorTier };
  }
  IA.gearAdvice = gearAdvice;

  function nearestFloorTier(table, ml) {
    let tier = 1;
    for (const [k, v] of Object.entries(table)) if (ml >= +k) tier = v;
    return tier;
  }

  /* ================= сетка снаряжения, как вкладка «Снаряжение» в игре ================= */
  const EQUIP_ROWS = [
    [['torch', 's'], ['helmet', 'm'], ['amulet', 's']],
    [['weapon_1', 'l'], ['chest_armor', 'l'], ['off', 'l']],
    [['ring_1', 's'], ['belt', 'w'], ['ring_2', 's']],
    [['gloves', 'm'], ['boots', 'm']],
  ];
  function equipGrid(slots) {
    const by = Object.fromEntries(slots.map((s) => [s.track, s]));
    const tile = (track, size) => {
      let s = by[track];
      if (track === 'off') s = by.weapon_2 || by.shield;
      // у класса без левой руки (друид) оружие двуручное
      if (!s) return el('div', { class: 'eq eq-' + size + ' eq-empty' }, el('span', { class: 'eq-name', text: IA.lang === 'ru' ? 'Двуручное' : 'Two-handed' }));
      const art = el('div', { class: 'eq-art' });
      if (s.image) art.append(IA.gicon(s.image, 'gicon'));
      return el('div', { class: 'eq eq-' + size + (s.item ? ' t' + s.tier : ' eq-empty'), title: [s.slot, s.item, s.note].filter(Boolean).join(' · ') },
        s.tier ? el('span', { class: 'eq-tier', text: 'T' + s.tier }) : null,
        art,
        el('span', { class: 'eq-slot', text: s.slot }),
        el('span', { class: 'eq-name', text: s.item || '—' }));
    };
    return el('div', { class: 'equip' }, EQUIP_ROWS.map((row) => el('div', { class: 'eq-row' }, row.map(([k, size]) => tile(k, size)))));
  }

  /* ================= view ================= */
  async function render(root) {
    const ge = IA.data.gear, sy = IA.data.systems, fg = IA.data.forge;
    const p = IA.profile();
    const tx2 = (r, e) => (IA.lang === 'ru' ? r : e);
    const SLOT_NAME = {
      main_hand: ['Оружие', 'Weapon'], off_hand: ['Вторая рука', 'Off-hand'], torch: ['Факел', 'Torch'],
      head: ['Шлем', 'Helm'], chest: ['Грудь', 'Chest'], hands: ['Перчатки', 'Gloves'], feet: ['Ботинки', 'Boots'],
      belt: ['Пояс', 'Belt'], amulet: ['Амулет', 'Amulet'], ring: ['Кольцо', 'Ring'],
    };
    const slotName = (s) => (SLOT_NAME[s] ? tx2(SLOT_NAME[s][0], SLOT_NAME[s][1]) : IA.titleCase(s));
    const itemLabel = (ref) => {
      if (!ref) return '—';
      const bits = [ref.name, 'T' + ref.tier];
      if (ref.tierLevel) bits.push('+' + ref.tierLevel);
      if (ref.level) bits.push(tx2('ур. ', 'lv. ') + ref.level);
      if (ref.awaken) bits.push('Awaken ' + ref.awaken);
      if (ref.gild) bits.push(ref.gild.label);
      if (ref.dropBonusType) bits.push((ref.dropBonusValue != null ? '+' + fmtNum(ref.dropBonusValue) + '% ' : '') + ref.dropBonusType);
      bits.push(tx2('аффиксы ', 'affixes ') + ref.affixesFilled + (ref.affixSlots != null ? '/' + ref.affixSlots : ''));
      return bits.join(' · ');
    };
    const runeLabel = (r) => {
      if (!r) return '—';
      const bits = [(r.typeName || '?') + (r.shapeName ? ' ' + r.shapeName : ''), tx2('ур.', 'lv.') + r.level];
      if (r.primaryStat) bits.push(IA.statName(r.primaryStat) + ' +' + fmtNum(r.primaryValue));
      if (r.secondaryStat) bits.push(IA.statName(r.secondaryStat) + ' +' + fmtNum(r.secondaryValue));
      if (r.awakenRank) bits.push('★' + r.awakenRank);
      return bits.join(' · ');
    };
    let tab = 'opt';

    const tabsRow = el('div', { class: 'row seg', style: 'margin-bottom:12px' });
    const body = el('div', {});
    const TABS = [['opt', 'Автоподбор / Optimizer'], ['slots', 'Слоты / Slots'], ['affixes', 'Аффиксы / Affixes'], ['gems', 'Гемы / Gems'], ['trinkets', 'Тринкеты / Trinkets'], ['pets', 'Питомцы / Pets']];
    for (const [k, label] of TABS) {
      const b = el('button', { class: 'btn small' + (k === tab ? ' primary' : ''), text: label, onclick: () => { tab = k; draw(); } });
      tabsRow.append(b);
    }
    const selCls = el('select', { onchange: (e) => { IA.setProfile({ ...IA.profile(), cls: +e.target.value }); draw(); } },
      [1, 2, 3, 4, 5].map((id) => el('option', { value: id, selected: id === p.cls }, IA.clsName(id))));
    const inpML = el('input', { type: 'number', min: 1, max: 9843, value: p.ml || 1, style: 'width:90px', onchange: (e) => { IA.setProfile({ ...IA.profile(), ml: +e.target.value || 1 }); draw(); } });
    const GOAL_LABEL = { attack: ['Урон (атака)', 'Attack'], pet: ['Питомец', 'Pet'], retaliation: ['Ответный удар', 'Retaliation'], economy: ['Экономика', 'Economy'], sustain: ['Выживание', 'Sustain'], hybrid: ['Гибрид', 'Hybrid'] };
    const selGoal = el('select', { onchange: (e) => { IA.setProfile({ ...IA.profile(), goal: e.target.value }); draw(); } },
      ['attack', 'pet', 'retaliation', 'economy', 'sustain', 'hybrid'].map((g) => {
        const l = GOAL_LABEL[g];
        return el('option', { value: g, selected: g === p.goal }, IA.lang === 'ru' ? l[0] : l[1]);
      }));

    root.append(el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('label', { class: 'field' }, t('common.class'), selCls),
        el('label', { class: 'field' }, t('common.ml'), inpML),
        el('label', { class: 'field' }, 'Goal', selGoal))),
      tabsRow, body);
    draw();

    function draw() {
      for (const b of tabsRow.querySelectorAll('button')) b.classList.toggle('primary', b.textContent === (TABS.find((x) => x[0] === tab) || [])[1]);
      clear(body);
      if (tab === 'opt') drawOpt();
      else if (tab === 'slots') drawSlots();
      else if (tab === 'affixes') drawAffixes();
      else if (tab === 'gems') drawGems();
      else if (tab === 'trinkets') drawTrinkets();
      else drawPets();
    }

    /* ---------------- автоподбор (opt-engine) ---------------- */
    async function loadInvPagesOpt() {
      try {
        const first = await IA.live.get('/api/items-page/1', 30000);
        const items = [...(first.data || [])];
        const last = Math.min(first.last_page || 1, 10);
        for (let p = 2; p <= last; p++) {
          try { items.push(...((await IA.live.get('/api/items-page/' + p, 30000)).data || [])); }
          catch { break; }
        }
        return items;
      } catch { return []; }
    }

    /* Профиль класса: в официальных скиллах класса считаем упоминания параметров */
    function classModsOf(cls) {
      const keys = ['warrior', 'archer', 'mage', 'rogue', 'druid'];
      const entry = IA.data.classes && IA.data.classes.classes && IA.data.classes.classes[keys[cls - 1] || ''];
      if (!entry || !entry.trees) return null;
      const KW = [
        ['pet damage', 'pet_damage'], ['crit chance', 'crit_chance'], ['crit damage', 'crit_damage'],
        ['double', 'double_damage'], ['focus damage', 'boss_damage'], ['boss damage', 'boss_damage'],
        ['material drop', 'material_drop'], ['item drop', 'item_drop'], ['max life', 'max_health_pct'],
        ['life on kill', 'life_on_kill'], ['life on hit', 'life_on_hit'], ['dodge', 'dodge'],
        ['defense', 'defense_pct'], ['retaliat', 'retaliation'], ['thorns', 'retaliation'], ['reflect', 'retaliation'],
        ['gold', 'gold'], ['experience', 'exp'], ['attack damage', 'attack_percent'],
        ['all skills', 'all_skills'], ['damage conversion', 'damage_conversion'], ['bloodthirst', 'bloodthirst'],
      ];
      const counts = {};
      for (const tree of entry.trees || []) for (const sk of tree.skills || []) {
        const lineTxt = String(sk.line || '').toLowerCase();
        for (const [kw, bucket] of KW) if (lineTxt.includes(kw)) counts[bucket] = (counts[bucket] || 0) + 1;
      }
      const mods = {};
      for (const [b, c] of Object.entries(counts)) mods[b] = 1 + Math.min(.6, c * .07);
      return Object.keys(mods).length ? mods : null;
    }
    /* Ранги навыков из живого пресета dashboard: числовые id игры мапятся в строковые
       id наших данных через caps/limits (shared-навыки, включая конверсию друида 85/87);
       планировщик приложения дополняет карту по строковым id. */
    function dashSkillInfo(dash) {
      const out = { ranks: {}, points: null };
      try {
        const slots = (dash && dash.classSkillPresetSlots) || [];
        const preset = slots.find((x) => x.slot === dash.activeClassSkillPresetSlot) || slots[0];
        if (preset && preset.ranks) {
          out.points = preset.point_count != null ? +preset.point_count
            : Object.values(preset.ranks).reduce((a, b) => a + (+b || 0), 0);
          const cl = IA.data.classes || {};
          const caps = cl.caps || [];
          const limits = cl.limits || {};
          const num2str = {};
          for (const cap of caps) {
            const lim = limits[cap.key];
            if (!lim || !Array.isArray(lim.parts) || !Array.isArray(cap.contributions)) continue;
            const used = new Set();
            for (const c of cap.contributions) {
              const pi = lim.parts.findIndex((p, i) => !used.has(i)
                && ((p.per_rank != null && c.per_rank != null && +p.per_rank === +c.per_rank)
                  || (Array.isArray(p.ranks) && Array.isArray(c.ranks))));
              if (pi >= 0) { used.add(pi); num2str[String(c.skill_id)] = lim.parts[pi].id; }
            }
          }
          for (const [numId, r] of Object.entries(preset.ranks)) {
            const sid = num2str[String(numId)];
            if (sid) out.ranks[sid] = +r || 0;
          }
        }
        const plan = IA.getJSON ? IA.getJSON('ia3:skills:v1', null) : null;
        if (plan && plan.ranks) for (const [sid, r] of Object.entries(plan.ranks)) {
          if (out.ranks[sid] == null && +r > 0) out.ranks[sid] = +r;
        }
      } catch (e) { /* ранги необязательны: сценарии оценят долю прокачки по очкам */ }
      return (out.points != null || Object.keys(out.ranks).length) ? out : null;
    }
    /* Контекст объективной модели: якорь dashboard + стойка + конфиги */
    function optCtx(dash, goal, cls) {
      const stances = (sy.combat_stances && sy.combat_stances.stances) || {};
      const stName = dash.activeCombatStance || (dash.bonusStats || {}).combatStance || null;
      const stCfg = (stName && stances[stName]) || {};
      let petElement = null;
      try {
        const species = (sy.pet_growth && sy.pet_growth.species) || [];
        const at = String(dash.activePetType || '');
        const bySlug = species.find((x) => x.slug === at);
        if (bySlug) petElement = bySlug.element;
        else if (species.some((x) => x.element === at)) petElement = at;
        else {
          const ap = (dash.characterPets || []).find((p) => p.is_equipped) || (dash.characterPets || [])[0];
          const nm = ap && (ap.type || ap.slug || ap.name);
          const sp2 = species.find((x) => x.slug === nm || x.name === nm);
          if (sp2) petElement = sp2.element;
        }
      } catch (e) { /* элемент питомца необязателен */ }
      const clsKeys = ['warrior', 'archer', 'mage', 'rogue', 'druid'];
      const clsEntry = IA.data.classes && IA.data.classes.classes && IA.data.classes.classes[clsKeys[cls - 1] || ''];
      const skInfo = dashSkillInfo(dash);
      return {
        equipped: dash.characterEquippedItems || [],
        goal, cls, cfgAffixes: ge.affixes || [],
        dash,
        catalogItems: ge.items || [],
        primaryStats: ge.primary_stats || null,
        setThresholds: (sy.gear_set_bonuses && sy.gear_set_bonuses.tier_thresholds) || null,
        gildedDrops: (fg.itemization && fg.itemization.drop_bonuses) || null,
        stance: stName,
        harmonyMax: dash.activeCombatStanceHarmonyMax || stCfg.harmony_max || null,
        harmonyExp: stCfg.harmony_exponent || 1,
        stanceBonusPct: stCfg.bonus_pct != null ? stCfg.bonus_pct : 25,
        classMods: classModsOf(cls),
        clsEntry: clsEntry || null,
        skillLimits: (IA.data.classes && IA.data.classes.limits) || null,
        skillRanks: skInfo ? skInfo.ranks : null,
        skillPointsNow: skInfo ? skInfo.points : null,
        petElement,
      };
    }

    /* ---------------- применение автоподбора (только по кнопке пользователя) ---------------- */
    function closeOptModal() {
      try { const b = document.querySelector('.gmodal .icon-btn'); if (b) b.click(); } catch (e) {}
    }
    function forgePathFor(u) {
      if (u.action === 'tier') return '/api/forge/upgrade-tier/' + u.id;
      if (u.action === 'awaken') return '/api/forge/awaken/' + u.id;
      return '/api/forge/upgrade-level/' + u.id;
    }
    /* Сколько шагов кузницы реально по карману при текущих балансах (локальный пересчёт). */
    function affordableUpgrades(upg, goldHave, matsHave) {
      let goldLeft = +goldHave || 0;
      const matsLeft = { ...(matsHave || {}) };
      const list = [];
      for (const u of upg) {
        const goldNeed = u.goldCost || 0;
        const matsOk = (u.mats || []).every((m) => (+matsLeft[m.slug] || 0) >= m.need);
        if (!u.id || (u.goldCost != null && goldLeft < goldNeed) || !matsOk) continue;
        list.push(u);
        goldLeft -= goldNeed;
        for (const m of u.mats || []) matsLeft[m.slug] = (+matsLeft[m.slug] || 0) - m.need;
      }
      return { list, goldLeft, matsLeft, goldSpent: (+goldHave || 0) - goldLeft };
    }
    async function collectFresh() {
      const pr = IA.profile();
      const goal = pr.goal || 'attack';
      const dash = await IA.live.dashboard(0);
      const [inv, runes] = await Promise.all([
        loadInvPagesOpt(),
        IA.live.get('/api/runes', 0).catch(() => null),
      ]);
      const cls = (dash && dash.characterClassId) || pr.cls;
      const E = IA.optimizer;
      return {
        dash, inv, runes, goal, cls,
        build: E.bestBuild({ ...optCtx(dash, goal, cls), inventory: inv || [] }),
        upg: E.upgradePlan({ equipped: dash.characterEquippedItems || [], forge: fg, matsHave: dash.craftingMaterials || {}, goldHave: dash.goldAmount, goal, cls, cfgAffixes: ge.affixes || [], catalogItems: ge.items || [], gildedDrops: (fg.itemization && fg.itemization.drop_bonuses) || null }),
        rp: runes ? E.runePlan({ runesData: runes, cfgWords: (sy.rune_words && sy.rune_words.words) || [], goal, cls }) : null,
      };
    }
    async function previewPlan() {
      const fresh = await collectFresh();
      const { build, upg, rp, dash } = fresh;
      const equips = build.rows.filter((r) => (r.verdict === 'equip' || r.verdict === 'equip-empty') && r.chosen);
      const ford = affordableUpgrades(upg, dash.goldAmount, dash.craftingMaterials || {});
      return { ...fresh, equips, ford };
    }
    async function executeApply(logEl) {
      const post = (path, body) => IA.live.post(path, body);
      const line = (txt, bad) => logEl.append(el('div', { class: 'small opt-line' + (bad ? ' bad-t' : ''), text: txt }));
      let done = 0, failed = 0, skipped = 0;
      const E = IA.optimizer;
      /* --- фаза 1: надеть лучшее (сервер сам снимает заменяемые вещи) --- */
      let fresh = await collectFresh();
      for (const r of fresh.build.rows) {
        if (!((r.verdict === 'equip' || r.verdict === 'equip-empty') && r.chosen)) continue;
        const label = tx2('Надеть ', 'Equip ') + r.chosen.name + ' (' + slotName(r.slot) + (r.slotIndex ? ' ' + r.slotIndex : '') + ')';
        try {
          await post('/api/equip-item/' + r.chosen.id, r.slot === 'ring' ? { sub_slot: String(r.slotIndex) } : null);
          done++; line('✓ ' + label);
        } catch (e) { failed++; line('✗ ' + label + ': ' + e.message, true); }
      }
      /* --- фаза 2: кузница по свежему балансу, пока хватает средств --- */
      fresh.dash = await IA.live.dashboard(0).catch(() => fresh.dash);
      const pr2 = IA.profile();
      const upg2 = E.upgradePlan({
        equipped: fresh.dash.characterEquippedItems || [], forge: fg,
        matsHave: fresh.dash.craftingMaterials || {}, goldHave: fresh.dash.goldAmount,
        goal: fresh.goal, cls: fresh.cls, cfgAffixes: ge.affixes || [],
        catalogItems: ge.items || [], gildedDrops: (fg.itemization && fg.itemization.drop_bonuses) || null,
      });
      let goldLeft = +fresh.dash.goldAmount || 0;
      const matsLeft = { ...(fresh.dash.craftingMaterials || {}) };
      for (const u of upg2) {
        const goldNeed = u.goldCost || 0;
        const matsOk = (u.mats || []).every((m) => (+matsLeft[m.slug] || 0) >= m.need);
        if (!u.id || (u.goldCost != null && goldLeft < goldNeed) || !matsOk) {
          skipped++; line(tx2('— пропуск (не хватает средств): ', '— skipped (insufficient funds): ') + u.name);
          continue;
        }
        const label = tx2('Прокачка ', 'Upgrade ') + u.name + ' (' + u.action + ')';
        try {
          await post(forgePathFor(u), {});
          done++; goldLeft -= goldNeed;
          for (const m of u.mats || []) matsLeft[m.slug] = (+matsLeft[m.slug] || 0) - m.need;
          line('✓ ' + label);
        } catch (e) { failed++; line('✗ ' + label + ': ' + e.message, true); }
      }
      /* --- фаза 3: руны — пробуждение, постановка, замены, пыль --- */
      const runes = await IA.live.get('/api/runes', 0).catch(() => null);
      if (runes) {
        const rp = E.runePlan({ runesData: runes, cfgWords: (sy.rune_words && sy.rune_words.words) || [], goal: fresh.goal, cls: fresh.cls });
        const slot = runes.active_grid_slot;
        let coresLeft = runes.runic_cores_spendable != null ? +runes.runic_cores_spendable : (+runes.runic_cores || 0);
        for (const a of rp.awaken) {
          const coreCost = a.nextCoreCost || 0, goldCost = a.nextGoldCost || 0;
          if (coresLeft < coreCost || goldLeft < goldCost) {
            skipped++; line(tx2('— пропуск пробуждения (не хватает ядер/золота): ', '— skipped awakening (not enough cores/gold): ') + runeLabel(a.rune));
            continue;
          }
          const label = tx2('Пробудить ', 'Awaken ') + runeLabel(a.rune);
          try {
            await post('/api/runes/bulk-awaken', { rune_ids: [a.rune.id] });
            done++; coresLeft -= coreCost; goldLeft -= goldCost; line('✓ ' + label);
          } catch (e) { failed++; line('✗ ' + label + ': ' + e.message, true); }
        }
        for (const a of rp.additions) {
          const label = tx2('Поставить руну ', 'Place rune ') + runeLabel(a.rune) + ' → (' + (a.x + 1) + ', ' + (a.y + 1) + ')';
          try {
            await post('/api/runes/' + a.rune.id + '/place', { x: a.x, y: a.y, swap: true, grid_slot: slot });
            done++; line('✓ ' + label);
          } catch (e) { failed++; line('✗ ' + label + ': ' + e.message, true); }
        }
        for (const s of rp.swaps) {
          const label = tx2('Заменить руну ', 'Swap rune ') + runeLabel(s.inn) + tx2(' вместо ', ' over ') + runeLabel(s.out);
          try {
            await post('/api/runes/' + s.out.id + '/unplace', {});
            await post('/api/runes/' + s.inn.id + '/place', { x: s.x, y: s.y, swap: true, grid_slot: slot });
            done++; line('✓ ' + label);
          } catch (e) { failed++; line('✗ ' + label + ': ' + e.message + tx2(' (снятая руна осталась в сумке)', ' (removed rune is back in the bag)'), true); }
        }
        let dustLeft = +runes.rune_dust || 0;
        for (const s of rp.upgradeSteps) {
          if (s.cost > dustLeft) {
            skipped++; line(tx2('— пропуск прокачки руны (не хватает пыли): ', '— skipped rune upgrade (not enough dust): ') + runeLabel(s.rune));
            continue;
          }
          const label = tx2('Прокачать руну ', 'Upgrade rune ') + runeLabel(s.rune);
          try {
            await post('/api/runes/bulk-upgrade', { rune_ids: [s.rune.id], levels_per_rune: 1 });
            done++; dustLeft -= s.cost; line('✓ ' + label);
          } catch (e) { failed++; line('✗ ' + label + ': ' + e.message, true); }
        }
      }
      line(tx2(`Готово: выполнено ${done}, пропущено (средств мало) ${skipped}, ошибок ${failed}.`,
        `Done: applied ${done}, skipped (insufficient funds) ${skipped}, errors ${failed}.`));
      if (IA.logAction) IA.logAction(tx2('Автоподбор применён', 'Optimizer applied') + ` (+${done}/−${skipped}/✗${failed})`);
      try { await IA.live.dashboard(0); } catch (e) {}
      return { done, failed, skipped };
    }
    async function applyOptimizer() {
      const modalFn = IA.ui && IA.ui.modal;
      if (!modalFn) { toast(tx2('Окно подтверждения недоступно.', 'Confirmation dialog unavailable.')); return; }
      const logEl = el('div', { class: 'opt-log' },
        el('div', { class: 'small muted' }, tx2('Собираю свежий план по вашему аккаунту и проверяю средства…', 'Building a fresh plan from your account and checking funds…')));
      let planReady = false;
      const execBtn = el('button', {
        class: 'btn primary', disabled: true,
        onclick: async () => {
          if (!planReady) return;
          planReady = false;
          execBtn.disabled = true;
          cancelBtn.disabled = true;
          logEl.append(el('div', { class: 'small muted' }, tx2('Применяю…', 'Applying…')));
          try { await executeApply(logEl); } catch (e) {
            logEl.append(el('div', { class: 'small bad-t' }, e.message));
          }
          execBtn.textContent = tx2('Готово', 'Done');
          cancelBtn.textContent = tx2('Закрыть', 'Close');
          cancelBtn.disabled = false;
          draw();
        },
      }, tx2('Выполнить', 'Apply'));
      const cancelBtn = el('button', { class: 'btn', onclick: () => closeOptModal() }, tx2('Отмена', 'Cancel'));
      modalFn(tx2('Применить автоподбор', 'Apply optimizer'),
        el('p', { class: 'small' }, tx2('Выполнится на вашем аккаунте официальными запросами игры — по одному действию за раз, с проверкой золота, материалов, пыли и ядер перед каждым шагом. Начатое можно прервать закрытием окна; уже выполненное останется применённым.',
          'Runs on your real account via official game requests — one action at a time, checking gold, materials, dust and cores before each step. Closing the window interrupts the run; applied actions stay applied.')),
        logEl,
        el('div', { class: 'row' }, execBtn, cancelBtn));
      try {
        const pv = await previewPlan();
        const show = (txt) => logEl.append(el('div', { class: 'small opt-line' }, txt));
        show(tx2(`Надеть предметов: ${pv.equips.length}`, `Items to equip: ${pv.equips.length}`));
        for (const r of pv.equips) show('• ' + tx2('надеть ', 'equip ') + r.chosen.name + ' (' + slotName(r.slot) + ')');
        show(tx2(`Прокачка в кузнице по карману: ${pv.ford.list.length} шаг(а), золото ≈ ${fmtNum(pv.ford.goldSpent)} (пропущено по нехватке: ${pv.upg.length - pv.ford.list.length})`,
          `Affordable forge steps: ${pv.ford.list.length}, gold ≈ ${fmtNum(pv.ford.goldSpent)} (skipped for funds: ${pv.upg.length - pv.ford.list.length})`));
        if (pv.rp) {
          show(tx2(`Руны: поставить ${pv.rp.additions.length}, замен ${pv.rp.swaps.length}, пробуждений ${pv.rp.awaken.length}, прокачек пылью ${pv.rp.upgradeSteps.length} (≈${fmtNum(pv.rp.dustSpent)} пыли из ${fmtNum(pv.rp.dustBudget)})`,
            `Runes: place ${pv.rp.additions.length}, swaps ${pv.rp.swaps.length}, awakenings ${pv.rp.awaken.length}, dust upgrades ${pv.rp.upgradeSteps.length} (≈${fmtNum(pv.rp.dustSpent)} of ${fmtNum(pv.rp.dustBudget)} dust)`));
        }
        if (!pv.equips.length && !pv.ford.list.length && !(pv.rp && (pv.rp.additions.length || pv.rp.swaps.length || pv.rp.upgradeSteps.length))) {
          show(tx2('Применять нечего: всё уже лучшее или не хватает средств.', 'Nothing to apply: everything is already best or funds are short.'));
        }
        planReady = true;
        execBtn.disabled = false;
      } catch (e) {
        logEl.append(el('div', { class: 'note bad' }, e.message));
      }
    }
    async function drawOpt() {
      const E = IA.optimizer;
      const pr = IA.profile();
      const goal = pr.goal || 'attack';
      if (!E) {
        body.append(el('div', { class: 'card' }, el('p', { class: 'small muted' }, tx2('Движок автоподбора не загрузился.', 'Optimizer engine failed to load.'))));
        return;
      }
      const hasLive = !!(IA.live && IA.live.hasToken && IA.live.hasToken());
      if (!hasLive) {
        /* Офлайн: каталог — лучший предмет слота под ML/класс + аффиксы цели. */
        const adv = gearAdvice(pr.cls, pr.ml || 1, goal);
        const cardEl = el('div', { class: 'card' },
          el('h3', {}, '🧭 ' + tx2('Автоподбор: что надевать и какие аффиксы', 'Optimizer: what to wear and which affixes')),
          equipGrid(adv.slots));
        cardEl.append(el('h4', { text: tx2('Аффиксы под цель — по слотам', 'Goal affixes by slot') }));
        for (const slot of E.SLOT_ORDER) {
          if (slot === 'off_hand') continue;
          const targets = E.targetAffixes({ slot, goal, cls: pr.cls, cfgAffixes: ge.affixes || [], limit: 3 });
          if (!targets.length) continue;
          const row = el('div', { class: 'row', style: 'margin:4px 0' }, el('span', { class: 'chip plain', text: slotName(slot) }));
          for (const t of targets) row.append(el('span', { class: 'chip', title: IA.statName(t.stat), text: t.name }));
          cardEl.append(row);
        }
        cardEl.append(el('p', { class: 'small muted' }, tx2(
          'Это каталог официального конфига. Подключите аккаунт (раздел «Трансляция») — и автоподбор начнёт выбирать лучшую комбинацию именно из ваших предметов, рун и материалов.',
          'This is the official config catalog. Connect your account (Broadcast section) and the optimizer will pick the best combination from your own items, runes and materials.')),
          el('button', { class: 'btn small', onclick: () => IA.activate('broadcast') }, tx2('Подключить аккаунт', 'Connect account') + ' →'));
        body.append(cardEl);
        return;
      }
      body.append(el('div', { class: 'card' }, el('p', { class: 'small muted' }, tx2('Автоподбор считает по вашим предметам, рунам и материалам…', 'Optimizer is scoring your items, runes and materials…'))));
      let dash, inv, runes;
      try {
        dash = await IA.live.dashboard(0);
        [inv, runes] = await Promise.all([loadInvPagesOpt(), IA.live.get('/api/runes', 30000).catch(() => null)]);
      } catch (e) {
        if (tab !== 'opt') return;
        clear(body);
        body.append(el('div', { class: 'card' },
          el('div', { class: 'note bad' }, e.message),
          el('button', { class: 'btn small', onclick: () => draw() }, tx2('Повторить', 'Retry'))));
        return;
      }
      if (tab !== 'opt') return;
      clear(body);
      const cls = (dash && dash.characterClassId) || pr.cls;
      const build = E.bestBuild({ ...optCtx(dash, goal, cls), inventory: inv || [] });
      const upg = E.upgradePlan({
        equipped: dash.characterEquippedItems || [], forge: fg,
        matsHave: dash.craftingMaterials || {}, goldHave: dash.goldAmount,
        goal, cls, cfgAffixes: ge.affixes || [],
        catalogItems: ge.items || [], gildedDrops: (fg.itemization && fg.itemization.drop_bonuses) || null,
      });
      const rp = runes ? E.runePlan({ runesData: runes, cfgWords: (sy.rune_words && sy.rune_words.words) || [], goal, cls }) : null;

      /* --- что надеть --- */
      const c1 = el('div', { class: 'card' },
        el('h3', {}, '👕 ' + tx2('Что надеть из ваших предметов', 'What to wear from your items')),
        el('p', { class: 'small' }, tx2(
          `Оценка набора: сейчас ${fmtNum(build.currentScore)} → с автоподбором ${fmtNum(build.chosenScore)}. Цель определяет, какие аффиксы ценнее (селектор «Goal» сверху).`,
          `Set score: now ${fmtNum(build.currentScore)} → with the optimizer ${fmtNum(build.chosenScore)}. The goal (selector above) decides which affixes count more.`)));
      const verdictChip = (v) => ({
        already: el('span', { class: 'chip good', text: tx2('уже надето', 'worn') }),
        equip: el('span', { class: 'chip gold', text: tx2('надеть', 'equip') }),
        'equip-empty': el('span', { class: 'chip gold', text: tx2('надеть (пусто)', 'equip (empty)') }),
        blocked: el('span', { class: 'chip plain', text: tx2('занято 2H-оружием', 'taken by 2H weapon') }),
        keep: el('span', { class: 'chip plain', text: tx2('оставлено', 'kept') }),
        empty: el('span', { class: 'chip plain', text: '—' }),
      }[v] || el('span', { class: 'chip plain', text: v }));
      const tbl = el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {},
          el('th', { text: tx2('Слот', 'Slot') }), el('th', { text: tx2('Сейчас', 'Worn') }),
          el('th', { text: tx2('Лучшее у вас', 'Best you own') }), el('th', { class: 'num', text: 'Δ' }),
          el('th', { text: tx2('Вердикт', 'Verdict') }))),
        el('tbody', {}, build.rows.map((r) => el('tr', {},
          el('td', { text: slotName(r.slot) + (r.slotIndex ? ' ' + r.slotIndex : '') }),
          el('td', { class: 'small' }, itemLabel(r.current)),
          el('td', { class: 'small' }, itemLabel(r.chosen),
            r.alternatives && r.alternatives.length
              ? el('div', { class: 'muted small' }, tx2('запас: ', 'alts: ') + r.alternatives.map((a) => `${a.name} (T${a.tier})`).join(', '))
              : null),
          el('td', { class: 'num' }, r.delta > 0 ? '+' + fmtNum(r.delta) : '—'),
          el('td', {}, verdictChip(r.verdict))))));
      /* строка стойки и профиля класса: что учитывает расчёт именно сейчас */
      const stanceName = dash.activeCombatStance || (dash.bonusStats || {}).combatStance;
      if (stanceName) {
        const RU_STANCE = { harmony: tx2('Гармония', 'Harmony'), aggressive: tx2('Агрессия', 'Aggressive'), beastmaster: tx2('Повелитель зверей', 'Beastmaster'), bulwark: tx2('Бастион', 'Bulwark') };
        let stanceTxt = tx2('Стойка: ', 'Stance: ') + (RU_STANCE[stanceName] || stanceName) + ' · ' + IA.clsName(cls);
        if (stanceName === 'harmony') {
          const aAvg = dash.attackDamage ? ((+dash.attackDamage.min || 0) + (+dash.attackDamage.max || 0)) / 2 : 0;
          const pAvg = +((dash.bonusStats || {}).petDamageFinalAvg) || 0;
          if (aAvg && pAvg) {
            const stCfgH = (((sy.combat_stances || {}).stances) || {}).harmony || {};
            const hMax = +dash.activeCombatStanceHarmonyMax || +stCfgH.harmony_max || 50;
            const hExp = +stCfgH.harmony_exponent || 1;
            const bonusNow = hMax * Math.pow(2 * Math.min(aAvg, pAvg) / (aAvg + pAvg), hExp);
            stanceTxt += ' · ' + tx2('атака/питомец ', 'attack/pet ') + Math.round(aAvg / (aAvg + pAvg) * 100) + '/' + Math.round(pAvg / (aAvg + pAvg) * 100)
              + ' · ' + tx2('бонус Гармонии сейчас +', 'Harmony bonus now +') + fmtNum(Math.round(bonusNow)) + '%';
          }
        }
        if (build.defenseFactor != null && build.defenseFactor < 0.4) {
          stanceTxt += ' · ' + tx2('броня для этой цели почти не ценится — приоритет урону', 'armor barely counts for this goal — damage first');
        }
        if (build.petElement && build.elementalFactor != null && build.elementalFactor < 0.5) {
          stanceTxt += ' · ' + tx2('стихии — только под элемент питомца (' + build.petElement + ')', 'elements only count toward the pet element (' + build.petElement + ')');
        }
        if (build.skillMeta && build.skillMeta.convMax > 0) {
          stanceTxt += ' · ' + tx2('конверсия атака→питомец сейчас ', 'attack→pet conversion now ') + fmtNum(build.skillMeta.convNow)
            + '% → ' + tx2('потенциал ', 'potential ') + fmtNum(build.skillMeta.convMax) + '%';
        }
        c1.append(el('p', { class: 'small muted' }, stanceTxt + tx2('. Автоподбор считает урон по формуле стойки, профилю класса и сценариям навыков (текущий билд и потенциал прокачки).', '. The optimizer scores damage by the stance formula, the class profile and skill-build scenarios (current build and upgrade potential).')));
      }
      const applyBtn = el('button', {
        class: 'btn primary small', style: 'margin-bottom:10px',
        onclick: () => applyOptimizer(),
      }, '⚙ ' + tx2('Применить автоподбор', 'Apply optimizer'));
      c1.append(el('div', { class: 'row' }, applyBtn,
        el('span', { class: 'small muted' }, tx2('Наденет лучшее из сумки, прокачает в кузнице по порядку, пока хватает золота и материалов, и вложит пыль в руны. Перед применением покажет план и цены.',
          'Equips the best from your bag, upgrades in the forge in order while gold and materials last, and spends dust on runes. Shows the plan and costs before applying.'))), tbl);
      body.append(c1);

      /* --- аффиксы по слотам --- */
      const c2 = el('div', { class: 'card' }, el('h3', {}, tx2('Какие аффиксы нужны', 'Which affixes you need')));
      for (const r of build.rows) {
        if (r.verdict === 'blocked') continue;
        const targets = E.targetAffixes({ slot: r.slot, goal, cls, cfgAffixes: ge.affixes || [], limit: 3 });
        if (!targets.length) continue;
        const row = el('div', { class: 'row', style: 'margin:4px 0' },
          el('span', { class: 'chip plain', text: slotName(r.slot) + (r.slotIndex ? ' ' + r.slotIndex : '') }));
        for (const t of targets) row.append(el('span', { class: 'chip', title: IA.statName(t.stat), text: t.name }));
        c2.append(row);
      }
      c2.append(el('p', { class: 'small muted' }, tx2(
        'Охотьтесь и перековывайте под эти аффиксы в слотах выше; пустые аффикс-слоты ждут именно их.',
        'Hunt and reforge for these affixes in the slots above; empty affix slots want exactly them.')));
      body.append(c2);

      /* --- прокачка --- */
      const c3 = el('div', { class: 'card' }, el('h3', {}, '⚒ ' + tx2('Прокачка: что качать первым', 'Upgrades: what to level first')));
      if (upg.length) {
        const actLabel = (u) => u.action === 'level'
          ? tx2(`уровень ${u.from.level} → ${u.from.level + 1}`, `level ${u.from.level} → ${u.from.level + 1}`)
          : u.action === 'tier'
            ? tx2(`тир T${u.from.tier} → T${u.from.tier + 1}`, `tier T${u.from.tier} → T${u.from.tier + 1}`)
            : `Awaken ${u.from.awaken} → ${u.from.awaken + 1}`;
        const utbl = el('table', { class: 'tbl' },
          el('thead', {}, el('tr', {},
            el('th', { text: tx2('Предмет', 'Item') }), el('th', { text: tx2('След. шаг', 'Next step') }),
            el('th', { text: tx2('Золото', 'Gold') }), el('th', { text: tx2('Материалы', 'Materials') }),
            el('th', { text: tx2('Доступно', 'Ready') }))),
          el('tbody', {}, upg.map((u) => el('tr', {},
            el('td', { class: 'small' }, `${u.name} · T${u.tier} · ${tx2('ур.', 'lv.')} ${u.level}${u.awaken ? ' · Awaken ' + u.awaken : ''}`),
            el('td', { class: 'small' }, actLabel(u)),
            el('td', { class: 'small num' }, `${fmtNum(u.goldHave)} / ${u.goldCost != null ? fmtNum(u.goldCost) : '—'}`),
            el('td', { class: 'small' }, u.mats.length ? u.mats.map((m) => `${fmtNum(m.have)}/${fmtNum(m.need)}× ${IA.titleCase(m.slug)}`).join(', ') : '—'),
            el('td', {}, el('span', { class: 'chip ' + (u.affordable ? 'good' : 'bad'), text: u.affordable ? tx2('можно качать', 'affordable') : tx2('не хватает', 'short') }))))));
        c3.append(utbl);
        c3.append(el('p', { class: 'small muted' }, tx2('Порядок — от самого слабого слота набора. Прокачка делается в Кузнице; автоподбор только советует.', 'Order is weakest set slot first. Upgrading happens in the Forge; the optimizer only advises.')));
      } else {
        c3.append(el('p', { class: 'small muted' }, tx2('Все надетые предметы уже на максимуме по доступным данным.', 'All worn items are maxed out per available data.')));
      }
      body.append(c3);

      /* --- аффиксы выбранных предметов (v6): заполнить / перековать / ретайп --- */
      {
        const chosenIds = new Set(build.rows.map((r) => r.chosen && String(r.chosen.id)).filter(Boolean));
        const planItems = [...(dash.characterEquippedItems || []), ...(inv || [])].filter((i) => chosenIds.has(String(i.id)));
        const ap = E.affixPlan({
          items: planItems, goal, cls, stance: stanceName,
          cfgAffixes: ge.affixes || [], forge: fg,
          matsHave: dash.craftingMaterials || {}, goldHave: dash.goldAmount,
          gildedDrops: (fg.itemization && fg.itemization.drop_bonuses) || null,
        });
        const cA = el('div', { class: 'card' }, el('h3', {}, '🧩 ' + tx2('Аффиксы выбранных предметов', 'Affixes of chosen items')));
        if (ap.length) {
          const apRow = (p) => {
            let what = '', price = '—', afford = null;
            if (p.kind === 'fill') {
              what = tx2(`Заполнить слот ${p.slotIndex}`, `Fill affix slot ${p.slotIndex}`) + (p.wantName ? `: ${p.wantName}` : '');
              price = (p.essence ? `${fmtNum(p.essenceQty)}× ${p.essence} · ` : '') + (p.gold != null ? fmtNum(p.gold) + '◆' : '—');
              afford = p.affordable;
            } else if (p.kind === 'reroll') {
              what = tx2(`Перековать «${p.affixName}» (вес для цели ${p.weight}${p.quality != null ? `, ролл ${Math.round(p.quality * 100)}%` : ''})`,
                `Reroll “${p.affixName}” (goal weight ${p.weight}${p.quality != null ? `, roll ${Math.round(p.quality * 100)}%` : ''})`);
              price = tx2('цена — в кузнице', 'cost in the forge');
            } else if (p.kind === 'retype') {
              what = tx2(`Сменить бонус предмета ${p.fromType} → ${p.toType} (+${fmtNum(p.value)})`, `Retype drop bonus ${p.fromType} → ${p.toType} (+${fmtNum(p.value)})`);
              price = p.gold != null ? fmtNum(p.gold) + '◆' : '—';
              afford = p.affordable;
            }
            return el('tr', {},
              el('td', { class: 'small' }, `${p.name} · T${p.tier}`),
              el('td', { class: 'small' }, what),
              el('td', { class: 'small num' }, price),
              el('td', {}, afford == null ? null : el('span', { class: 'chip ' + (afford ? 'good' : 'bad'), text: afford ? tx2('хватает', 'enough') : tx2('не хватает', 'short') })));
          };
          cA.append(el('table', { class: 'tbl' },
            el('thead', {}, el('tr', {},
              el('th', { text: tx2('Предмет', 'Item') }), el('th', { text: tx2('Действие', 'Action') }),
              el('th', { text: tx2('Цена', 'Cost') }), el('th', { text: '' }))),
            el('tbody', {}, ap.map(apRow))));
          cA.append(el('p', { class: 'small muted' }, tx2('Цены — из конфига кузницы; перековка аффикса случайна (вариант выбирается из опций в игре), поэтому автоподбор её только советует, а не выполняет вслепую.', 'Costs come from the forge config; affix rerolls are random (you pick from server options in-game), so the optimizer advises them rather than firing blindly.')));
        } else {
          cA.append(el('p', { class: 'small muted' }, tx2('Все слоты аффиксов выбранных предметов заполнены нужными для цели или оснований для перековки нет.', 'All affix slots of the chosen items are filled with goal-relevant affixes, or there is nothing worth rerolling.')));
        }
        body.append(cA);
      }

      /* --- руны --- */
      const c4 = el('div', { class: 'card' }, el('h3', {}, '🔮 ' + tx2('Руны: расстановка и прокачка', 'Runes: placement and upgrades')));
      if (!rp) {
        c4.append(el('p', { class: 'small muted' }, tx2('Руны не загрузились — откройте вкладку «Руны» и повторите.', 'Runes failed to load — open the Runes tab and retry.')));
      } else {
        c4.append(el('p', { class: 'small' }, tx2(
          `Сетка ${rp.gridW}×${rp.gridH}: на сетке ${rp.placedCount}, в сумке ${rp.inventoryCount}. Свободной пыли: ${fmtNum(rp.dustBudget)}, рунных ядер: ${fmtNum(rp.cores)}.`,
          `Grid ${rp.gridW}×${rp.gridH}: ${rp.placedCount} placed, ${rp.inventoryCount} in bag. Free dust: ${fmtNum(rp.dustBudget)}, runic cores: ${fmtNum(rp.cores)}.`)));
        if (rp.additions.length) {
          c4.append(el('h4', { text: tx2('Поставить в пустые клетки', 'Place into free cells') }));
          for (const a of rp.additions) {
            c4.append(el('div', { class: 'row', style: 'margin:3px 0' },
              el('span', { class: 'chip good', text: tx2('поставить', 'place') }),
              el('span', { class: 'small' }, `${runeLabel(a.rune)} → (${a.x + 1}, ${a.y + 1})`)));
          }
        }
        if (rp.swaps.length) {
          c4.append(el('h4', { text: tx2('Заменить на сетке', 'Swap on the grid') }));
          for (const s of rp.swaps) {
            c4.append(el('div', { class: 'row', style: 'margin:3px 0' },
              el('span', { class: 'chip gold', text: '+' + fmtNum(s.gain) }),
              el('span', { class: 'small' }, `${runeLabel(s.inn)} ${tx2('вместо', 'over')} ${runeLabel(s.out)} → (${s.x + 1}, ${s.y + 1})`)));
          }
        }
        if (rp.awaken.length) {
          c4.append(el('h4', { text: tx2('Пробуждение доступно', 'Awakening ready') }));
          for (const a of rp.awaken) {
            c4.append(el('div', { class: 'row', style: 'margin:3px 0' },
              el('span', { class: 'chip violet', text: '★' }),
              el('span', { class: 'small' }, `${runeLabel(a.rune)}${a.placed ? tx2(' (на сетке)', ' (placed)') : ''} · ${tx2('ядер', 'cores')} ${a.nextCoreCost != null ? fmtNum(a.nextCoreCost) : '—'} · ${fmtNum(a.nextGoldCost || 0)} ${tx2('золота', 'gold')}`)));
          }
        }
        if (rp.upgradeSteps.length) {
          c4.append(el('h4', { text: tx2('Куда вкладывать пыль', 'Where to spend dust') }));
          rp.upgradeSteps.slice(0, 8).forEach((s, i) => {
            const row = el('div', { class: 'row', style: 'margin:3px 0' },
              el('span', { class: 'chip plain', text: String(i + 1) }),
              el('span', { class: 'small' }, `${runeLabel(s.rune)} · ${fmtNum(s.cost)} ${tx2('пыли', 'dust')}`));
            if (s.wordMin) row.append(el('span', { class: 'chip gold', text: tx2('слабая руна слова', 'word’s weakest') }));
            else if (s.inWord) row.append(el('span', { class: 'chip violet', text: tx2('в рунном слове', 'in a rune word') }));
            c4.append(row);
          });
          c4.append(el('p', { class: 'small muted' }, tx2(
            `План потратит ~${fmtNum(rp.dustSpent)} из ${fmtNum(rp.dustBudget)} свободной пыли. Руны слов подняты в приоритете: бонус слова растёт со слабой руной.`,
            `Plan spends ~${fmtNum(rp.dustSpent)} of ${fmtNum(rp.dustBudget)} free dust. Word runes are prioritized: word bonuses grow with the weakest rune.`)));
        }
        if (rp.words.length) {
          c4.append(el('h4', { text: tx2('Рунные слова: цели', 'Rune words: targets') }));
          for (const w of rp.words) {
            const chips = el('span', { class: 'row' });
            if (w.active) chips.append(el('span', { class: 'chip good', text: tx2('активно', 'active') }));
            else if (w.feasible) chips.append(el('span', { class: 'chip gold', text: tx2(`можно сложить · мин. ур. ${w.minLevel}`, `can form · min lv ${w.minLevel}`) }));
            for (const m of w.missing) chips.append(el('span', { class: 'chip bad', text: tx2('нет типа: ', 'missing: ') + IA.titleCase(m) }));
            c4.append(el('div', { class: 'row', style: 'margin:3px 0' },
              el('b', { class: 'small', text: w.name }), chips,
              el('span', { class: 'small muted' }, (w.bonuses || []).map((b) => `+${fmtNum(b.value)}${b.is_percentage || b.is_percent ? '%' : ''} ${IA.statName(b.stat)}`).join(' · '))));
          }
        }
      }
      body.append(c4);
      body.append(el('p', { class: 'small muted' }, tx2(
        'Автоподбор сам только считает. Изменения в игре он вносит лишь после вашего нажатия «Применить автоподбор» и подтверждения в окне плана — официальными запросами игры, по одному действию, с проверкой средств перед каждым шагом.',
        'The optimizer only computes by itself. It changes anything in-game only after you press “Apply optimizer” and confirm in the plan dialog — via official game requests, one action at a time, checking funds before each step.')));
    }

    /* ---------------- слоты ---------------- */
    function drawSlots() {
      const pr = IA.profile();
      const adv = gearAdvice(pr.cls, pr.ml || 1, pr.goal || 'attack');
      const card = el('div', { class: 'card' }, el('h3', {}, t('ge.for_slot') + ' — ' + IA.clsName(pr.cls) + ' · ML ' + (pr.ml || 1)));
      card.append(equipGrid(adv.slots));

      /* все предметы, доступные классу — справочник */
      card.append(el('h4', { text: IA.lang === 'ru' ? 'Все доступные предметы класса' : 'All class-available items' }));
      const byType = {};
      for (const it of ge.items) {
        if (!itemUsable(it, pr.cls, 9999)) continue;
        (byType[it.type] ||= []).push(it);
      }
      for (const [type, list] of Object.entries(byType)) {
        const line = el('div', { class: 'row', style: 'margin:4px 0' }, el('span', { class: 'chip plain', text: IA.titleCase(type) }));
        for (const it of list.sort((a, b) => (a.min_monster_level || 0) - (b.min_monster_level || 0))) {
          line.append(el('span', { class: 'chip', title: it.implicit_stat ? IA.statName(it.implicit_stat) + ' ' + it.base_value : '', text: it.name + (it.min_monster_level ? ' · ML' + it.min_monster_level : '') }));
        }
        card.append(line);
      }
      /* дроп-бонусы по цели */
      const wantCats = GOAL_DROP[pr.goal || 'attack'] || ['offensive'];
      card.append(el('h4', { text: t('ge.drop') }));
      const drops = el('div', { class: 'row' });
      for (const [key, db] of Object.entries(ge.gilded_drops || {})) {
        if (!db || typeof db !== 'object' || !db.stat || !wantCats.includes(db.category)) continue;
        const title = [db.name, IA.statName(db.stat), db.values ? fmtParams(db.values) : ''].filter(Boolean).join(' · ');
        drops.append(el('span', { class: 'chip gold', title }, db.name + ' · ' + IA.statName(db.stat)));
      }
      if (drops.children.length) card.append(drops);
      card.append(el('p', { class: 'small muted' }, `Gilded ${ge.gilded_drops?.chance ?? 3}% · Lucky ×${ge.gilded_drops?.lucky_scale ?? 50} · ${ge.gilded_drops?.labels ? Object.values(ge.gilded_drops.labels).join('/') : ''}`));
      body.append(card);
    }

    /* ---------------- аффиксы ---------------- */
    function drawAffixes() {
      const pr = IA.profile();
      const card = el('div', { class: 'card' }, el('h3', {}, t('ge.affixes') + ' · ' + (pr.goal || 'attack')));
      const want = GOAL_AFFIX[pr.goal || 'attack'] || [];
      const adv = gearAdvice(pr.cls, pr.ml || 1, pr.goal || 'attack');
      card.append(el('h4', { text: t('ge.affix_advice') }));
      const chips = el('div', { class: 'row' });
      for (const a of adv.affixes) chips.append(el('span', { class: 'chip', title: a.stat }, a.name));
      card.append(chips);

      card.append(el('h4', { text: IA.lang === 'ru' ? 'Все аффиксы официального конфига' : 'All config affixes' }));
      const tbl = el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {},
          el('th', { text: t('common.name') }), el('th', { text: 'Тип' }), el('th', { text: IA.lang === 'ru' ? 'Стат' : 'Stat' }),
          el('th', { class: 'num', text: 'T1–T6' }), el('th', { text: IA.lang === 'ru' ? 'Слоты' : 'Slots' }))),
        el('tbody', {}, ge.affixes.map((a) => {
          const hot = want.some((w) => String(a.stat).includes(w));
          return el('tr', { style: hot ? 'background:rgba(89,199,255,.07)' : '' },
            el('td', {}, el('b', { text: a.name }), hot ? el('span', { class: 'chip good', text: '✓ goal' }) : null),
            el('td', { text: a.type }),
            el('td', {}, IA.statName(a.stat), el('div', { class: 'muted small', text: a.stat })),
            el('td', { class: 'num' }, `${a.base_min}–${a.base_max}`),
            el('td', { class: 'small muted', text: (a.applicable_to || []).join(', ') }));
        })));
      card.append(tbl);
      body.append(card);
    }

    /* ---------------- гемы ---------------- */
    function drawGems() {
      const pr = IA.profile();
      const gems = sy.gems || {};
      const card = el('div', { class: 'card' }, el('h3', {}, t('ge.gems')));
      const rec = GOAL_GEM[pr.goal || 'attack'];
      card.append(el('p', {}, el('span', { class: 'chip gold' }, (IA.lang === 'ru' ? 'Рекомендация для цели: ' : 'Recommended for goal: ') + IA.titleCase(rec))));

      /* таблица семейств × слоты */
      const slotsOrder = ['weapon', 'torch', 'armor', 'jewelry', 'offhand'];
      const famRows = [];
      for (const [fam, f] of Object.entries(gems.families || {})) {
        const cells = slotsOrder.map((sl) => {
          const list = f.primary && f.primary[sl];
          if (!list || !list.length) return '—';
          return list.map((b) => `${IA.statName(b.stat)} ${b.base}${String(b.stat).includes('pct') || String(b.stat).includes('gain') || String(b.stat).includes('chance') ? '%' : ''}`).join(', ');
        });
        famRows.push({ fam, cells, hot: fam === rec });
      }
      const tbl = el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Семейство' }), slotsOrder.map((sl) => el('th', { text: IA.titleCase(sl) })))),
        el('tbody', {}, famRows.map((r) => el('tr', { style: r.hot ? 'background:rgba(89,199,255,.07)' : '' },
          el('td', {}, el('b', { text: r.fam }), r.hot ? el('span', { class: 'chip good', text: '✓' }) : null),
          r.cells.map((c) => el('td', { class: 'small', text: c }))))));
      card.append(tbl);

      /* редкости / сокеты */
      card.append(el('h4', { text: 'Редкости / Sockets' }));
      const rarObj = gems.rarities || {};
      const rar = Object.values(rarObj).map((r) => `${IA.titleCase(r.slug || '?')} ×${r.value_mult ?? ''}${r.level_cap ? ' (≤' + r.level_cap + ')' : ''}`).join(' · ');
      card.append(el('p', { class: 'small', text: rar }));
      const counts = gems.sockets?.counts || {};
      const unlock = gems.sockets?.unlock || {};
      const sockLine = Object.entries(counts).filter(([, v]) => v > 0).map(([k, v]) => `${slotLabel(k)}:${v}`).join(' · ');
      card.append(el('p', { class: 'small muted', text: (IA.lang === 'ru' ? 'Сокеты: ' : 'Sockets: ') + sockLine }));
      const unlockLine = Object.entries(unlock).map(([n, u]) => `#${n} ML${u.monster_level}`).join(' · ');
      card.append(el('p', { class: 'small muted', text: (IA.lang === 'ru' ? 'Открытие сокетов: ' : 'Socket unlocks: ') + unlockLine }));
      body.append(card);
    }

    /* ---------------- тринкеты ---------------- */
    function drawTrinkets() {
      const tr = sy.trinkets || {};
      const pr = IA.profile();
      const card = el('div', { class: 'card' }, el('h3', {}, t('ge.trinket')));
      card.append(el('div', { class: 'row' },
        ...(tr.slots || []).map((s) => el('span', { class: 'chip ' + ((pr.ml || 1) >= s.monster_level ? 'good' : 'plain'),
          text: `Слот ${s.id}: ML${s.monster_level}${s.or_forge_set_tier ? ' / Forge T' + s.or_forge_set_tier : ''}` }))));
      card.append(el('p', { class: 'small muted' }, `Stash ${tr.stash_soft_cap ?? 24} · ${IA.lang === 'ru' ? 'сет считается по мин. тиру Forge-слотов' : 'set tier = lowest of 9 main Forge slots'}`));

      card.append(el('h4', { text: 'Семейства / Families' }));
      const fams = el('div', { class: 'row' });
      for (const f of tr.families || []) fams.append(el('span', { class: 'chip violet', text: String(f) }));
      card.append(fams);

      card.append(el('h4', { text: 'Силы / Powers' }));
      const tbl = el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: t('common.name') }), el('th', { text: t('common.effect') }), el('th', { text: 'Параметры' }))),
        el('tbody', {}, (tr.powers || []).map((pw) => {
          const hot = (tr.picks?.first_choice || []).includes(pw.key) || (tr.picks?.signature_choice || []).includes(pw.key);
          return el('tr', { style: hot ? 'background:rgba(124,92,255,.08)' : '' },
            el('td', {}, el('b', { text: pw.name }), hot ? el('span', { class: 'chip good', text: '✓ pick' }) : null),
            el('td', { class: 'small', text: pw.effect || pw.stat || pw.key }),
            el('td', { class: 'small muted', text: (pw.params ? fmtParams(pw.params) : (pw.share_pct ? 'share ' + pw.share_pct + '%' : '')) }));
        })));
      card.append(tbl);
      const picks = tr.picks || {};
      card.append(el('p', { class: 'small' },
        el('span', { class: 'chip gold', text: 'First: ' + (picks.first_choice || []).join(', ') }),
        ' ', el('span', { class: 'chip violet', text: 'Signature@T' + (picks.signature_at_tier_index ?? 7) + ': ' + (picks.signature_choice || []).join(', ') })));
      const lines = tr.lines || {};
      const kindsLine = (lines.kinds || []).map((k) => `${IA.titleCase(k.key)} +${k.base}`).join(' · ');
      const cnt = lines.count || {};
      const cntPart = (nm, c) => {
        if (!c) return '';
        const n = typeof c === 'object' ? c.lines : c;
        const ch = c && typeof c === 'object' && c.chance != null ? ` · ${Math.round(c.chance * 100)}%` : '';
        return `${nm}: ${n ?? '—'}${ch}`;
      };
      const linesText = [kindsLine, cntPart(IA.lang === 'ru' ? 'Обычные' : 'Plain', cnt.plain), cntPart('Gilded', cnt.gilded), cntPart('Radiant', cnt.radiant)].filter(Boolean).join(' · ');
      if (linesText) card.append(el('p', { class: 'small muted' }, linesText));
      body.append(card);
    }

    /* ---------------- питомцы ---------------- */
    function drawPets() {
      const pr = IA.profile();
      const card = el('div', { class: 'card' }, el('h3', {}, 'Питомцы / Pets'));
      card.append(el('h4', { text: IA.lang === 'ru' ? 'Шансы вылупления' : 'Hatch odds' }));
      const ht = IA.petCalc ? IA.petCalc.hatchTables(sy) : [];
      if (!ht.length) card.append(el('p', { class: 'small muted' }, '—'));
      for (const t of ht) {
        const line = [...t.rows]
          .sort((a, b) => IA.petCalc.RARITIES.indexOf(a.rarity) - IA.petCalc.RARITIES.indexOf(b.rarity))
          .map((r) => `${IA.titleCase(r.rarity)} ${r.pct}%`).join(' · ');
        card.append(el('p', { class: 'small' },
          el('b', { text: (t.id === 'eggs' ? (IA.lang === 'ru' ? 'Яйца: ' : 'Eggs: ') : 'Evolutions: ') }), line));
        const pity = [
          t.pity.epic ? `Epic ${t.pity.epic}` : null,
          t.pity.legendary ? `Legendary ${t.pity.legendary}` : null,
          t.unlockAfterEggs.epic ? `${IA.lang === 'ru' ? 'Epic с яйца' : 'Epic from egg'} №${t.unlockAfterEggs.epic}` : null,
          t.unlockAfterEggs.legendary ? `Legendary №${t.unlockAfterEggs.legendary}` : null,
        ].filter(Boolean).join(' · ');
        if (pity) card.append(el('p', { class: 'small muted' }, (IA.lang === 'ru' ? 'Пити/разблокировка: ' : 'Pity/unlock: ') + pity));
      }

      const team = sy.pet_team_affixes || {};
      card.append(el('h4', { text: 'Командные аффиксы / Team affixes (4 места)' }));
      const aff = el('div', { class: 'row' });
      const GOAL_PET = { attack: ['damage_conversion', 'exp_gain'], pet: ['damage_conversion', 'all_skills'], retaliation: ['damage_conversion'], economy: ['gold_gain', 'item_quantity', 'material_quantity', 'ruby_drops'], sustain: ['damage_conversion'], hybrid: ['damage_conversion', 'gold_gain'] }[pr.goal || 'attack'] || [];
      const affTitle = (a) => [
        a.display_name || a.name,
        a.base_value != null ? `${IA.lang === 'ru' ? 'база' : 'base'} ${a.base_value}${a.value_type === 'percent' ? '%' : ''}` : null,
        a.scaling_per_level ? `+${a.scaling_per_level}/${IA.lang === 'ru' ? 'ур.' : 'lv'}` : null,
        a.max_level ? `${IA.lang === 'ru' ? 'макс. ур.' : 'max lv'} ${a.max_level}` : null,
      ].filter(Boolean).join(' · ');
      for (const a of sy.pet_affixes || []) {
        const hot = GOAL_PET.some((g) => String(a.key || a.stat || a.name).includes(g));
        aff.append(el('span', { class: 'chip ' + (hot ? 'good' : 'plain'), title: affTitle(a), text: (a.name || IA.titleCase(a.key || a.stat || '?')) + (a.max_level ? ' ≤' + a.max_level : '') }));
      }
      card.append(aff);
      if (Object.keys(team).length) {
        const rel = Object.entries(team.release_shards || {}).map(([r, v]) => `${IA.titleCase(r)} ${v}`).join(' · ');
        const pick = team.pick_prices || {};
        card.append(el('p', { class: 'small muted' },
          `${IA.lang === 'ru' ? 'Релиз (осколки):' : 'Release (shards):'} ${rel || '—'} · ${IA.lang === 'ru' ? 'Пик аффикса:' : 'Affix pick:'} ${pick.default ?? '—'}◆${pick.all_skills ? ` · all_skills ${pick.all_skills}◆` : ''}${pick.extra_kill_chance ? ` · extra_kill ${pick.extra_kill_chance}◆` : ''}`));
      }

      const growth = sy.pet_growth || {};
      card.append(el('h4', { text: 'Рост / Growth (S3)' }));
      const cycle = growth.cycle || {};
      card.append(el('p', { class: 'small' }, `${IA.lang === 'ru' ? 'Цикл' : 'Cycle'}: ${cycle.steps ?? 5} ${IA.lang === 'ru' ? 'шагов, реформа каждые 5' : 'steps, Rebirth every 5'} · ${IA.lang === 'ru' ? 'возврат эссенции' : 'essence refund'} ${growth.essence?.refund_pct ?? 95}%`));
      if (growth.cycle_cost) card.append(el('p', { class: 'small muted', text: 'Cycle cost: base ' + growth.cycle_cost.base + ' → rank10 ×' + growth.cycle_cost.growth_to_rank_10 + ' (' + growth.cycle_cost.cost_at_switch_rank + '), +' + growth.cycle_cost.added_per_rank_after_rank_10 + '/rank' }));
      if (growth.boost_sizes) {
        const bs = growth.boost_sizes;
        card.append(el('p', { class: 'small muted' }, 'Boosts: ' + (bs.order || []).map((k) => `${bs[k]?.label || k}(${bs[k]?.weight ?? ''}%)`).join(' · ')));
      }
      if (growth.hatch?.pity) card.append(el('p', { class: 'small muted' },
        `${IA.lang === 'ru' ? 'Пити вылупления в Evolutions:' : 'Evolutions hatch pity:'} Epic ${growth.hatch.pity.epic ?? '—'} · Legendary ${growth.hatch.pity.legendary ?? '—'}`));
      body.append(card);
    }
  }

  IA.registerView('gear', render);
})();
