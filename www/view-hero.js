/* Разделы персонажа как в игре: Руны, Самоцветы, Материалы,
   Звёздная карта, Класс, Мастерство. */
(function () {
  'use strict';
  const { el } = IA;
  const L = IA.live;
  const { liveView, card, line, bar, art, num, tx, cap, confirmAct, modal, elem } = IA.ui;

  const COLORS = { red: '#a9323a', green: '#3b763d', blue: '#21679f', pink: '#9c3d63', purple: '#6b3390', yellow: '#b07814', orange: '#b07814', cyan: '#16808a', teal: '#16808a' };
  const color = (c) => COLORS[c] || c || '#473d58';
  const STATS = { attack_damage: 'Урон', attack_damage_percent: 'Урон %', max_health: 'Здоровье', max_health_percent: 'Здоровье %', defense: 'Защита', critical_damage: 'Крит. урон', critical_strike_chance: 'Шанс крита', pet_damage: 'Урон питомца', pet_damage_percent: 'Урон питомца %', gold_gain: 'Бонус золота', exp_gain: 'Бонус опыта', item_drop_chance: 'Шанс предмета', material_drop_chance: 'Шанс материалов', strength: 'Сила', dexterity: 'Ловкость', intelligence: 'Интеллект', double_hit_chance: 'Шанс двойного удара', double_damage_chance: 'Шанс двойного урона', life_on_hit: 'Здоровье за удар', life_on_kill: 'Здоровье за убийство', max_hp_flat: 'Здоровье', attack_damage_flat: 'Урон', area_damage_pct: 'Урон по области', crit_damage: 'Крит. урон', pet_damage_flat: 'Урон питомца', attack_damage_pct: 'Урон %', pet_damage_pct: 'Урон питомца %', max_health_pct: 'Здоровье %', defense_pct: 'Защита %', retaliation_pct: 'Возмездие %' };
  const stat = (s) => (IA.lang === 'ru' && STATS[s]) || cap(String(s).replace(/_/g, ' '));
  // Element.append не разворачивает массивы и печатает null — чистим сами
  const add = (root, ...kids) => root.append(...kids.flat().filter(Boolean));
  const pill = (text) => el('span', { class: 'gtag', text });
  const empty = (text) => card(el('p', { class: 'muted', text }));

  /* ------------------------------ Руны ------------------------------ */
  function runeInfo(r) {
    modal(r.type.name + ' · ' + tx('ур. ', 'lv. ') + r.level,
      line(tx('Форма', 'Shape'), r.shape.name + ' (' + r.shape.width + '×' + r.shape.height + ')'),
      line(stat(r.type.primary_stat), '+' + num(r.bonus.primary_value)),
      r.bonus.secondary_stat ? line(stat(r.bonus.secondary_stat), '+' + num(r.bonus.secondary_value)) : null,
      line(tx('Пробуждение', 'Awakening'), num(r.awaken && r.awaken.rank)),
      line(tx('Цена улучшения (пыль)', 'Upgrade cost (dust)'), num(r.upgrade_cost)),
      r.locked ? pill(tx('Заблокирована', 'Locked')) : null);
  }
  const runeCell = (r, style) => el('button', { class: 'rune', style: 'background:' + color(r.type.color) + ';' + (style || ''), onclick: () => runeInfo(r) },
    el('b', { text: r.type.name.charAt(0) }), el('small', { text: style ? String(r.level) : tx('Ур. ', 'Lv. ') + r.level }));
  liveView('runes', ['/api/runes'], (root, d) => {
    const g = d.grid || { width: 1, height: 1, runes: [] };
    add(root, el('div', { class: 'row' }, pill(tx('Набор ', 'Set ') + d.active_grid_slot), el('span', { class: 'spacer' }),
      pill('◈ ' + tx('Пыль ', 'Dust ') + num(d.rune_dust)), pill('⬢ ' + tx('Ядра ', 'Cores ') + num(d.runic_cores))),
      card(el('h4', { text: tx('Сетка рун', 'Rune grid') + ' · ' + g.width + '×' + g.height }),
        el('div', { class: 'rune-grid', style: 'grid-template-columns:repeat(' + g.width + ',1fr)' },
          (g.runes || []).map((r) => runeCell(r, 'grid-column:' + (r.grid_x + 1) + '/span ' + r.shape.width + ';grid-row:' + (r.grid_y + 1) + '/span ' + r.shape.height)))),
      (d.active_rune_words || []).length ? card(el('h4', { text: tx('Рунные слова', 'Rune words') + ' (' + d.active_rune_words.length + ')' }),
        d.active_rune_words.map((w) => el('div', { class: 'runeword' }, el('b', { text: (w.locked ? '🔒 ' : '') + w.name }),
          el('div', { class: 'row' }, (w.bonuses || []).map((b) => pill('+' + num(b.value) + (b.is_percentage ? '%' : '') + ' ' + stat(b.stat))))))) : null,
      (d.stats_summary || []).length ? card(el('h4', { text: tx('Бонусы рун', 'Rune bonuses') }), d.stats_summary.map((s) => line(stat(s.stat), s.formatted))) : null,
      card(el('h4', { text: tx('Сумка рун', 'Rune bag') + ' ' + (d.total_rune_count ?? '') + '/' + (d.max_runes ?? '') }),
        el('div', { class: 'rune-bag' }, (d.inventory_runes || []).map((r) => runeCell(r)))));
  });

  /* ------------------------------ Самоцветы ------------------------------ */
  const GEMS = { garnet: ['Гранат', '#c0392b'], jade: ['Нефрит', '#27ae60'], lapis: ['Лазурит', '#2e86de'], amber: ['Янтарь', '#f39c12'] };
  const gemName = (f) => (IA.lang === 'ru' && GEMS[f] && GEMS[f][0]) || cap(f);
  const gemArt = (g) => art('images/items/gems/' + g.family + '-' + g.rarity_slug + '.webp', gemName(g.family));
  function gemInfo(g) {
    const prev = Object.entries(g.primaries_preview || {});
    const where = { weapon: tx('Оружие', 'Weapon'), torch: tx('Факел', 'Torch'), armor: tx('Броня', 'Armor'), jewelry: tx('Украшения', 'Jewelry'), offhand: tx('Левая рука', 'Off-hand') };
    modal(gemName(g.family) + ' · ' + cap(g.rarity_slug),
      line(tx('Качество', 'Quality'), g.quality + '%'),
      (g.secondaries || []).map((s) => line(stat(s.stat), '+' + num(s.value))),
      prev.length ? el('h4', { text: tx('В гнезде даст', 'When socketed') }) : null,
      prev.flatMap(([k, list]) => (list || []).map((p) => line(where[k] || k, stat(p.stat) + ' +' + num(p.value)))));
  }
  liveView('gems', ['/api/gems'], (root, d) => {
    add(root, el('div', { class: 'row' }, pill((d.bag_count ?? 0) + '/' + (d.bag_cap ?? 0)), pill(tx('Пыль ', 'Dust ') + num(d.gem_dust))),
      el('div', { class: 'row' }, Object.entries((d.counts && d.counts.by_family) || {}).map(([f, n]) =>
        el('span', { class: 'gtag', style: 'border-color:' + ((GEMS[f] || [])[1] || '#555'), text: gemName(f) + ' ' + n }))),
      (d.bag || []).length ? el('div', { class: 'gem-bag' }, d.bag.map((g) =>
        el('button', { class: 'gem', style: 'border-color:' + ((GEMS[g.family] || [])[1] || '#555'), onclick: () => gemInfo(g) },
          gemArt(g), el('small', { text: g.quality + '%' })))) : empty(tx('Сумка пуста', 'Bag is empty')));
    const sockets = Object.values(d.sockets || {}).filter((s) => (s.sockets || []).some((x) => x.gem));
    if (sockets.length) add(root, card(el('h4', { text: tx('Вставлены', 'Socketed') }), sockets.map((s) =>
      line(cap(s.track.replace(/_/g, ' ')), s.sockets.filter((x) => x.gem).map((x) => gemName(x.gem.family) + ' ' + (x.gem.quality ?? '') + '%').join(', ')))));
  });

  /* ------------------------------ Материалы ------------------------------ */
  const MAT = { 'iron-fragment': 'Железный фрагмент', 'steel-fragment': 'Стальной фрагмент', 'mithril-fragment': 'Мифриловый фрагмент', 'adamantine-fragment': 'Адамантиновый фрагмент', 'celestial-fragment': 'Небесный фрагмент', 'uncommon-essence': 'Необычная эссенция', 'rare-essence': 'Редкая эссенция', 'epic-essence': 'Эпическая эссенция', 'legendary-essence': 'Легендарная эссенция' };
  liveView('materials', ['/api/dashboard', '/api/config/game'], (root, d, cfg) => {
    const have = d.craftingMaterials || {};
    const info = new Map((cfg.materials || []).map((m) => [m.slug, m]));
    const groups = [['fragment', tx('Фрагменты', 'Fragments'), tx('Для улучшения уровня', 'For level upgrades')],
      ['essence', tx('Эссенции тира', 'Tier essences'), tx('Для улучшения тира и новых аффиксов', 'For tier and affixes')],
      ['', tx('Прочие материалы', 'Other materials'), '']];
    const kind = (slug) => { const ty = (info.get(slug) || {}).type; return ty === 'fragment' || ty === 'essence' ? ty : ''; };
    for (const [type, title, hint] of groups) {
      const list = Object.keys(have).filter((s) => kind(s) === type && have[s] > 0);
      list.sort((a, b) => ((info.get(a) || {}).tier || 0) - ((info.get(b) || {}).tier || 0));
      if (!list.length) continue;
      add(root, el('h3', { class: 'sect', text: title }), hint ? el('div', { class: 'small muted', text: hint }) : null,
        el('div', { class: 'mat-grid' }, list.map((s) => {
          const m = info.get(s) || {};
          return el('div', { class: 'mat r' + (m.tier || 1) }, art(m.icon ? 'images/items/materials/' + m.icon : '', m.name || s),
            el('div', {}, el('span', { text: (IA.lang === 'ru' && MAT[s]) || m.name || cap(s.replace(/-/g, ' ')) }), el('b', { text: '×' + num(have[s]) })));
        })));
    }
  });

  /* ------------------------------ Навыки: звёздная карта ------------------------------ */
  liveView('talents', ['/api/skills'], (root, d) => {
    const bonus = Object.entries(d.skillTreeBonuses || {}).filter(([, v]) => v);
    add(root, card(el('h3', { text: tx('Звёздная карта', 'Star map') }),
      line(tx('Свободные очки', 'Free points'), num(d.treePoints)),
      el('h4', { text: tx('Твой билд', 'Your build') }),
      bonus.length ? el('div', { class: 'row' }, bonus.map(([k, v]) => pill(stat(k) + ' +' + num(v)))) : el('p', { class: 'muted', text: tx('Бонусов пока нет', 'No bonuses yet') }),
      el('button', { class: 'btn primary wide', onclick: () => IA.activate('starmap') }, tx('Открыть планировщик карты', 'Open map planner'))));
  });

  /* ------------------------------ Навыки: класс ------------------------------ */
  liveView('classes', ['/api/skills'], (root, d) => {
    const ranks = d.characterClassSkills || {};
    add(root, el('div', { class: 'row' }, pill(d.characterClassName || ''), el('span', { class: 'spacer' }), pill('★ ' + num(d.availableSkillPoints))),
      el('div', { class: 'trees' }, (d.classSkillTabs || []).map((tree, i) => {
        const spent = tree.skills.reduce((s, k) => s + (ranks[k.id] || 0), 0);
        const tiers = [...new Set(tree.skills.map((k) => k.tier))].sort((a, b) => a - b);
        return el('div', { class: 'tree t' + i }, el('div', { class: 'tree-head' }, el('b', { text: tree.name }), pill(String(spent))),
          tiers.map((t) => {
            const list = tree.skills.filter((k) => k.tier === t);
            const need = Math.max(...list.map((k) => k.points_required_to_unlock || 0));
            return el('div', { class: 'tier' + (spent < need ? ' locked' : '') },
              el('small', { class: 'muted', text: tx('Ступень ', 'Tier ') + t + (spent < need ? ' · ' + need + tx(' очк.', ' pts') : '') }),
              el('div', { class: 'tier-skills' }, list.map((k) => el('button', { class: 'cskill' + (ranks[k.id] ? ' on' : ''), onclick: () => modal(k.name,
                el('p', { text: k.description }), line(tx('Ранг', 'Rank'), (ranks[k.id] || 0) + '/' + k.max_rank),
                line(tx('Нужен уровень', 'Level required'), num(k.level_requirement))) },
                art('images/classes/skills/' + String(k.image || '').replace(/^.*classes\/skills\//, ''), k.name),
                el('small', { text: (ranks[k.id] || 0) + '/' + k.max_rank })))));
          }));
      })));
  });

  /* ------------------------------ Навыки: мастерство ------------------------------ */
  const ELC = { fire: '#e0484f', water: '#3d8fe0', air: '#7fb8c9', earth: '#c08a2e', poison: '#6fbf3d', nature: '#2f9e4f' };
  liveView('mastery', ['/api/mastery'], (root, d) => {
    add(root, el('div', { class: 'row' }, el('span', { class: 'spacer' }), pill('◆ ' + tx('Осколки ', 'Shards ') + num(d.elemental_shards))),
      card(el('p', { class: 'small muted', text: tx('Мастерство стихии даёт бонусный урон монстрам, уязвимым к ней. В боях с боссами применяется высшее мастерство.',
        'Element mastery adds damage against monsters weak to it. Boss fights use your highest mastery.') })),
      (d.elements || []).map((e) => el('div', { class: 'card mastery' }, art('images/icons/mastery-' + e.element + '.webp', elem(e.element)),
        el('div', { class: 'grow' }, el('b', { text: elem(e.element) }),
          el('div', { class: 'small muted', text: tx('Уровень ', 'Level ') + e.level + '/10 · ' + e.percent + '% ' + tx('доп. урон', 'bonus damage') }),
          el('div', { class: 'thin', style: '--c:' + (ELC[e.element] || '#888') }, el('i', { style: 'width:' + e.level * 10 + '%' }))),
        e.is_maxed ? pill('MAX') : el('button', { class: 'btn small', disabled: d.elemental_shards < e.next_cost, onclick: () => confirmAct(elem(e.element),
          tx('Улучшить мастерство за ', 'Upgrade mastery for ') + e.next_cost + tx(' осколков?', ' shards?'), '/api/mastery/' + e.element + '/upgrade', null, () => IA.activate('mastery')) },
          tx('Улучшить', 'Upgrade') + ' ◆' + e.next_cost))));
  });
})();
