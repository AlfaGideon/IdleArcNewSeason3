/* Советы: стратегия класса, официальные сборки КЗ, приоритеты навыков и вещей. */
(function () {
  'use strict';
  const { el, clear, t, clsName, statName, fmtNum } = IA;

  const GOALS = ['attack', 'pet', 'retaliation', 'economy', 'sustain', 'hybrid'];
  const GOAL_RU = {
    attack: 'Урон (атака)', pet: 'Питомец', retaliation: 'Ответный удар',
    economy: 'Экономика', sustain: 'Выживание', hybrid: 'Гибрид',
  };
  function goalName(g) { return IA.lang === 'ru' ? (GOAL_RU[g] || g) : IA.titleCase(g); }

  /* Цель по умолчанию для класса — из официальных recommended_builds. */
  function defaultGoal(cls, sm) {
    const b = (sm.recommended_builds || []).find((x) => x.class_ids?.includes(cls) && x.id !== 'harmony');
    return b ? b.goal : 'attack';
  }

  /* ---------------- официальные сборки: человекочитаемые шаги ---------------- */
  function powerByKey(sm, key) { return sm.powers && sm.powers[key]; }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }
  function resolveKeystone(sm, id) {
    // Имена в config (v5) частично совпадают с display-именами сил планировщика (v18).
    for (const [k, p] of Object.entries(sm.powers || {})) if (slug(p.name) === id) return { key: k, name: p.name, fx: p.effects };
    if (sm.powers && sm.powers[id]) return { key: id, name: sm.powers[id].name, fx: sm.powers[id].effects };
    return { key: null, name: IA.titleCase(id), fx: null, missing: true };
  }
  function stepText(sm, step) {
    const out = [];
    if (step.fill) out.push({ ic: '◆', text: (IA.lang === 'ru' ? 'Заполни главы семейства ' : 'Fill family ') + '<b>' + IA.titleCase(step.fill) + '</b>' });
    if (step.keystone) {
      const p = resolveKeystone(sm, step.keystone);
      out.push({ ic: '★', text: (IA.lang === 'ru' ? 'Сила пересечения: ' : 'Crossing power: ') + '<b>' + p.name + '</b>' + (p.missing ? ' <span class="muted small">(' + step.keystone + ')</span>' : '') });
    }
    if (step.origin) out.push({ ic: '✦', text: (IA.lang === 'ru' ? 'Происхождение: ' : 'Origin: ') + step.origin.map((o) => '<b>' + IA.titleCase(o.replace(/^origin_/, '')) + '</b>').join(', ') });
    if (step.stars) {
      const list = step.stars.map(([s, w]) => '<b>' + IA.titleCase(s) + '</b>' + (w !== 1 ? ' ×' + w : '')).join(', ');
      out.push({ ic: '✧', text: (IA.lang === 'ru' ? 'Приоритетные звёзды: ' : 'Star priorities: ') + list + (step.to_rank ? ` <span class="muted small">(до ранга ${step.to_rank})</span>` : '') });
    }
    return out;
  }

  /* ---------------- чек-лист по ML (официальные гейты) ---------------- */
  function mlGates(sys) {
    const gates = [];
    const locks = sys.guide_locks || {};
    const lockML = { gear: 2, dungeon: 2, pets: 2, forge: 3, star_map: 3, class_skills: 3, time_boosts: 3, boss: 5, runes: 10, gems: 20, mastery: 30 };
    for (const [k, v] of Object.entries(locks)) gates.push({ ml: v.monster_level ?? lockML[k], key: k });
    const extra = [
      { ml: 30, key: 'trinket_1' }, { ml: 100, key: 'trinket_2' }, { ml: 185, key: 'trinket_3' },
      { ml: 20, key: 'gem_socket' }, { ml: 65, key: 'gem_socket2' }, { ml: 115, key: 'gem_socket3' }, { ml: 160, key: 'gem_socket4' },
      { ml: 100, key: 'pet_evolve' },
    ];
    gates.push(...extra);
    gates.sort((a, b) => a.ml - b.ml);
    return gates;
  }
  const GATE_NAME = {
    gear: ['Экипировка', 'Gear'], dungeon: ['Подземелье', 'Dungeon'], pets: ['Питомцы', 'Pets'],
    forge: ['Кузница', 'Forge'], star_map: ['Карта звёзд', 'Star Map'],
    class_skills: ['Классовые навыки', 'Class skills'], time_boosts: ['Тайм-бусты', 'Time boosts'],
    boss: ['Босс', 'Boss'], runes: ['Руны', 'Runes'], gems: ['Гемы', 'Gems'],
    mastery: ['Мастерство', 'Mastery'], trinket_1: ['1-й слот тринкета', 'Trinket slot 1'],
    trinket_2: ['2-й слот тринкета', 'Trinket slot 2'], trinket_3: ['3-й слот тринкета', 'Trinket slot 3'],
    gem_socket: ['1-й сокет гема', 'Gem socket 1'], gem_socket2: ['2-й сокет', 'Gem socket 2'],
    gem_socket3: ['3-й сокет', 'Gem socket 3'], gem_socket4: ['4-й сокет', 'Gem socket 4'],
    pet_evolve: ['Эволюция питомца', 'Pet evolve'],
  };
  function gateLabel(key) {
    const g = GATE_NAME[key]; if (!g) return IA.titleCase(key);
    return IA.lang === 'ru' ? g[0] : g[1];
  }

  /* ---------------- стойки ---------------- */
  function stanceFor(goal) {
    return { attack: 'aggressive', pet: 'beastmaster', retaliation: 'bulwark', sustain: 'bulwark', economy: 'harmony', hybrid: 'harmony' }[goal] || 'harmony';
  }

  async function render(root) {
    const { starmap: sm, classes: cl, systems: sys, gear: ge, forge: fg } = IA.data;
    if (IA.harmonyCard) IA.harmonyCard(root);
    const p = IA.profile();
    const goal = p.goal || defaultGoal(p.cls, sm);

    /* --- селектор профиля --- */
    const selCls = el('select', { onchange: (e) => { const np = { ...IA.profile(), cls: +e.target.value, goal: null }; np.goal = defaultGoal(np.cls, sm); IA.setProfile(np); render2(); } },
      [1, 2, 3, 4, 5].map((id) => el('option', { value: id, selected: id === p.cls }, clsName(id))));
    const selGoal = el('select', { onchange: (e) => { IA.setProfile({ ...IA.profile(), goal: e.target.value }); render2(); } },
      GOALS.map((g) => el('option', { value: g, selected: g === goal }, goalName(g))));
    const inpML = el('input', { type: 'number', min: 1, max: 9843, value: p.ml || 1, style: 'width:90px', onchange: (e) => { IA.setProfile({ ...IA.profile(), ml: Math.max(1, +e.target.value || 1) }); render2(); } });

    const head = el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('label', { class: 'field' }, t('common.class'), selCls),
        el('label', { class: 'field' }, 'Цель / Goal', selGoal),
        el('label', { class: 'field' }, t('common.ml'), inpML),
        el('span', { class: 'spacer' }),
        IA.live && IA.live.hasToken() ? el('button', { class: 'btn small primary', onclick: () => IA.activate('now') }, t('tab.now') + ' →') : null,
        el('button', { class: 'btn small', onclick: () => IA.activate('skills') }, t('adv.open_planner') + ' →')));
    root.append(head);

    const grid = el('div', { class: 'grid c2' });
    root.append(grid);
    render2();

    function render2() {
      const pr = IA.profile();
      const g = pr.goal || defaultGoal(pr.cls, sm);
      clear(grid);
      grid.append(cardStrategy(pr.cls, g), cardStarMap(pr.cls, g), cardSkills(pr.cls, g), cardGear(pr.cls, pr.ml || 1, g), cardStance(g), cardGates(pr.ml || 1));
    }

    /* ==================== Стратегия ==================== */
    function cardStrategy(cls, g) {
      const builds = (sm.recommended_builds || []).filter((b) => b.class_ids?.includes(cls));
      const main = builds.find((b) => b.goal === g) || builds[0];
      const card = el('div', { class: 'card' }, el('h3', {}, t('adv.strategy')));
      if (main) {
        card.append(el('p', { class: 'row' },
          el('span', { class: 'chip violet' }, main.name_en),
          el('span', { class: 'chip plain' }, goalName(main.goal)),
          main.id === 'harmony' ? el('span', { class: 'chip good' }, 'Harmony') : null));
        const ul = el('ul', { class: 'plain' });
        let n = 0;
        for (const step of main.steps) for (const s of stepText(sm, step)) {
          ul.append(el('li', { html: `<span class="muted">${s.ic}</span> ${s.text}` }));
          n++;
        }
        card.append(ul);
        if (builds.length > 1) {
          card.append(el('h4', { text: IA.lang === 'ru' ? 'Альтернативы класса' : 'Class alternatives' }));
          for (const b of builds.filter((x) => x !== main)) {
            card.append(el('div', { class: 'row', style: 'margin:4px 0' },
              el('span', { class: 'chip' }, b.name_en), el('span', { class: 'chip plain' }, goalName(b.goal))));
          }
        }
      } else card.append(el('p', { class: 'muted', text: '—' }));
      card.append(el('p', { class: 'small muted' }, IA.lang === 'ru'
        ? 'Источник: официальный /api/config/game → constellations.recommended_builds.'
        : 'Source: official /api/config/game → constellations.recommended_builds.'));
      return card;
    }

    /* ==================== Карта звёзд ==================== */
    function cardStarMap(cls, g) {
      const card = el('div', { class: 'card' }, el('h3', {}, t('adv.starmap')));
      // Семейства по цели: goal_of_family (config) + порядок из официальной сборки.
      const famGoal = { blade: 'attack', beast: 'pet', rampart: 'retaliation', fury: 'attack', vigor: 'sustain', plunder: 'economy', origin: 'hybrid' };
      const order = Object.entries(famGoal).sort((a, b) => (a[1] === g ? -1 : 0) - (b[1] === g ? -1 : 0)).map(([f]) => f);
      const list = el('ol', { class: 'plain' });
      for (const f of order) {
        const st = sm.family_stats && sm.family_stats[f];
        const txt = st ? Object.entries(st).slice(0, 3).map(([k, v]) => statName(k) + ' ' + (typeof v === 'number' ? (v > 0 ? '+' : '') + v : '')).join(', ') : '';
        list.append(el('li', { html: `<b>${IA.titleCase(f)}</b> <span class="muted small">→ ${goalName(famGoal[f])}</span>${txt ? `<br><span class="small muted">${txt}</span>` : ''}` }));
      }
      card.append(el('p', { class: 'small muted', text: IA.lang === 'ru' ? 'Порядок глав по цели (официальные goal_of_family):' : 'Chapter order by goal (official goal_of_family):' }), list);
      const gw = sm.goal_weights && sm.goal_weights[g];
      if (gw) {
        const top = Object.entries(gw).filter(([, v]) => v >= 0.5).map(([k, v]) => statName(k.replace(/^pt_/, '')) + ' ×' + v);
        if (top.length) card.append(el('p', { class: 'small' }, el('span', { class: 'chip gold' }, (IA.lang === 'ru' ? 'Веса целей: ' : 'Goal weights: ') + top.join(', '))));
      }
      card.append(el('div', { class: 'row', style: 'margin-top:8px' },
        el('button', { class: 'btn primary', onclick: () => { location.hash = 'starmap'; IA.activate('starmap'); } }, t('adv.open_planner'))));
      return card;
    }

    /* ==================== Навыки ==================== */
    function cardSkills(cls, g) {
      const card = el('div', { class: 'card' }, el('h3', {}, t('adv.skills')));
      const prio = IA.skillPriorities ? IA.skillPriorities(cls, g) : [];
      for (const tree of prio) {
        card.append(el('h4', { text: tree.name }));
        const ul = el('ul', { class: 'plain' });
        for (const s of tree.top) {
          ul.append(el('li', { html: `<b>${s.name}</b> <span class="muted small">· ${s.why}</span>` }));
        }
        card.append(ul);
      }
      const caps = (cl.caps || []).filter((c) => prio.some((tr) => tr.ids.has(c.gate_skill_id)));
      if (caps.length) {
        card.append(el('h4', { text: IA.lang === 'ru' ? 'Лимиты, к которым ты идёшь' : 'Caps you build toward' }));
        const div = el('div', { class: 'row' });
        for (const c of caps.slice(0, 6)) div.append(el('span', { class: 'chip plain', title: c.key }, statName(c.key) + ' ≤ ' + c.cap));
        card.append(div);
      }
      card.append(el('div', { class: 'row', style: 'margin-top:8px' },
        el('button', { class: 'btn', onclick: () => {
          const KEY = 'ia3:skills:v1';
          const st = IA.getJSON(KEY, null) || { cls: 1, level: 100, bonus: 0, ranks: {} };
          const map = { 1: 'warrior', 2: 'archer', 3: 'mage', 4: 'rogue', 5: 'druid' };
          st.clsKey = map[IA.profile().cls] || 'warrior';
          IA.setJSON(KEY, st);
          location.hash = 'skills'; IA.activate('skills');
        } }, t('adv.open_planner'))));
      return card;
    }

    /* ==================== Экипировка ==================== */
    function cardGear(cls, ml, g) {
      const card = el('div', { class: 'card' }, el('h3', {}, t('adv.gear')));
      if (!IA.gearAdvice) { card.append(el('p', { class: 'muted' }, '…')); return card; }
      const adv = IA.gearAdvice(cls, ml, g);
      const tbl = el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {},
          el('th', { text: t('ge.for_slot') }), el('th', { text: IA.lang === 'ru' ? 'Что надеть' : 'Wear' }),
          el('th', { text: t('ge.at_ml') + ' ' + ml }))),
        el('tbody', {}, adv.slots.map((s) => el('tr', {},
          el('td', {}, el('b', { text: s.slot })),
          el('td', {}, s.item ? el('span', { html: `<b>${s.item}</b>${s.note ? ` <span class="muted small">${s.note}</span>` : ''}` }) : '—'),
          el('td', { class: 'num' }, s.tier ? 'T' + s.tier : '—')))));
      card.append(tbl);
      card.append(el('h4', { text: t('ge.affix_advice') }));
      const chips = el('div', { class: 'row' });
      for (const a of adv.affixes) chips.append(el('span', { class: 'chip', title: a.stat }, a.name + (a.en ? ' · ' + a.en : '')));
      card.append(chips);
      card.append(el('div', { class: 'row', style: 'margin-top:8px' },
        el('button', { class: 'btn', onclick: () => { location.hash = 'gear'; IA.activate('gear'); } }, t('adv.open_planner'))));
      return card;
    }

    /* ==================== Стойка ==================== */
    function cardStance(g) {
      const st = sys.combat_stances || {};
      const key = stanceFor(g);
      const s = st[key] || {};
      const card = el('div', { class: 'card' }, el('h3', {}, t('adv.stance')));
      card.append(el('p', {}, el('span', { class: 'chip gold' }, IA.titleCase(key)),
        ' ', el('span', { class: 'muted', html: stanceDesc(key) })));
      if (key === 'harmony' && st.harmony) {
        card.append(el('p', { class: 'small muted' }, `Harmony: ${IA.lang === 'ru' ? 'база, +1 за уровень монстра' : 'default, +1 per monster level'}, ${IA.lang === 'ru' ? 'потолок' : 'cap'} ${st.harmony.harmony_max ?? 50}.`));
      }
      if (key === 'bulwark' && st.bulwark) {
        card.append(el('p', { class: 'small muted' }, `Bulwark: ${IA.lang === 'ru' ? 'блокирует уклонение, +2% урона по площади' : 'disables dodge, +2% area damage'}, reflect ${st.bulwark.base_reflecting_pct ?? 15}%.`));
      }
      return card;
    }
    function stanceDesc(key) {
      const map = {
        aggressive: ['+25% к атаке — максимум прямого урона.', '+25% attack — max direct damage.'],
        beastmaster: ['+25% к урону питомца.', '+25% pet damage.'],
        bulwark: ['+25% к ответному удару; уклонение отключено.', '+25% retaliation; dodge disabled.'],
        harmony: ['Базовая стойка, растёт с уровнем монстра.', 'Default stance, grows with monster level.'],
      };
      return (map[key] || ['', ''])[IA.lang === 'ru' ? 0 : 1];
    }

    /* ==================== ML-гейты ==================== */
    function cardGates(ml) {
      const card = el('div', { class: 'card' }, el('h3', {}, t('adv.cheatsheet')));
      const list = el('div', {});
      for (const g of mlGates(sys)) {
        const done = ml >= g.ml;
        list.append(el('div', { class: 'gate' },
          el('span', { class: 'ml' }, el('span', { class: 'chip ' + (done ? 'good' : 'plain') }, 'ML ' + g.ml)),
          el('span', { class: done ? 'check' : '' }, (done ? '✓ ' : '') + gateLabel(g.key))));
      }
      card.append(list);
      return card;
    }
  }

  IA.registerView('advice', render);
})();
