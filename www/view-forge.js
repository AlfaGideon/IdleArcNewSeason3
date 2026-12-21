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

    const selTier = el('select', { onchange: (e) => { tier = +e.target.value; draw(); } },
      [1, 2, 3, 4, 5, 6].map((n) => el('option', { value: n, selected: n === tier }, 'T' + n + ' · ' + (forge.rarity_table?.[String(n)]?.name || ''))));
    const inpLevel = el('input', { type: 'number', min: 1, max: 30, value: level, style: 'width:80px', onchange: (e) => { level = Math.max(1, +e.target.value || 1); draw(); } });
    const inpAwaken = el('input', { type: 'number', min: 0, max: 55, value: awaken, style: 'width:80px', onchange: (e) => { awaken = Math.max(0, +e.target.value || 0); draw(); } });
    const body = el('div', {});
    root.append(el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('label', { class: 'field' }, t('common.tier'), selTier),
        el('label', { class: 'field' }, IA.lang === 'ru' ? 'Уровень предмета' : 'Item level', inpLevel),
        el('label', { class: 'field' }, 'Awaken', inpAwaken))),
      body);
    draw();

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
      misc.append(matsTable(it.transmute_costs || forge.transmute_costs || {}, t('fo.transmute'), 'Соотношения: ' + JSON.stringify(it.transmutation || {}).slice(0, 200)));
      const salv = el('div', { class: 'card' }, el('h3', {}, t('fo.salvage')));
      const sv = it.salvage || {};
      salv.append(el('p', { class: 'small muted' }, 'base_fragments T1–T6: ' + JSON.stringify(sv.base_fragments || {}) + ' · ruby_per_tier: ' + JSON.stringify(sv.ruby_per_tier || {}) + ' · gild: ' + JSON.stringify(sv.gild_multipliers || {})));
      misc.append(salv);
      body.append(misc);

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
      if (fp) body.append(el('div', { class: 'card' }, el('h3', {}, 'Fixed prices / Фиксированные цены'),
        el('p', { class: 'small', text: 'tier: ' + JSON.stringify(fp.tier || {}) + ' · tier_up: ' + JSON.stringify(fp.tier_up || {}) + ' · awaken: ' + fmtNum(fp.awaken || 0) + ' · growth×' + (fp.awaken_growth ?? '—') })));
    }
  }

  IA.registerView('forge', render);
})();
