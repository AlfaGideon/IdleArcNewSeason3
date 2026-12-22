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

  // названия строк разбора урона, присылаемого игрой
  const WORDS = { strength: 'Сила', dexterity: 'Ловкость', intelligence: 'Интеллект', item: 'предметы', items: 'предметы', gear: 'экипировка', affix: 'свойства', affixes: 'свойства', skill: 'навыки', skills: 'навыки', tree: 'древо', star: 'звёздная', map: 'карта', constellation: 'созвездия', constellations: 'созвездия', pet: 'питомец', pets: 'питомцы', mutation: 'мутации', mutations: 'мутации', rune: 'руны', runes: 'руны', word: 'слова', words: 'слова', gem: 'самоцветы', gems: 'самоцветы', mastery: 'мастерство', guild: 'гильдия', trinket: 'тринкеты', trinkets: 'тринкеты', set: 'комплект', class: 'класс', premium: 'премиум', event: 'событие', damage: 'урон', attack: 'атаки', bonus: 'бонус', flat: 'плоский', base: 'базовый', level: 'уровень', talisman: 'талисман', jewelry: 'украшения', weapon: 'оружие', stance: 'стойка', harmony: 'гармония', total: 'итого' };
  const word = (k) => (IA.lang === 'ru' ? String(k).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[_\s]+/).map((w) => WORDS[w] || w).join(' ') : String(k));
  // разбор приходит списком или объектом { added, onTop, parts, total }; выводим всё, что прислала игра
  function rows(b, group, out = []) {
    if (Array.isArray(b)) b.forEach((x) => rows(x, group, out));
    else if (b && typeof b === 'object') {
      const name = b.label || b.name || b.source || b.key || b.stat || b.type;
      const k = ['pct', 'percent', 'value', 'amount', 'flat', 'multiplier', 'mult', 'base'].find((f) => typeof b[f] === 'number');
      if (typeof name === 'string' && k) out.push({ group, name, v: b[k], k });
      else Object.entries(b).forEach(([key, v]) => (typeof v === 'number' ? out.push({ group, name: key, v, k: key }) : rows(v, key, out)));
    }
    return out;
  }
  const shown = (r) => (/pct|percent/i.test(r.k + ' ' + r.name + ' ' + r.group) || /^(added|onTop|parts)/.test(r.group) ? '+' + num(r.v) + '%' : /mult/i.test(r.k + ' ' + r.name) ? '×' + num(r.v) : num(r.v));
  const GROUPS = { added: 'складываются между собой', onTop: 'умножают сверху', parts: 'части' };
  function breakdownCard(title, blocks) {
    const list = blocks.flatMap(([g, b]) => rows(b, g));
    if (!list.length) return card(el('h4', { text: title }), el('p', { class: 'muted', text: tx('Игра не прислала разбор.', 'No breakdown from the game.') }));
    return card(el('h4', { text: title }), list.map((r) => line(word(r.name) + (GROUPS[r.group] ? ' · ' + GROUPS[r.group] : ''), shown(r))));
  }
  // что изменилось с прошлого расчёта: точный эффект любой замены
  function compare(who, a, p, b) {
    const key = 'ia3:harmony:' + who;
    let prev = null;
    try { prev = JSON.parse(localStorage.getItem(key)); } catch (e) { /* нет прошлого расчёта */ }
    const moved = (n) => !prev || Math.abs(n.a - prev.now.a) > 0.5 || Math.abs(n.p - prev.now.p) > 0.5;
    const next = { a, p, b };
    const before = prev && (moved(next) ? prev.now : prev.before);
    localStorage.setItem(key, JSON.stringify({ now: next, before: before || null }));
    return before;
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
        const bs = d.bonusStats || {}, es = d.characterEquipStats || {};
        // те же два числа, что игра подставляет в Гармонию
        const a = avg(d.attackDamage || es.attackDamage), p = +bs.petDamageFinalAvg || 0;
        if (!a || !p) throw new Error(tx('Игра не прислала урон атаки или итоговый урон питомца. Наденьте питомца и пересчитайте.', 'The game sent no attack or final pet damage.'));
        const before = compare(d.characterId || d.characterName, a, p, bonusOf(a, p, max, exp));
        const delta = (n) => (n >= 0 ? '+' : '') + num(n);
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
            Math.abs(a - p) / (a + p) < 0.02 ? null : line(tx('Нужно поднять: ' + weakName, 'Needed: ' + weakName), '+' + num((Math.max(a, p) / Math.min(a, p) - 1) * 100) + '% ' + tx('от нынешнего', 'of current')),
            el('p', { class: 'small muted', text: tx('Это те же числа, что берёт игра: предметы, навыки, питомцы, мутации и звёзды в них уже посчитаны сервером.', 'Same numbers the game uses; all sources are already included by the server.') })),
          before ? card(el('h4', { text: tx('После ваших изменений', 'Since your last change') }),
            line(tx('Атака', 'Attack'), delta(a - before.a)), line(tx('Питомец', 'Pet'), delta(p - before.p)),
            line(tx('Бонус Гармонии', 'Harmony bonus'), delta(now - before.b) + '%', now >= before.b ? 'good-t' : null)) : null,
          breakdownCard(tx('Откуда урон атаки', 'Attack damage sources'), [['', d.attackDamageBreakdown || es.attackDamageBreakdown]]),
          breakdownCard(tx('Откуда урон питомца', 'Pet damage sources'), [['', bs.petDamageFlatBreakdown], ['', bs.petDamageBreakdown]]),
          el('p', { class: 'small muted', text: tx('Поменяли в игре что угодно (руну, мутацию, звезду, вещь)? Нажмите «Пересчитать» и увидите точный эффект.', 'Change anything in game, then recalculate to see the exact effect.') }),
        ];
        const own = avg(pet && pet.damage);
        const est = (x) => p * avg(x.damage) / own;
        const ranked = pets.filter((x) => own && x.damage).map((x) => ({ x, t: total(a, est(x), max, exp), b: bonusOf(a, est(x), max, exp) }))
          .sort((m, n) => n.t - m.t).slice(0, 6);
        const base = total(a, p, max, exp);
        if (ranked.length) {
          kids.push(card(el('h4', { text: tx('Какого питомца держать', 'Which pet to use') }),
            ranked.map((r) => line((r.x.is_equipped ? '✓ ' : '') + (r.x.custom_name || r.x.name) + ' · +' + num(r.b) + '%',
              r.x.is_equipped ? tx('сейчас', 'current') : (r.t >= base ? '+' : '') + num((r.t / base - 1) * 100) + '% ' + tx('урона', 'damage'), r.t > base ? 'good-t' : null)),
            el('p', { class: 'small muted', text: tx('Грубая оценка по базовому урону питомцев: их мутации и бонусы персонажу здесь не учтены. Переставьте питомца в игре и нажмите «Пересчитать».', 'Rough estimate by pet base damage; mutations are not included.') })));
        }
        const growth = (pet && pet.growth) || {};
        const essence = pd.pet_growth && pd.pet_growth.essence;
        const free = [];
        if (growth.step_cost && essence != null && weak === 'pet') free.push(line(tx('Кормление надетого питомца', 'Feed equipped pet'), tx('эссенция ', 'essence ') + num(essence) + ' / ' + num(growth.step_cost), essence >= growth.step_cost ? 'good-t' : null));
        if (d.treePoints > 0) free.push(line(tx('Свободные очки звёздной карты', 'Free star points'), num(d.treePoints) + ' → ' + weakName, 'good-t'));
        if (free.length) kids.push(card(el('h4', { text: tx('Что можно сделать сейчас', 'Available now') }), free));
        const note = el('div', {});
        kids.push(note, el('button', { class: 'btn small', onclick: () => load(true) }, '⟳ ' + tx('Пересчитать', 'Recalculate')));
        box.replaceChildren(...kids.filter(Boolean));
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
