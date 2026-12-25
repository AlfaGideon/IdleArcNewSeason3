/* Кузница: калькулятор стоимости прокачки, тиров, пробуждения и вечных пламён. */
(function () {
  'use strict';
  const { el, clear, t, fmtNum } = IA;

  async function render(root) {
    const fg = IA.data.forge, sy = IA.data.systems;
    const it = fg.itemization || {};
    const forge = fg.forge || {};
    const mats = new Map((fg.materials || []).map((m) => [m.slug, m]));
    const matName = (slug) => (mats.get(slug) ? mats.get(slug).name : IA.titleCase(slug));

    let tier = 3, level = 1, awaken = 0;

    /* ---------------- корзина прокачки (B5) ---------------- */
    const FP = IA.forgePlan;
    const ru2 = (a, b) => IA.lang === 'ru' ? a : b;
    let basket = IA.getJSON('ia3:forge-basket:v1', []);
    if (!Array.isArray(basket)) basket = [];
    let dash = null;
    const basketHost = el('div', {});
    const saveBasket = () => IA.setJSON('ia3:forge-basket:v1', basket);
    async function loadDash() {
      if (!IA.live || !IA.live.hasToken()) return;
      dash = await IA.live.get('/api/dashboard', 0).catch(() => null);
    }
    function haveNow() {
      const hero = IA.getJSON('ia3:hero', {});
      return {
        gold: dash ? (dash.goldAmount ?? hero.gold ?? null) : (hero.gold ?? null),
        mats: dash ? (dash.craftingMaterials || null) : null,
      };
    }
    function drawBasket() {
      clear(basketHost);
      basket = basket.map((e) => FP.clampEntry(fg, e));
      const card = el('div', { class: 'card' });
      const head = el('div', { class: 'row' }, el('h3', { style: 'flex:1' }, ru2('Корзина прокачки', 'Upgrade basket')));
      if (IA.live && IA.live.hasToken()) head.append(el('button', { class: 'btn small', onclick: async () => { await loadDash(); drawBasket(); } }, '⟳ ' + ru2('Баланс', 'Balance')));
      card.append(head, el('p', { class: 'small muted' }, ru2('План на несколько предметов сразу: общее золото/материалы и баланс «есть/надо» по живому хранилищу. По умолчанию цель — докачать предмет до капа его тира.', 'Plan for several items at once: total gold/materials and a have/need balance against live storage. Default target: level the item to its tier cap.')));
      const equipped = (dash && dash.characterEquippedItems) || [];
      if (equipped.length) {
        const chips = el('div', { class: 'row' }, el('span', { class: 'muted small' }, ru2('Надето:', 'Equipped:')));
        for (const it of equipped) {
          const lvl = it.tier_level ?? it.level ?? 1;
          chips.append(el('button', { class: 'btn small', title: ru2('Добавить в корзину', 'Add to basket'), onclick: () => {
            basket.push(FP.clampEntry(fg, { name: it.name || it.slot || '', tier: it.tier || 1, lvl, awaken: it.awaken_level || 0, toTier: it.tier || 1, toLvl: FP.maxLevel(fg, it.tier || 1), toAwaken: it.awaken_level || 0 }));
            saveBasket(); drawBasket();
          } }, `+ ${it.name || it.slot || ''} · T${it.tier} +${lvl}`));
        }
        card.append(chips);
      }
      const totals = FP.basketTotals(fg, basket);
      if (!basket.length) card.append(el('p', { class: 'small muted' }, ru2('Корзина пуста — добавьте надетые вещи или произвольный предмет ниже.', 'Basket is empty — add equipped items or a custom one below.')));
      basket.forEach((e, i) => {
        const plan = totals.plans[i];
        card.append(el('div', { class: 'row' },
          el('span', { style: 'flex:1;min-width:150px' },
            el('b', { text: e.name || ru2('Предмет', 'Item') }),
            el('span', { class: 'muted small' }, ` · T${e.tier} +${e.lvl}${e.awaken ? ' · Aw ' + e.awaken : ''} → `)),
          el('label', { class: 'field' }, 'T→', el('select', { onchange: (ev) => { basket[i] = FP.clampEntry(fg, { ...e, toTier: +ev.target.value }); saveBasket(); drawBasket(); } },
            [1, 2, 3, 4, 5, 6].filter((t) => t >= e.tier).map((t) => el('option', { value: t, selected: t === e.toTier }, 'T' + t)))),
          el('label', { class: 'field' }, ru2('ур. до', 'lv to'), el('input', { type: 'number', min: 1, value: e.toLvl, style: 'width:64px', onchange: (ev) => { basket[i] = FP.clampEntry(fg, { ...e, toLvl: +ev.target.value || e.toLvl }); saveBasket(); drawBasket(); } })),
          el('label', { class: 'field' }, 'Aw→', el('input', { type: 'number', min: 0, max: 30, value: e.toAwaken, style: 'width:60px', onchange: (ev) => { basket[i] = FP.clampEntry(fg, { ...e, toAwaken: ev.target.value === '' ? e.toAwaken : +ev.target.value }); saveBasket(); drawBasket(); } })),
          el('span', { class: 'small num' }, plan.gold ? fmtNum(plan.gold) + ' г' : '—'),
          el('button', { class: 'btn small', onclick: () => { basket.splice(i, 1); saveBasket(); drawBasket(); } }, '✕')));
      });
      if (basket.length) {
        const bal = FP.balance(totals, haveNow());
        const goldLine = el('p', { class: 'small' }, el('b', {}, ru2('Итого золото: ', 'Total gold: ')), fmtNum(bal.goldNeed) + ' г');
        goldLine.append(' ');
        if (bal.goldHave == null) goldLine.append(el('span', { class: 'muted' }, ru2('(подключите аккаунт — увидите баланс)', '(link the account to see the balance)')));
        else if (bal.goldMissing > 0) goldLine.append(el('span', { class: 'chip bad' }, ru2(`не хватает ${fmtNum(bal.goldMissing)}`, `missing ${fmtNum(bal.goldMissing)}`)));
        else goldLine.append(el('span', { class: 'chip good' }, ru2('хватает', 'enough')));
        card.append(goldLine);
        if (bal.rows.length) {
          const missCell = (r) => {
            if (r.missing == null) return '—';
            return r.missing > 0
              ? el('span', { class: 'chip bad' }, '−' + fmtNum(r.missing))
              : el('span', { class: 'chip good' }, '✓');
          };
          const rows = bal.rows.map((r) => el('tr', {},
            el('td', { class: 'small' }, matName(r.slug)),
            el('td', { class: 'num' }, fmtNum(r.need)),
            el('td', { class: 'num' }, r.have == null ? '—' : fmtNum(r.have)),
            el('td', { class: 'num' }, missCell(r))));
          card.append(el('table', { class: 'tbl' },
            el('thead', {}, el('tr', {},
              el('th', {}, ru2('Материал', 'Material')),
              el('th', { class: 'num' }, ru2('Надо', 'Need')),
              el('th', { class: 'num' }, ru2('Есть', 'Have')),
              el('th', { class: 'num' }, ru2('Не хватает', 'Missing')))),
            el('tbody', {}, rows)));
        }
        card.append(el('p', { class: 'small muted' }, ru2('После повышения тира уровень внутри тира начинается с 1. Золото уровней 7+: база ур. 6 ×1.45 за уровень; awaken после 5-го шага ×1.22 за шаг. Цены — из конфига игры (дата снапшота — в «Данных»).', 'After a tier-up the in-tier level restarts at 1. Level gold 7+: level-6 base ×1.45 per level; awaken ×1.22 per step after step 5. Prices from the game config (snapshot date in Data).')));
      }
      const actions = el('div', { class: 'row' },
        el('button', { class: 'btn small', onclick: () => { basket.push(FP.clampEntry(fg, { name: ru2('Предмет', 'Item'), tier: 3, lvl: 1, awaken: 0, toTier: 3, toLvl: FP.maxLevel(fg, 3), toAwaken: 0 })); saveBasket(); drawBasket(); } }, '+ ' + ru2('Произвольный предмет', 'Custom item')));
      if (basket.length) actions.append(el('button', { class: 'btn small', onclick: () => { basket = []; saveBasket(); drawBasket(); } }, ru2('Очистить корзину', 'Clear basket')));
      card.append(actions);
      basketHost.append(card);
    }

    const selTier = el('select', { onchange: (e) => { tier = +e.target.value; draw(); } },
      [1, 2, 3, 4, 5, 6].map((n) => el('option', { value: n, selected: n === tier }, 'T' + n + ' · ' + (forge.rarity_table?.[String(n)]?.name || ''))));
    const inpLevel = el('input', { type: 'number', min: 1, max: 30, value: level, style: 'width:80px', onchange: (e) => { level = Math.max(1, +e.target.value || 1); draw(); } });
    const inpAwaken = el('input', { type: 'number', min: 0, max: 55, value: awaken, style: 'width:80px', onchange: (e) => { awaken = Math.max(0, +e.target.value || 0); draw(); } });
    const body = el('div', {});
    root.append(basketHost, el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('label', { class: 'field' }, t('common.tier'), selTier),
        el('label', { class: 'field' }, IA.lang === 'ru' ? 'Уровень предмета' : 'Item level', inpLevel),
        el('label', { class: 'field' }, 'Awaken', inpAwaken))),
      body);
    draw();
    drawBasket();
    loadDash().then(drawBasket).catch(() => {});

    function matsTable(obj, title, note) {
      const card = el('div', { class: 'card' }, el('h3', {}, title));
      if (note) card.append(el('p', { class: 'small muted', text: note }));
      const tbl = el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: IA.lang === 'ru' ? 'Шаг' : 'Step' }), el('th', { text: t('common.gold') }), el('th', { text: t('common.materials') }))),
        el('tbody', {}, Object.entries(obj).map(([k, v]) => {
          const gold = typeof v === 'number' ? v : (v.gold ?? null);
          const matsPart = v.material ? `${v.quantity || 1}× ${matName(v.material)}` :
            (typeof v === 'object' && v && !('gold' in v) ? Object.entries(v).map(([s, q]) => `${q}× ${matName(s)}`).join(', ') : '—');
          return el('tr', {}, el('td', {}, el('b', { text: String(k) })), el('td', { class: 'num' }, gold != null ? fmtNum(gold) : '—'), el('td', { class: 'small', text: matsPart }));
        })));
      card.append(tbl);
      return card;
    }

    function draw() {
      clear(body);
      const maxLvl = (it.tiers && it.tiers[String(tier)]?.max_level) || 30;

      /* ---------- следующий шаг ---------- */
      const next = el('div', { class: 'card' }, el('h3', {}, IA.lang === 'ru' ? 'Следующий шаг' : 'Next step'));
      const rows = [];
      if (level < maxLvl) {
        const gold = it.level_upgrade_costs?.[String(level)] ?? it.level_upgrade_costs?.[String(Math.min(6, level))];
        const growth = it.level_cost_growth_rate;
        const matsLvl = it.monster_material_requirements?.tier_overrides?.[String(tier)]?.[String(level)];
        const matsBase = (fg.materials || []).filter((m) => m.type === 'fragment' && m.tier === tier)[0];
        rows.push([`${IA.lang === 'ru' ? 'Уровень' : 'Level'} ${level} → ${level + 1}`,
          gold != null ? fmtNum(gold) + ' г' + (level > 6 && growth ? ` (рост ×${(1 + growth).toFixed(2)}/ур. по конфигу)` : '') : '—',
          matsLvl ? Object.entries(matsLvl).map(([s, q]) => `${q}× ${matName(s)}`).join(', ')
            : (matsBase ? `${it.fragment_cost_multipliers?.[String(tier)] ?? 1}× ${matsBase.name} (база)` : '—')]);
      } else rows.push([IA.lang === 'ru' ? 'Уровень предельный' : 'Max level', '—', '']);
      const tUp = it.tier_upgrade_costs?.[String(tier)];
      const tMat = it.tier_upgrade_materials?.[String(tier)];
      if (tier < 6) rows.push([`${IA.lang === 'ru' ? 'Тир' : 'Tier'} T${tier} → T${tier + 1}`, tUp ? fmtNum(tUp) + ' г' : '—',
        tMat ? `${tMat.quantity}× ${matName(tMat.slug)}` : '—']);
      else rows.push([IA.lang === 'ru' ? 'Тир предельный' : 'Max tier', '—', '']);
      if (awaken > 0 || tier === 6) {
        const aw = Math.min(30, Math.max(1, awaken || 1));
        const awMats = it.monster_material_requirements?.awaken_overrides?.[String(aw)];
        const goldAw = fg.gold?.fixed_prices?.awaken;
        rows.push([`Awaken ${aw} → ${aw + 1}`, goldAw ? fmtNum(goldAw) + ' г (fixed)' : '—',
          awMats ? Object.entries(awMats).map(([s, q]) => `${q}× ${matName(s)}`).join(', ') : '—']);
        if (aw >= 30) {
          const tr = it.awaken_transition || {};
          rows.push([IA.lang === 'ru' ? 'Переход в Eternal (30→31)' : 'Eternal transition (30→31)',
            tr.gold_cost_base ? fmtNum(tr.gold_cost_base) + ' г ×' + (tr.gold_growth || 2) : '—',
            Object.entries(tr.material_costs_per_level?.['1'] || {}).map(([s, q]) => `${q}× ${matName(s)}`).join(', ')]);
        }
      }
      next.append(el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Шаг' }), el('th', { class: 'num', text: t('common.gold') }), el('th', { text: t('common.materials') }))),
        el('tbody', {}, rows.map(([a, b, c]) => el('tr', {}, el('td', {}, el('b', { text: a })), el('td', { class: 'num', text: b }), el('td', { class: 'small', text: c }))))));

      /* шанс провала */
      const uf = it.upgrade_failure || {};
      const base = uf.tier_base?.[String(tier)] ?? 0;
      const thr = uf.tier_threshold?.[String(tier)] ?? 999;
      const above = Math.max(0, level - thr);
      const est = Math.min(uf.max_failure_chance ?? 0.85, base + above * (uf.per_level_increase ?? 0.025));
      next.append(el('p', { class: 'small' },
        el('span', { class: 'chip bad' }, `${t('fo.failure')}: ~${Math.round(est * 100)}%`),
        ' ', el('span', { class: 'muted small' }, `base ${+(base * 100).toFixed(1)}% · порог ур. ${thr} · +${+((uf.per_level_increase ?? 0.025) * 100).toFixed(1)}%/ур. · макс ${Math.round((uf.max_failure_chance ?? 0.85) * 100)}% · питьи ×${uf.pity_acceleration_multiplier ?? 1.5} при 50% · возврат ${Math.round((uf.fail_refund_pct ?? 0.3) * 100)}%`)));
      const tuf = it.tier_upgrade_failure?.[String(tier)];
      if (tuf != null) next.append(el('p', { class: 'small muted' }, `Tier upgrade failure T${tier}: ${Math.round(tuf * 100)}%`));
      body.append(next);

      /* ---------- таблицы ---------- */
      body.append(el('div', { class: 'grid c2' },
        matsTable(it.level_upgrade_costs || {}, t('fo.level_up') + ' (голд по уровню)', 'level_upgrade_costs из /api/config/game · level_cost_growth_rate ' + (it.level_cost_growth_rate ?? '—')),
        matsTable(it.tier_upgrade_costs || {}, t('fo.tier_up') + ' (голд по тиру)', 'tier_upgrade_costs'),
      ));

      /* awaken materials 1..30 */
      const awObj = it.monster_material_requirements?.awaken_overrides || {};
      const awCard = el('div', { class: 'card' }, el('h3', {}, t('fo.awaken') + ' 1–30 · ' + (IA.lang === 'ru' ? 'материалы' : 'materials')));
      awCard.append(el('p', { class: 'small muted' }, 'awaken_overrides (5 материалов на уровень) · ' + (fg.gold?.fixed_prices?.awaken ? 'gold fixed ' + fmtNum(fg.gold.fixed_prices.awaken) : '')));
      const awTbl = el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Awaken' }), el('th', { text: t('common.materials') }))),
        el('tbody', {}, Object.entries(awObj).map(([lv, m]) => el('tr', { style: +lv === awaken ? 'background:rgba(89,199,255,.08)' : '' },
          el('td', {}, el('b', { text: lv })), el('td', { class: 'small', text: Object.entries(m).map(([s, q]) => `${q}× ${matName(s)}`).join(', ') })))));
      awCard.append(awTbl);
      body.append(awCard);

      /* eternal + named tiers */
      const nt = forge.named_tiers || {};
      const eternal = el('div', { class: 'card' }, el('h3', {}, t('fo.eternal')));
      eternal.append(el('p', { class: 'small' }, (nt.tiers || []).map((x) => `${IA.titleCase(x.key)} (от awaken ${x.awaken_from})`).join(' → ') + ' → ' + (nt.eternal ? 'Eternal (от ' + nt.eternal.awaken_from + '): ' + nt.eternal.flames.map(IA.titleCase).join('/') : '')));
      const tr = it.awaken_transition || {};
      if (tr.material_costs_per_level) {
        eternal.append(el('h4', { text: 'Материалы перехода по уровням' }));
        const tbl = el('table', { class: 'tbl' },
          el('tbody', {}, Object.entries(tr.material_costs_per_level).map(([lv, m]) => el('tr', {},
            el('td', {}, el('b', { text: 'етernal lvl ' + lv })),
            el('td', { class: 'small', text: Object.entries(m).map(([s, q]) => `${q}× ${matName(s)}`).join(', ') })))));
        eternal.append(tbl);
      }
      body.append(eternal);

      /* fill / transmute / salvage */
      const misc = el('div', { class: 'grid c2' });
      misc.append(matsTable(it.transmute_costs || forge.transmute_costs || {}, t('fo.transmute')));
      const salv = el('div', { class: 'card' }, el('h3', {}, t('fo.salvage')));
      const sv = it.salvage || {};
      salv.append(el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {},
          el('th', { text: IA.lang === 'ru' ? 'Тир' : 'Tier' }),
          el('th', { class: 'num', text: IA.lang === 'ru' ? 'Фрагментов' : 'Fragments' }),
          el('th', { class: 'num', text: IA.lang === 'ru' ? 'Возврат ур.' : 'Level refund' }),
          el('th', { class: 'num', text: IA.lang === 'ru' ? 'Золото/ур.' : 'Gold/level' }),
          el('th', { class: 'num', text: IA.lang === 'ru' ? 'Рубины' : 'Rubies' }),
          el('th', { class: 'num', text: IA.lang === 'ru' ? 'Фикс. золото' : 'Fixed gold' }))),
        el('tbody', {}, [1, 2, 3, 4, 5, 6].map((tt) => {
          const k = String(tt);
          return el('tr', {},
            el('td', {}, 'T' + tt),
            el('td', { class: 'num' }, sv.base_fragments?.[k] ?? '—'),
            el('td', { class: 'num' }, sv.level_return_rate?.[k] != null ? Math.round(sv.level_return_rate[k] * 100) + '%' : '—'),
            el('td', { class: 'num' }, fmtNum(sv.gold_per_tier_level?.[k] ?? 0)),
            el('td', { class: 'num' }, sv.ruby_per_tier?.[k] ?? '—'),
            el('td', { class: 'num' }, fmtNum(sv.fixed_gold?.[k] ?? 0)));
        }))));
      if (sv.gild_multipliers && Object.keys(sv.gild_multipliers).length) {
        salv.append(el('p', { class: 'small muted' }, (IA.lang === 'ru' ? 'Множители позолоты по тирам: ' : 'Gild multipliers by tier: ') +
          Object.entries(sv.gild_multipliers).map(([k, v]) => `T${k} ×${v}`).join(' · ')));
      }
      misc.append(salv);
      body.append(misc);

      /* превращение материалов — таблицей вместо сырого JSON */
      const trRows = [];
      for (const group of ['fragments', 'essences']) {
        for (const [from, v] of Object.entries(it.transmutation?.[group] || {})) trRows.push([from, v]);
      }
      if (trRows.length) {
        body.append(el('div', { class: 'card' },
          el('h3', {}, IA.lang === 'ru' ? 'Превращение материалов' : 'Material transmutation'),
          el('table', { class: 'tbl' },
            el('thead', {}, el('tr', {},
              el('th', { text: IA.lang === 'ru' ? 'Обмен' : 'Exchange' }),
              el('th', { class: 'num', text: IA.lang === 'ru' ? 'Нужно' : 'Cost' }),
              el('th', { class: 'num', text: t('common.gold') }))),
            el('tbody', {}, trRows.map(([from, v]) => el('tr', {},
              el('td', { class: 'small' }, `${matName(from)} → ${matName(v.to)}`),
              el('td', { class: 'num' }, fmtNum(v.ratio)),
              el('td', { class: 'num' }, fmtNum(v.gold))))))));
      }

      /* rarity + fill costs */
      const rare = el('div', { class: 'card' }, el('h3', {}, 'Редкость и заполнение / Rarity & fill'));
      const rt = forge.rarity_table || {};
      rare.append(el('table', { class: 'tbl' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Тир' }), el('th', { text: 'Аффиксы' }), el('th', { text: 'Роллов' }), el('th', { text: 'Bonus tier' }), el('th', { text: t('fo.fill') }))),
        el('tbody', {}, Object.entries(rt).map(([k, v]) => {
          const fc = (it.forge || forge.fill_costs || {})[k];
          return el('tr', {}, el('td', {}, el('b', { text: `${k}. ${v.name}` })),
            el('td', { class: 'num', text: v.affixes }), el('td', { class: 'num', text: v.roll_draws }),
            el('td', { class: 'num', text: v.bonus_tier ?? '—' }),
            el('td', { class: 'small', text: fc ? `${fc.quantity}× ${matName(fc.material)} + ${fmtNum(fc.gold)}г` : '—' }));
        }))));
      body.append(rare);

      /* фиксированные цены */
      const fp = fg.gold?.fixed_prices;
      if (fp) {
        const fpCard = el('div', { class: 'card' }, el('h3', {}, IA.lang === 'ru' ? 'Фиксированные цены' : 'Fixed prices'),
          el('table', { class: 'tbl' },
            el('thead', {}, el('tr', {},
              el('th', { text: IA.lang === 'ru' ? 'Тир' : 'Tier' }),
              el('th', { class: 'num', text: IA.lang === 'ru' ? 'Создание' : 'Create' }),
              el('th', { class: 'num', text: IA.lang === 'ru' ? 'Ап тира' : 'Tier up' }))),
            el('tbody', {}, [1, 2, 3, 4, 5, 6].map((tt) => el('tr', {},
              el('td', {}, 'T' + tt),
              el('td', { class: 'num' }, fmtNum((fp.tier || {})[String(tt)] ?? 0)),
              el('td', { class: 'num' }, tt < 6 ? fmtNum((fp.tier_up || {})[String(tt)] ?? 0) : '—'))))));
        fpCard.append(el('p', { class: 'small muted' },
          `Awaken: ${fmtNum(fp.awaken || 0)} ${IA.lang === 'ru' ? 'г · рост' : 'g · growth'} ×${fp.awaken_growth?.rate ?? '—'} ${IA.lang === 'ru' ? 'после шага' : 'after step'} ${fp.awaken_growth?.from ?? '—'}`));
        body.append(fpCard);
      }
    }
  }

  IA.registerView('forge', render);
})();
