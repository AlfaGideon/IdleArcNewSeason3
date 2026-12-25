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
    let tab = 'slots';

    const tabsRow = el('div', { class: 'row seg', style: 'margin-bottom:12px' });
    const body = el('div', {});
    const TABS = [['slots', 'Слоты / Slots'], ['affixes', 'Аффиксы / Affixes'], ['gems', 'Гемы / Gems'], ['trinkets', 'Тринкеты / Trinkets'], ['pets', 'Питомцы / Pets']];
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
      if (tab === 'slots') drawSlots();
      else if (tab === 'affixes') drawAffixes();
      else if (tab === 'gems') drawGems();
      else if (tab === 'trinkets') drawTrinkets();
      else drawPets();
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
