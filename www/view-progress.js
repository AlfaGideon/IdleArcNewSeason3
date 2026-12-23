/* Прогресс: ML-гейты, чек-лист глав гида, биомы для фарма материалов. */
(function () {
  'use strict';
  const { el, clear, t, getJSON, setJSON } = IA;

  const PKEY = 'ia3:progress:v1';
  const tx = (r, e) => (IA.lang === 'ru' ? r : e);

  async function render(root) {
    const sy = IA.data.systems;
    const done = getJSON(PKEY, {});
    const p = IA.profile();

    /* ---------- ML-гейты ---------- */
    const gates = [];
    const locks = sy.guide_locks || {};
    for (const [k, v] of Object.entries(locks)) gates.push({ ml: v.monster_level, key: k, after: v.after || null });
    gates.push(
      { ml: 30, key: 'trinket_1' }, { ml: 100, key: 'trinket_2' }, { ml: 185, key: 'trinket_3' },
      { ml: 20, key: 'gem_socket_1' }, { ml: 65, key: 'gem_socket_2' }, { ml: 115, key: 'gem_socket_3' }, { ml: 160, key: 'gem_socket_4' },
      { ml: 100, key: 'pet_evolve' },
    );
    const NAME = {
      gear: ['Экипировка', 'Gear'], dungeon: ['Подземелье', 'Dungeon'], pets: ['Питомцы', 'Pets'],
      forge: ['Кузница', 'Forge'], star_map: ['Карта звёзд', 'Star Map'], class_skills: ['Классовые навыки', 'Class skills'],
      time_boosts: ['Тайм-бусты', 'Time boosts'], boss: ['Босс', 'Boss'], runes: ['Руны', 'Runes'],
      gems: ['Гемы', 'Gems'], mastery: ['Мастерство', 'Mastery'],
      trinket_1: ['Тринкет · слот 1', 'Trinket slot 1'], trinket_2: ['Тринкет · слот 2', 'Trinket slot 2'],
      trinket_3: ['Тринкет · слот 3', 'Trinket slot 3'],
      gem_socket_1: ['Сокет гема 1', 'Gem socket 1'], gem_socket_2: ['Сокет гема 2', 'Gem socket 2'],
      gem_socket_3: ['Сокет гема 3', 'Gem socket 3'], gem_socket_4: ['Сокет гема 4', 'Gem socket 4'],
      pet_evolve: ['Эволюция питомца', 'Pet evolve'],
    };
    const label = (k) => { const n = NAME[k]; return n ? (IA.lang === 'ru' ? n[0] : n[1]) : IA.titleCase(k); };
    gates.sort((a, b) => a.ml - b.ml);
    const ml = p.ml || 1;
    const gatesCard = el('div', { class: 'card' }, el('h3', {}, t('pr.gates')));
    for (const g of gates) {
      const ok = ml >= g.ml;
      gatesCard.append(el('div', { class: 'gate' },
        el('span', { class: 'ml' }, el('span', { class: 'chip ' + (ok ? 'good' : 'plain') }, 'ML ' + g.ml)),
        el('span', { class: ok ? 'check' : '' }, (ok ? '✓ ' : '') + label(g.key)),
        g.after ? el('span', { class: 'muted small', text: (IA.lang === 'ru' ? 'после ' : 'after ') + IA.titleCase(g.after) }) : null));
    }

    /* ---------- чек-лист глав ---------- */
    const listCard = el('div', { class: 'card' }, el('h3', {}, t('pr.checklist')));
    for (const ch of sy.guide_chapters || []) {
      const head = el('h4', {}, `${IA.titleCase(ch.key)} · ${IA.lang === 'ru' ? 'до ML' : 'until ML'} ${ch.until_monster_level}`);
      listCard.append(head);
      for (const g of ch.goals || []) {
        const id = ch.key + ':' + g.key;
        const isDone = !!done[id];
        const row = el('label', { class: 'gate', style: 'cursor:pointer' },
          el('input', { type: 'checkbox', checked: isDone, onchange: (e) => { done[id] = e.target.checked; setJSON(PKEY, done); render2(); } }),
          el('span', { class: isDone ? 'check' : '' }, IA.titleCase(g.key) + (g.value != null ? ` ×${g.value}` : '')),
          el('span', { class: 'spacer' }),
          g.reward && (g.reward.gold || g.reward.rubies || g.reward.pet_eggs)
            ? el('span', { class: 'muted small', text: [g.reward.gold ? g.reward.gold + 'г' : '', g.reward.rubies ? g.reward.rubies + ' ' + tx('руб.', 'rub.') : '', g.reward.pet_eggs ? g.reward.pet_eggs + ' ' + tx('яиц', 'eggs') : ''].filter(Boolean).join(' ') })
            : null,
          g.feature ? el('span', { class: 'chip plain', text: IA.titleCase(g.feature) }) : null);
        listCard.append(row);
      }
      if (ch.reward && (ch.reward.rubies || ch.reward.pet_eggs)) {
        listCard.append(el('p', { class: 'small muted', text: (IA.lang === 'ru' ? 'Награда за главу: ' : 'Chapter reward: ') + [ch.reward.rubies ? ch.reward.rubies + ' ' + tx('руб.', 'rub.') : '', ch.reward.pet_eggs ? ch.reward.pet_eggs + ' ' + tx('яиц', 'eggs') : ''].filter(Boolean).join(' ') }));
      }
    }

    /* ---------- биомы и материалы ---------- */
    const bioCard = el('div', { class: 'card' }, el('h3', {}, IA.lang === 'ru' ? 'Где фармить материалы' : 'Where to farm materials'));
    const byTier = {};
    for (const m of IA.data.forge.materials || []) (byTier[m.tier || 1] ||= []).push(m);
    const biomeCard = (bi) => `${bi.name} (ML ${bi.unlock_level})`;
    const tbl = el('table', { class: 'tbl' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Тир' }), el('th', { text: 'Материалы' }), el('th', { text: IA.lang === 'ru' ? 'Биомы' : 'Biomes' }))),
      el('tbody', {}, Object.entries(byTier).sort((a, b) => a[0] - b[0]).map(([tier, list]) => {
        const bios = (sy.biomes || []).filter((b) => String(b.tier) === String(tier)).map(biomeCard).join(', ');
        const names = list.slice(0, 10).map((m) => m.name).join(', ') + (list.length > 10 ? ` …(+${list.length - 10})` : '');
        return el('tr', {}, el('td', {}, el('b', { text: 'T' + tier })), el('td', { class: 'small', text: names }), el('td', { class: 'small muted', text: bios }));
      })));
    bioCard.append(el('p', { class: 'small muted' }, IA.lang === 'ru' ? 'Фрагменты/эссенции по тирам; монстр-материалы падают с монстров биома.' : 'Fragments/essences by tier; monster materials drop from biome monsters.'), tbl);

    /* подземелья и мастерство */
    const misc = el('div', { class: 'grid c2' });
    const dk = sy.dungeon_kinds || {};
    if (dk.kinds) {
      const dCard = el('div', { class: 'card' }, el('h3', {}, 'Подземелья / Dungeons'));
      dCard.append(el('div', { class: 'row' }, dk.kinds.map((k) => el('span', { class: 'chip ' + ((ml >= k.unlock_ml) ? 'good' : 'plain'), text: IA.titleCase(k.key) + ' · ML' + k.unlock_ml }))));
      misc.append(dCard);
    }
    const mast = sy.mastery || {};
    if (mast.elements) {
      const mCard = el('div', { class: 'card' }, el('h3', {}, 'Мастерство / Mastery'));
      mCard.append(el('p', { class: 'small' }, `${mast.elements.join(', ')} · max ${mast.max_level} · ${IA.lang === 'ru' ? 'зоны' : 'zones'} ${Math.round((mast.zone_daily || 3600) / 3600)}h · ×${(mast.xp_multiplier ?? 2)} xp`));
      misc.append(mCard);
    }
    const sp = sy.season_pass;
    if (sp) {
      const sCard = el('div', { class: 'card' }, el('h3', {}, 'Arc Pass S3'));
      const ru = IA.lang === 'ru';
      const rows = [
        [ru ? 'Уровней' : 'Levels', sp.levels],
        [ru ? 'Очков за уровень' : 'Points per level', sp.pacing ? `${sp.pacing.early_points_per_level} (1–${sp.pacing.early_levels}), ${sp.pacing.later_points_per_level}` : sp.points_per_level],
        [ru ? 'Всего очков' : 'Total points', sp.pacing && sp.pacing.total_points],
        [ru ? 'Очки за уровень монстра' : 'Points per monster level', sp.points && sp.points.monster_level],
        [ru ? 'Недельное задание' : 'Weekly mission', sp.points && sp.points.weekly],
        [ru ? 'Премиум (Arcstone)' : 'Premium (Arcstone)', sp.premium_price],
      ].filter((r) => r[1] != null);
      sCard.append(el('div', { class: 'kv' }, rows.flatMap(([k, v]) => [el('span', { class: 'k', text: k }), el('span', { text: String(v) })])));
      misc.append(sCard);
    }

    root.append(gatesCard, listCard, bioCard, misc);

    function render2() { clear(root); render(root); }
  }

  IA.registerView('progress', render);
})();
