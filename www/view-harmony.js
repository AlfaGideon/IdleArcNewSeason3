/* Советник по стойке «Гармония». Только чтение и расчёт.
   Формула взята из клиента игры:
   бонус = harmony_max * (2*min(атака, питомец) / (атака + питомец)) ^ harmony_exponent */
(function () {
  'use strict';
  const { el } = IA;
  const L = IA.live;
  const tx = (r, e) => (IA.lang === 'ru' ? r : e);
  const num = (n) => IA.ui.num(n);
  const card = (...k) => IA.ui.card(...k);
  const line = (k, v, c) => IA.ui.line(k, v, c);

  const avg = (d) => (d ? (+d.min + +d.max) / 2 : 0);
  const bonusOf = (a, p, max, exp) => (a > 0 && p > 0 ? max * Math.pow(2 * Math.min(a, p) / (a + p), exp) : 0);
  const split = (a, p) => Math.round(a / (a + p) * 100) + '% / ' + (100 - Math.round(a / (a + p) * 100)) + '%';
  const total = (a, p, max, exp) => (a + p) * (1 + bonusOf(a, p, max, exp) / 100);

  // на какую сторону работает характеристика: атака, питомец или обе
  function sideOf(x) {
    const k = [x.type, x.bonus_type, x.readable_bonus_name, x.display_name].join(' ').toLowerCase();
    if (/pet|companion|dexterity|питом|ловк/.test(k)) return 'pet';
    if (/intelligence|интел/.test(k)) return 'both';
    if (/attack|physical|crit|double|strength|damage|урон|атак|крит|сил/.test(k) && !/taken|reduction|retaliation|получ|сниж/.test(k)) return 'attack';
    return null;
  }
  // характеристики предмета по названию; проценты и плоские значения не смешиваются
  function statsOf(it, side) {
    const out = new Map();
    for (const x of [...(it.affixes || []), it.implicit_bonus, it.secondary_implicit_bonus].filter(Boolean)) {
      const s = sideOf(x);
      if (x.dormant || !(s === side || s === 'both')) continue;
      const name = x.readable_bonus_name || x.display_name || x.type;
      out.set(name, (out.get(name) || 0) + (+x.value || 0));
    }
    return out;
  }
  async function bagItems() {
    const out = [];
    for (let page = 1, last = 1; page <= last && page <= 20; page++) {
      const r = await L.get('/api/items-page/' + page, 120000);
      last = r.last_page || 1;
      out.push(...(r.data || []));
    }
    return out.filter((i) => !i.equipped && i.can_equip !== false);
  }
  // предметы, которые дают больше отстающей стороне и ни по одной её характеристике не хуже
  function swaps(equipped, bag, side) {
    const out = [];
    for (const it of bag) {
      const worn = equipped.filter((e) => e.slot === it.slot);
      if (worn.length !== 1 && it.slot !== 'ring') continue;
      for (const cur of worn) {
        const a = statsOf(cur, side), b = statsOf(it, side);
        const diff = [...new Set([...a.keys(), ...b.keys()])].map((k) => [k, Math.round(((b.get(k) || 0) - (a.get(k) || 0)) * 100) / 100]).filter(([, d]) => d);
        if (diff.length && diff.every(([, d]) => d > 0)) out.push({ it, cur, diff });
      }
    }
    return out.slice(0, 8);
  }

  IA.harmonyCard = function (root) {
    const box = el('div', {});
    root.append(box);
    if (!L.hasToken()) {
      box.append(card(el('h3', { text: tx('Советник Гармонии', 'Harmony advisor') }),
        el('p', { class: 'muted', text: tx('Подключите аккаунт через ⚙, чтобы расчёт шёл по вашим цифрам.', 'Link your account via ⚙ to calculate from your numbers.') })));
      return;
    }
    const load = async (fresh) => {
      box.replaceChildren(card(el('p', { class: 'muted', text: '⏳ ' + tx('Считаю…', 'Calculating…') })));
      try {
        if (fresh) L.reset();
        const [d, cfg, pd] = await Promise.all([L.dashboard(fresh ? 0 : undefined), L.get('/api/config/game', 3600000), L.get('/api/pets')]);
        const stance = ((cfg.combat_stances || {}).stances || {}).harmony || {};
        const exp = +stance.harmony_exponent || 1;
        const max = +d.activeCombatStanceHarmonyMax || +stance.harmony_max || 50;
        const pets = pd.characterPets || d.characterPets || [];
        const pet = pets.find((p) => p.is_equipped);
        const a = avg(d.attackDamage), p = avg(pet && pet.damage);
        if (!a || !p) throw new Error(tx('Нет урона атаки или надетого питомца в данных игры.', 'No attack damage or equipped pet in game data.'));
        const now = bonusOf(a, p, max, exp);
        const weak = a < p ? 'attack' : 'pet';
        const weakName = weak === 'pet' ? tx('питомец', 'pet') : tx('атака', 'attack');
        const kids = [
          card(el('h3', { text: tx('Советник Гармонии', 'Harmony advisor') }),
            line(tx('Атака (средний удар)', 'Attack (average)'), num(a)),
            line(tx('Питомец (средний удар)', 'Pet (average)'), num(p)),
            line(tx('Распределение атака / питомец', 'Split attack / pet'), split(a, p)),
            line(tx('Бонус сейчас', 'Bonus now'), '+' + num(now) + '% ' + tx('из ', 'of ') + num(max) + '%', now >= max * 0.95 ? 'good-t' : null),
            el('p', { text: Math.abs(a - p) / (a + p) < 0.02 ? tx('Стороны равны. Растите обе одинаково.', 'Sides are balanced. Grow both equally.')
              : tx('Отстаёт ' + weakName + '. До равенства не хватает ', 'Behind: ' + weakName + '. Missing ') + num(Math.abs(a - p)) + tx(' урона. +1 урона сюда сейчас даёт ', ' damage. +1 here is worth ') + num(1 + 2 * max / 100) + tx(', в сильную сторону — 1.', ', on the strong side 1.') }),
            el('p', { class: 'small muted', text: tx('Сверьте проценты с игрой: окно выбора стойки показывает «Атака · Питомец». Если они не совпадают, напишите мне обе пары цифр.', 'Compare with the stance picker in game; report any mismatch.') })),
        ];
        const ranked = pets.filter((x) => x.damage).map((x) => ({ x, t: total(a, avg(x.damage), max, exp), b: bonusOf(a, avg(x.damage), max, exp) }))
          .sort((m, n) => n.t - m.t).slice(0, 6);
        const base = total(a, p, max, exp);
        if (ranked.length) {
          kids.push(card(el('h4', { text: tx('Какого питомца держать', 'Which pet to use') }),
            ranked.map((r) => line((r.x.is_equipped ? '✓ ' : '') + (r.x.custom_name || r.x.name) + ' · +' + num(r.b) + '%',
              r.x.is_equipped ? tx('сейчас', 'current') : (r.t >= base ? '+' : '') + num((r.t / base - 1) * 100) + '% ' + tx('урона', 'damage'), r.t > base ? 'good-t' : null)),
            el('p', { class: 'small muted', text: tx('Расчёт по урону питомцев; бонусы, которые питомец даёт персонажу, здесь не учтены.', 'By pet damage only; bonuses a pet gives the character are not included.') })));
        }
        const growth = (pet && pet.growth) || {};
        const essence = pd.pet_growth && pd.pet_growth.essence;
        const free = [];
        if (growth.step_cost && essence != null && weak === 'pet') free.push(line(tx('Кормление надетого питомца', 'Feed equipped pet'), tx('эссенция ', 'essence ') + num(essence) + ' / ' + num(growth.step_cost), essence >= growth.step_cost ? 'good-t' : null));
        if (d.treePoints > 0) free.push(line(tx('Свободные очки звёздной карты', 'Free star points'), num(d.treePoints) + ' → ' + weakName, 'good-t'));
        if (free.length) kids.push(card(el('h4', { text: tx('Что можно сделать сейчас', 'Available now') }), free));
        const note = el('div', {});
        kids.push(note, el('button', { class: 'btn small', onclick: () => load(true) }, '⟳ ' + tx('Пересчитать', 'Recalculate')));
        box.replaceChildren(...kids);
        const list = swaps(d.characterEquippedItems || [], await bagItems(), weak);
        note.append(card(el('h4', { text: tx('Предметы из сумки: усиливают — ', 'Bag items that boost ') + weakName }),
          list.length ? list.map((s) => el('div', { class: 'harmony-swap' }, el('b', { text: s.it.name + ' (T' + s.it.tier + ' +' + s.it.tier_level + ')' }),
            el('div', { class: 'small muted', text: tx('вместо ', 'instead of ') + s.cur.name }),
            el('div', { class: 'small good-t', text: s.diff.map(([k, v]) => k + ' +' + num(v)).join(', ') })))
            : el('p', { class: 'muted', text: tx('В сумке нет предмета, который был бы лучше по этой стороне без потерь.', 'No item is strictly better for this side.') }),
          list.length ? el('p', { class: 'small muted', text: tx('Перед заменой проверьте другие характеристики предмета: здесь сравнена только отстающая сторона.', 'Check the other stats before swapping.') }) : null));
      } catch (e) {
        box.replaceChildren(card(el('div', { class: 'note bad', text: e.message }),
          el('button', { class: 'btn small', onclick: () => load(true) }, tx('Повторить', 'Retry'))));
      }
    };
    load();
  };
})();
