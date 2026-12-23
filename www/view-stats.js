/* Окно характеристик и страница Премиума — как в игре. Только чтение. */
(function () {
  'use strict';
  const { el, gicon, statName } = IA;
  const L = IA.live;
  const T = window.IA3_STATS || {};
  const ru = () => IA.lang === 'ru';
  const tx = (r, e) => (ru() ? r : e);
  const s = (k) => (T[k] ? T[k][ru() ? 1 : 0] || T[k][1] : '');
  const isNum = (v) => v != null && v !== '' && !isNaN(+v);
  const loc = (v, d = 2) => (+v).toLocaleString(ru() ? 'ru-RU' : 'en-US', { maximumFractionDigits: d });
  const big = (v) => {
    const a = Math.abs(+v);
    for (const [n, x] of [[1e9, 'B'], [1e6, ru() ? 'М' : 'M'], [1e3, ru() ? 'К' : 'K']]) if (a >= n) return loc(v / n) + x;
    return loc(v);
  };
  const pct = (v) => loc(v, 1) + '%';
  const plus = (v) => '+' + loc(v) + '%';
  const range = (o) => (+o.min === +o.max ? big(o.min) : big(o.min) + '–' + big(o.max));

  /* названия строк разбора — те же соответствия ключ → строка, что в клиенте */
  const ATK = { weapon: 'gbr2', jewelryFlat: 'gbqT', equipAffix: 'gbqP', classSkill: 'gGc', strength: 'gbqZ', intelligence: 'gbqS', talisman: 'gbr_', petPct: 'gbqW', treePct: 'gEX', runePct: 'gbqY', guildPct: 'gbqR', echoPct: 'gqD', gearSetPct: 'gq5', gemPct: 'gq6', trinketPct: 'glb', windfall: 'gaiQ', ascentPct: 'gvH', ascentFlat: 'gvH', combinedStr: 'gbqM', combinedInt: 'gbqK', petIncStr: 'gbqV', petIncInt: 'gbqU', dropPct: 'ga1_', boostPct: 'ga0Z', treeFlat: 'gXk', starFlat: 'gXk', runeFlat: 'gbqX', guildFlat: 'gbqQ', stance: 'gt3', talismanInscription: 'gbr0', druidConversion: 'gbqO', constellation: 'glg' };
  const PET = { stats: 'gcdm', dexterity: 'gcdh', intelligence: 'gcdj', drop: 'gcdi', petShard: 'gcdl', classSkills: 'gabN', tree: 'gEX', rune: 'gJj', guild: 'gJi', echo: 'gqD', gearSet: 'gq5', gem: 'gq6', trinket: 'glb', updraft: 'gaiP', ascent: 'gvH', boost: 'gcdd', petMastery: 'gcdk', daggers: 'gcdg', stance: 'gt3', talismanInscription: 'gcdn', constellation: 'glg', conversion: 'gcdf' };
  const PET_FLAT = Object.assign({}, PET, { tree: 'glg' });
  const REWARD = { gear: ['Снаряжение', 'Gear'], pets: ['Питомцы', 'Pets'], runes: ['Руны', 'Runes'], guild: ['Гильдия', 'Guild'], gear_set: ['Комплект снаряжения', 'Gear set'], gems: ['Самоцветы', 'Gems'], drop_bonuses: ['Бонус предмета', 'Item bonus'], trinkets: ['Безделушки', 'Trinkets'], ascent: ['Восхождение Arcstone', 'Arcstone Ascent'] };
  const label = (map, key) => s(map[key]) || (REWARD[key] ? tx(...REWARD[key]) : statName(key));

  /* ---------- окна ---------- */
  function layer(cls, box) {
    const close = () => { wrap.remove(); removeEventListener('keydown', onKey, true); removeEventListener('hashchange', close); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      const all = document.querySelectorAll('.gmodal');
      if (all[all.length - 1] === wrap) { e.stopImmediatePropagation(); close(); }
    };
    const wrap = el('div', { class: 'gmodal ' + cls, onclick: (e) => { if (e.target === wrap) close(); } }, box);
    document.body.append(wrap);
    addEventListener('keydown', onKey, true);
    addEventListener('hashchange', close);
    return close;
  }

  /* шторка с описанием характеристики */
  function sheet(st) {
    const info = st.info ? st.info() : {};
    const rows = (info.sources || []).filter(Boolean);
    let close = () => {};
    const box = el('div', { class: 'gsheet', role: 'dialog', 'aria-label': st.name },
      el('button', { class: 'gsheet-grip', 'aria-label': tx('Закрыть', 'Close'), onclick: () => close() }),
      el('div', { class: 'gsheet-head' }, icon(st.icon), el('b', { text: st.name }), el('span', { class: 'gsheet-val', text: st.value })),
      info.text ? el('p', { class: 'gsheet-text', text: info.text }) : null,
      info.points && info.points.length ? el('ul', {}, info.points.filter(Boolean).map((p) => el('li', { text: p }))) : null,
      rows.length ? el('div', {},
        el('div', { class: 'gsheet-cap', text: tx('Откуда берётся твоё значение', 'Where your value comes from') }),
        el('details', { class: 'gsheet-src', open: 'open' },
          el('summary', {}, el('b', { text: info.total || st.name }), el('span', { text: st.value })),
          rows.map(([k, v]) => el('div', { class: 'gsheet-row' }, el('span', { text: k }), el('b', { text: v }))))) : null);
    close = layer('gsheet-wrap', box);
  }

  const icon = (name) => el('span', { class: 's-ic' }, gicon(name ? 'images/icons/stats/' + name + '.webp' : null, 'gicon'));

  /* ---------- описания ---------- */
  function statDefs(d) {
    const bs = d.bonusStats || {}, prim = bs.primaryStats || {}, kr = bs.killRewardBonuses || {};
    const add = (list, map) => (list || []).filter((x) => +x.pct).map((x) => [label(map, x.key), (x.pct > 0 ? '+' : '') + loc(x.pct) + '%']);
    const flat = (list, map) => (list || []).filter((x) => +x.amount).map((x) => [label(map, x.key), '+' + big(x.amount)]);
    const def = (icn, name, raw, fmt, info) => (isNum(raw) ? { icon: icn, name, value: fmt(raw), info } : null);

    const atk = d.attackDamage && isNum(d.attackDamage.min) ? {
      icon: 'attack', name: tx('Урон атаки', 'Attack damage'), value: range(d.attackDamage), wide: true,
      info: () => {
        const b = d.attackDamageBreakdown || {};
        return { text: s('gaOn'), points: [s('gaOo'), s('gaOp')], total: tx('Итоговый урон', 'Final damage'), sources: [
          ...['weapon', 'jewelryFlat', 'starFlat'].map((k) => b[k] && +b[k].max ? [label(ATK, k), range(b[k])] : null),
          ...add(b.additive, ATK),
          ...(b.multiplicative || []).filter((x) => +x.pct).map((x) => [label(ATK, x.key), '×' + loc(x.mult, 3)]),
          ...flat(b.postBaseFlat, ATK)] };
      } } : null;

    const ret = d.retaliation || {};
    const trueMult = bs.petDamageTrueMultiplier;
    const primary = (key, icn, name, text, points, effects) => prim[key] && isNum(prim[key].value) ? {
      icon: icn, name, value: loc(prim[key].value),
      info: () => {
        const p = prim[key], src = p.sources || {};
        const names = { items: tx('Предметы', 'Items'), tree: tx('Звёздная карта', 'Star Map'), pet: tx('Питомец', 'Pet'), rune: tx('Руны', 'Runes'), gem: tx('Самоцветы', 'Gems'), petIncreased: tx('Питомец: прибавка в %', 'Pet: % increase') };
        return { text, points: [...points, ...effects.filter(([f]) => +p[f]).map(([f, r, e]) => tx('Сейчас даёт: ', 'Currently: ') + tx(r, e) + ' +' + loc(p[f], 1) + '%')],
          total: tx('Всего очков', 'Total points'), sources: Object.entries(src).filter(([, v]) => +v).map(([k, v]) => [names[k] || statName(k), '+' + loc(v)]) };
      } } : null;

    const reward = (icn, name, value, info) => ({ icon: icn, name, value, info });
    const killInfo = (kind, text, extra) => () => {
      const b = kr[kind] || {};
      return { text, points: [s('gX1'), extra], sources: [...add(b.added, {}), ...add(b.onTop, {}).map(([k, v]) => [k + tx(' (сверху)', ' (on top)'), v])] };
    };
    const asc = bs.ascentBonuses || {};
    const drop = (icn, name, total, mult, ascKey, text) => isNum(total) ? {
      icon: icn, name, value: plus(total) + (+mult > 1 ? ' ×' + loc(mult) : ''),
      info: () => ({ text, points: [s('gX0'), ascKey === 'material_drop_pct' ? s('gEQ') : null], total: tx('Итого', 'Total'),
        sources: +asc[ascKey] ? [[tx('в т. ч. Восхождение Arcstone', 'incl. Arcstone Ascent'), plus(asc[ascKey])]] : [] }),
    } : null;

    const dex = prim.dexterity || {};
    const fight = d.damageReductionFight || {};
    const over = bs.critOvercapBreakdown || {};
    const heal = bs.bloodthirstBreakdown || {};
    const crit = d.criticalDamage;

    return {
      atk,
      pet: isNum(trueMult) ? { icon: 'pet', name: tx('Урон питомца', 'Pet damage'), value: '×' + loc(trueMult),
        info: () => ({ text: s('gaPH'), points: [s('gaPK'), s('gaPL')], total: tx('Средний удар питомца', 'Average pet hit') + (isNum(bs.petDamageFinalAvg) ? ': ' + big(bs.petDamageFinalAvg) : ''),
          sources: [...flat(bs.petDamageFlatBreakdown, PET_FLAT), ...add(bs.petDamageBreakdown, PET)] }) } : null,
      ret: { icon: 'retaliation', name: tx('Возмездие', 'Retaliation'), value: +ret.max ? range(ret) : loc(d.thornsDamage || 0),
        info: () => ({ text: s('gaPP'), points: [s('gX7'), tx('Бьёт в ответ даже при уклонении. При блоке бьёт на ', 'It strikes back even when you dodge. A block makes it hit ') + loc((ret.blockBonus || 0.5) * 100) + tx('% сильнее.', '% harder.')],
          total: tx('Урон за атаку врага', 'Damage per enemy attack'), sources: [
            isNum(ret.defenseUsed) ? [tx('Защита в расчёте', 'Defense used'), big(ret.defenseUsed)] : null,
            ...[['basePct', 'Базовый бонус', 'Base bonus'], ['classSkillPct', 'Классовые навыки', 'Class skills'], ['stanceBasePct', 'Боевая стойка', 'Stance'], ['counterstrikePct', 'Контрудар', 'Counterstrike']]
              .filter(([k]) => +ret[k]).map(([k, r, e]) => [tx(r, e), plus(ret[k])])] }) },
      crit: def('crit-chance', tx('Шанс крита', 'Crit chance'), d.criticalStrikeChance, pct, () => ({ text: s('gaOB'), points: [s('gaOC'), tx('Шанс крита выше 100% превращается в критический урон.', 'Crit chance above 100% turns into crit damage.')] })),
      critd: def('crit-damage', tx('Крит. урон', 'Crit damage'), crit, pct, () => ({ text: tx('При критическом уроне ' + pct(crit) + ' крит наносит ' + pct(100 + +crit) + ' урона.', 'With ' + pct(crit) + ' crit damage a crit deals ' + pct(100 + +crit) + ' damage.'),
        points: [s('gaOF'), tx('Каждый персонаж начинает с 50%.', 'Every character starts with 50%.'), tx('Шанс крита выше 100% превращается в критический урон.', 'Crit chance above 100% turns into crit damage.')],
        sources: +over.bonus_crit_damage ? [[tx('в т. ч. из лишнего шанса крита', 'incl. excess crit chance'), plus(over.bonus_crit_damage)]] : [] })),
      dh: def('extra-hit', tx('Шанс доп. удара', 'Extra hit chance'), d.doubleHitChanceExact ?? d.doubleHitChance, pct, () => ({ text: s('gaP7'), points: [tx('При 100% ты всегда бьёшь дважды, выше — три раза и больше.', 'At 100% you always hit twice, above it three times or more.'), s('gaP9'), s('gaPa')] })),
      dd: def('double-damage', tx('Шанс двойного урона', 'Double damage chance'), d.doubleDamageChanceExact ?? d.doubleDamageChance, pct, () => ({ text: s('gaOX'), points: [tx('При 100% урон всегда двойной, выше — тройной и больше.', 'At 100% damage is always double, above it triple or more.'), s('gaOZ')] })),
      area: def('area', tx('Урон по области', 'Area damage'), d.areaDamage, pct, () => ({ text: s('gaOk'), points: [s('gaOm'), tx('Максимум — 100%.', 'Maximum is 100%.')] })),
      focus: def('focus', tx('Урон по цели', 'Focus damage'), d.focusDamage, (v) => '+' + pct(v), () => ({ text: s('gaPe'), points: [s('gaPf'), s('gaPg'), tx('Максимум — 100%.', 'Maximum is 100%.')] })),

      hp: def('max-life', tx('Макс. здоровье', 'Max health'), d.maxHealth, big, () => ({ text: s('gaPE'), points: [s('gaPF')] })),
      def: def('defense', tx('Защита', 'Defense'), d.defense, big, () => ({ text: s('gaOQ'), points: [s('gaOR'), s('gaOS')] })),
      dr: def('damage-reduction', tx('Снижение урона', 'Damage reduction'), d.damageReduction, pct, () => ({ text: s('gaOL'), points: [isNum(fight.level) ? tx('Показано для уровня монстров ' + fight.level + ', на котором ты сражаешься.', 'Shown for monster level ' + fight.level + ', the one you are fighting.') : null, s('gaOO')] })),
      dodge: def('dodge', tx('Шанс уклонения', 'Dodge chance'), d.dodgeChance ?? dex.dodge_chance, pct, () => ({ text: s('gaOU'), points: [s('gaOW')] })),
      block: def('block', tx('Шанс блока', 'Block chance'), d.blockChanceExact ?? d.blockChance, pct, () => ({ text: s('gaOr'), points: [tx('Заблокированная атака наносит половину урона, а возмездие бьёт на 50% сильнее.', 'A blocked attack deals half damage and your Retaliation hits 50% harder.')] })),
      loh: def('life-on-hit', tx('Здоровье за удар', 'Life on hit'), bs.lifeOnHit, big, () => ({ text: s('gaPw'), points: [s('gX2'), s('gcAJ')], total: tx('Итого', 'Total'),
        sources: isNum(heal.lifeOnHitBeforeBonus) && +heal.affixPercent ? [[tx('До бонуса лечения', 'Before healing bonus'), big(heal.lifeOnHitBeforeBonus)], [tx('Бонус лечения', 'Healing bonus'), plus(heal.affixPercent)]] : [] })),
      lok: def('life-on-kill', tx('Здоровье за убийство', 'Life on kill'), bs.lifeOnKill, big, () => ({ text: s('gaPy'), points: [s('gX2'), s('gcAJ')], total: tx('Итого', 'Total'),
        sources: isNum(heal.lifeOnKillBeforeBonus) && +heal.affixPercent ? [[tx('До бонуса лечения', 'Before healing bonus'), big(heal.lifeOnKillBeforeBonus)], [tx('Бонус лечения', 'Healing bonus'), plus(heal.affixPercent)]] : [] })),
      heal: def('life-on-hit', tx('Бонус лечения', 'Healing bonus'), bs.bloodthirstPercent, plus, () => ({ text: s('gaPo'), points: [s('gaPp'), s('gaPq'), s('gcAJ')] })),

      str: primary('strength', 'strength', tx('Сила', 'Strength'), s('gaPX'), [s('gaPY')], [['physical_damage_percent', 'физический урон', 'physical damage'], ['max_health_percent', 'здоровье', 'health'], ['retaliation_percent', 'возмездие', 'retaliation']]),
      dex: primary('dexterity', 'dexterity', tx('Ловкость', 'Dexterity'), s('gaOT'), [], [['dodge_chance', 'уклонение', 'dodge'], ['pet_damage_percent', 'урон питомца', 'pet damage']]),
      int: primary('intelligence', 'intelligence', tx('Интеллект', 'Intelligence'), s('gaPt'), [s('gaPu')], [['attack_damage_percent', 'урон атаки', 'attack damage'], ['pet_damage_percent', 'урон питомца', 'pet damage'], ['double_damage_chance', 'шанс двойного урона', 'double damage chance']]),

      xp: isNum((kr.experience || {}).total ?? bs.expGainPercent) ? reward('experience', tx('Бонус опыта', 'XP bonus'), plus((kr.experience || {}).total ?? bs.expGainPercent), killInfo('experience', s('gaP5'), s('gaP6'))) : null,
      gold: isNum((kr.gold || {}).total ?? bs.goldGainPercent) ? reward('gold', tx('Бонус золота', 'Gold bonus'), plus((kr.gold || {}).total ?? bs.goldGainPercent), killInfo('gold', s('gaPl'), s('gaPm'))) : null,
      items: drop('item-drops', tx('Выпадение предметов', 'Item drop'), bs.totalItemDropChance, bs.effectiveItemDropMultiplier, 'item_drop_pct', s('gaPv')),
      mats: drop('material-drops', tx('Выпадение материалов', 'Material drop'), bs.totalMaterialDropChance, bs.effectiveMaterialDropMultiplier, 'material_drop_pct', s('gaPD')),
      runes: drop('rune-drops', tx('Выпадение рун', 'Rune drop'), bs.totalRuneDropChance, bs.effectiveRuneDropMultiplier, 'rune_drop_pct', s('gaPT')),
      rubies: drop('ruby-drops', tx('Выпадение рубинов', 'Ruby drop'), bs.totalRubyDropChance, bs.effectiveRubyDropMultiplier, 'ruby_drop_pct', s('gaPS')),
    };
  }

  /* ---------- окно «Характеристики персонажа» ---------- */
  /* view = { data } — чужой (неактивный) персонаж из friend-view: без безделушек и гильдии */
  async function statsModal(view) {
    if (!L.hasToken()) return IA.activate('account');
    let d, trk, guild, cfg;
    if (view && view.data) d = view.data;
    else try {
      [d, trk, guild, cfg] = await Promise.all([L.dashboard(), L.get('/api/trinkets').catch(() => null),
        L.get('/api/guild').catch(() => null), L.get('/api/config/game', 3600000).catch(() => null)]);
    } catch (e) { return IA.toast(e.message, 4500); }
    const D = statDefs(d);
    const cell = (st) => st ? el('button', { class: 'stat' + (st.wide ? ' wide' : ''), onclick: () => sheet(st) },
      icon(st.icon), el('span', { class: 's-tx' }, el('span', { class: 's-lb', text: st.name }), el('b', { text: st.value }))) : null;
    const section = (title, keys, cls, extra) => {
      const cells = keys.map((k) => cell(D[k])).filter(Boolean);
      return cells.length ? [el('h4', { text: title }), el('div', { class: 'stats' + (cls ? ' ' + cls : '') }, cells), extra || null] : [];
    };
    /* строка «название ? … значение» внизу окна: тоже открывает описание */
    const row = (name, value, base, info) => {
      const st = { icon: base && base.icon, name, value, info: info || (base && base.info) };
      return el('button', { class: 'srow', onclick: () => sheet(st) },
        el('span', { class: 'srow-k' }, el('span', { text: name }), el('span', { class: 'srow-q', text: '?' })), el('b', { class: 'srow-v', text: value }));
    };
    const block = (title, rows, note) => rows.length ? [el('h4', { text: title }), note ? el('p', { class: 'small muted', text: note }) : null, el('div', { class: 'srows' }, rows)] : [];

    const gb = (guild && guild.guild && guild.guild.bonuses) || {};
    const hall = [['ruby_drop_pct', 'rubies'], ['material_drop_pct', 'mats'], ['rune_drop_pct', 'runes'], ['gem_drop_pct', null, 'Выпадение самоцветов', 'Gem drop', 'gaPk'], ['pet_egg_drop_pct', null, 'Выпадение яиц питомцев', 'Pet egg drop', 'gaPI']]
      .filter(([k]) => +gb[k]).map(([k, ref, r, e, txt]) => {
        const base = ref && D[ref];
        return row(base ? base.name : tx(r, e), plus(Math.round(gb[k] * 10) / 10), base, () => ({ text: base ? base.info().text : s(txt), points: [tx('Бонус гильдии.', 'Guild bonus.')] }));
      });

    /* Звёздная карта: множители слоя созвездий */
    const STAR = { pt_attack: 'atk', pt_pet: 'pet', pt_focus: 'focus', pt_area: 'area', pt_retaliation: 'ret', pt_crit_damage: 'critd', pt_max_life: 'hp', pt_defense: 'def' };
    const star = Object.entries(d.constellationLayer || {}).filter(([, v]) => +v && +v !== 1).map(([k, v]) => {
      const base = D[STAR[k]];
      const value = k === 'pt_focus' || k === 'pt_area' ? '+' + loc((v - 1) * 100) + '%' : '×' + loc(v);
      return row(base ? base.name : statName(k.replace(/^pt_/, '')), value, base, () => ({
        text: base ? base.info().text : tx('Множитель Звёздной карты.', 'Star Map multiplier.'),
        points: [tx('Звёздная карта умножает это значение сверху остальных бонусов.', 'The Star Map multiplies this on top of other bonuses.')] }));
    });

    /* Безделушки: bonus_pct получают урон, питомец, возмездие и здоровье; остальное — из строк надетых */
    const KIND = { might: ['atk', 'Урон атаки', 'Attack damage'], fang: ['pet', 'Урон питомца', 'Pet damage'], thorns: ['ret', 'Возмездие', 'Retaliation'], vigor: ['hp', 'Макс. здоровье', 'Max health'],
      fortune: ['gold', 'Бонус золота', 'Gold bonus'], insight: ['xp', 'Бонус опыта', 'XP bonus'], ruin: [null, 'Урон боссам', 'Boss damage'], spire: [null, 'Урон в Башне', 'Tower damage'] };
    const trinkets = [];
    if (trk) {
      const bonus = +trk.bonus_pct || 0, sum = {};
      (trk.lines || []).filter((l) => l.active !== false).forEach((l) => { sum[l.kind] = (sum[l.kind] || 0) + +l.value; });
      if (bonus) {
        trinkets.push(row(tx('Бонус безделушек', 'Trinket bonus'), plus(bonus), null, () => ({ text: tx('Общий бонус безделушек: усиливает урон атаки, урон питомца, возмездие и макс. здоровье.', 'Shared trinket bonus: raises attack damage, pet damage, retaliation and max health.') })));
        ['might', 'fang', 'thorns', 'vigor'].forEach((k) => { sum[k] = (sum[k] || 0) + bonus; });
      }
      Object.entries(sum).filter(([k, v]) => v && KIND[k]).forEach(([k, v]) => {
        const [ref, r, e] = KIND[k], base = D[ref];
        const extra = k === 'ruin' ? tx('Атаки, питомец и возмездие бьют боссов сильнее.', 'Attacks, pet and retaliation hit bosses harder.') : k === 'spire' ? tx('В Башне атаки, питомец и возмездие бьют сильнее.', 'In the Tower attacks, pet and retaliation hit harder.') : '';
        trinkets.push(row(tx(r, e), plus(v), base, () => ({ text: base ? base.info().text : extra || tx('Бонус надетой безделушки.', 'Equipped trinket bonus.'),
          points: [tx('Бонус от безделушек умножает итог отдельно.', 'The trinket bonus multiplies the total separately.')] })));
      });
      const un = trk.unbroken && +trk.unbroken.pct;
      if (un) {
        const p = findParams(cfg);
        trinkets.push(row(tx('Несломленный', 'Unbroken'), plus(un), null, () => ({ text: tx('Сила безделушки «Тлеющий фонарь»: бонус растёт, пока персонаж не погибает.', 'Trinket power: grows while your character stays alive.'),
          points: [p ? tx('+' + loc(p.per_step_pct) + '% каждые ' + loc(p.step_minutes) + ' мин, максимум +' + loc(p.max_pct) + '%.', '+' + loc(p.per_step_pct) + '% every ' + loc(p.step_minutes) + ' min, up to +' + loc(p.max_pct) + '%.') : null,
            isNum(trk.unbroken.seconds) ? tx('Без гибели: ' + loc(Math.floor(trk.unbroken.seconds / 3600)) + ' ч.', 'Alive for ' + loc(Math.floor(trk.unbroken.seconds / 3600)) + ' h.') : null] })));
      }
    }

    layer('gstats', el('div', { class: 'gmodal-box', role: 'dialog', 'aria-label': tx('Характеристики персонажа', 'Character stats') },
      el('div', { class: 'gmodal-head' }, el('h3', { text: tx('Характеристики персонажа', 'Character stats') }),
        isNum(d.gear_score) ? el('button', { class: 'gtag head-tag', onclick: () => sheet({ name: 'GS', value: loc(d.gear_score), info: () => ({ text: tx('Насколько развиты твои ячейки снаряжения.', 'How developed your gear slots are.'), points: [tx('Учитываются тир, уровень и пробуждения каждой ячейки Кузницы, а также редкость каждого надетого предмета.', 'Counts tier, level and awakenings of each Forge slot and the rarity of each equipped item.'), tx('Аффиксы, бонусы предметов, самоцветы и руны не учитываются.', 'Affixes, item bonuses, gems and runes do not count.')] }) }) }, 'GS ' + loc(d.gear_score)) : null,
        el('button', { class: 'icon-btn', 'aria-label': tx('Закрыть', 'Close'), onclick: (e) => e.target.closest('.gmodal').remove() }, '✕')),
      el('p', { class: 'small muted', text: tx('Нажми на характеристику, чтобы узнать о ней.', 'Tap a stat to learn about it.') }),
      section(tx('Урон', 'Damage'), ['atk', 'pet', 'ret', 'crit', 'critd', 'dh', 'dd', 'area', 'focus']),
      section(tx('Защита', 'Defense'), ['hp', 'def', 'dr', 'dodge', 'block', 'loh', 'lok', 'heal']),
      section(tx('Атрибуты', 'Attributes'), ['str', 'dex', 'int'], 'three'),
      section(tx('Награды', 'Rewards'), ['xp', 'gold', 'items', 'mats', 'runes', 'rubies']),
      block(tx('Добыча Зала гильдии', 'Guild hall loot'), hall),
      block(tx('Звёздная карта', 'Star Map'), star),
      block(tx('Безделушки', 'Trinkets'), trinkets)));
  }
  function findParams(o, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 6) return null;
    if (isNum(o.per_step_pct) && isNum(o.step_minutes) && isNum(o.max_pct)) return o;
    for (const v of Object.values(o)) { const r = findParams(v, depth + 1); if (r) return r; }
    return null;
  }

  IA.showStats = statsModal;
})();
