/* Снимки сборок навыков (B7): именованные билды в localStorage, сравнение
   двух билдов и текстовый экспорт/импорт для гильдийского чата.
   Чистые функции поверх www/data/classes.json (IA.data.classes).
   Снимок: {name, clsKey, level, bonus, ranks:{skillId:rank}, savedAt}. */
(function (global) {
  'use strict';
  const num = (v, d) => (v == null || isNaN(+v)) ? d : +v;

  function classSkills(cl, clsKey) {
    const data = cl && cl.classes && cl.classes[clsKey];
    if (!data) return { trees: [], skills: [], byId: new Map() };
    const byId = new Map();
    for (const tr of data.trees || []) for (const sk of tr.skills || []) byId.set(sk.id, { ...sk, tree: tr.name });
    return { trees: data.trees || [], skills: [...byId.values()], byId, name: data.name };
  }
  function spentOf(ranks) {
    return Object.values(ranks || {}).reduce((a, b) => a + (+b || 0), 0);
  }
  function makeSnapshot(state, name, nowMs) {
    return {
      name: String(name || '').trim() || ('Build ' + new Date(nowMs || Date.now()).toLocaleDateString()),
      clsKey: state.clsKey || 'warrior',
      level: +state.level || 1,
      bonus: +state.bonus || 0,
      ranks: { ...(state.ranks || {}) },
      savedAt: nowMs || Date.now(),
    };
  }

  /* Сравнение A → B: только изменившиеся навыки + итоги по дереву. */
  function diffBuilds(cl, a, b) {
    const { skills, byId } = classSkills(cl, (b && b.clsKey) || (a && a.clsKey));
    const ra = (a && a.ranks) || {}, rb = (b && b.ranks) || {};
    const rows = [];
    const perTree = new Map();
    for (const sk of skills) {
      const from = +ra[sk.id] || 0, to = +rb[sk.id] || 0;
      if (!perTree.has(sk.tree)) perTree.set(sk.tree, { tree: sk.tree, a: 0, b: 0 });
      const pt = perTree.get(sk.tree);
      pt.a += from; pt.b += to;
      if (from !== to) rows.push({ id: sk.id, name: sk.name, tree: sk.tree, max: sk.max, from, to, delta: to - from, ult: !!sk.ultimate });
    }
    rows.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || x.name.localeCompare(y.name));
    return {
      rows,
      perTree: [...perTree.values()].filter((t) => t.a !== t.b),
      totalA: spentOf(ra), totalB: spentOf(rb),
      delta: spentOf(rb) - spentOf(ra),
    };
  }

  /* Текстовый экспорт: шапка + строки деревьев «Навык xN». */
  function exportText(cl, snap, lang) {
    const { trees, name } = classSkills(cl, snap.clsKey);
    const ranks = snap.ranks || {};
    const L = (ru, en) => lang === 'ru' ? ru : en;
    const lines = [`${name || snap.clsKey} · ${L('ур.', 'lvl ')}${snap.level || 1} · bonus ${snap.bonus || 0} · ${spentOf(ranks)} ${L('очк.', 'pts')}`];
    for (const tr of trees) {
      const parts = (tr.skills || []).filter((k) => ranks[k.id] > 0)
        .map((k) => `${k.name}${k.ultimate ? ' (Ult)' : ''} x${ranks[k.id]}`);
      if (parts.length) lines.push(`${tr.name}: ${parts.join(' · ')}`);
    }
    return lines.join('\n');
  }

  /* Импорт текста: сегменты «Имя навыка xN» / «Имя: N» / «Имя N/M»,
     разделённые переносами или «·» (формат exportText); префикс дерева сбрасывается. */
  function parseText(cl, clsKey, text) {
    const { byId } = classSkills(cl, clsKey);
    const byName = new Map();
    for (const sk of byId.values()) byName.set(sk.name.toLowerCase(), sk);
    const ranks = {}, unknown = [];
    const HEADER = /^(ур\.?|lvl|bonus|очк\.?|pts|warrior|archer|mage|rogue|druid)/i;
    const trySeg = (seg) => {
      const m = seg.match(/^(.+?)\s*(?:x|х|:)?\s*(\d+)\s*(?:\/\s*\d+)?\s*\(?\s*(?:Ult)?\s*\)?\s*$/i);
      if (!m) return null;
      const name = m[1].replace(/\s*\(Ult\)\s*$/i, '').trim().toLowerCase();
      const sk = byName.get(name);
      return sk ? { sk, rank: Math.min(sk.max, Math.max(1, +m[2] || 1)), name } : { name };
    };
    for (const segRaw of String(text || '').split(/\r?\n|·|•/)) {
      let seg = segRaw.trim();
      if (!seg) continue;
      let hit = trySeg(seg);
      if ((!hit || !hit.sk) && seg.includes(':')) {
        const cut = seg.indexOf(':');
        hit = trySeg(seg.slice(cut + 1).trim()) || hit;
      }
      if (!hit) continue; // шапка и строки без числа в конце пропускаем
      if (hit.sk) ranks[hit.sk.id] = hit.rank;
      else if (hit.name.length >= 3 && !HEADER.test(hit.name)) unknown.push(seg);
    }
    return { ranks, unknown };
  }

  const api = { classSkills, spentOf, makeSnapshot, diffBuilds, exportText, parseText };
  global.IA = global.IA || {};
  global.IA.builds = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
