/* «Сейчас»: персональные следующие шаги по живому аккаунту + история прогресса.
   Только чтение официальных /api/* (dashboard, constellations, skills, dungeon).
   Экран по решению владельца живёт только с подключённым аккаунтом: без токена —
   приглашение подключить, офлайн-подсказок здесь нет (они в «Советах»). */
(function () {
  'use strict';
  const { el, fmtNum, t } = IA;
  const L = IA.live;
  const E = IA.nextSteps;
  const ru = () => IA.lang === 'ru';
  const tx = (r, e) => (ru() ? r : e);
  const HKEY = (char) => 'ia3:history:' + (char || 'solo');

  /* История пишется из live.ingest() при каждой синхронизации аккаунта
     (в т.ч. фоновой 30-секундной в ядре — движок дедупит повторы). */
  IA.recordHistory = function (d) {
    try {
      const char = String((d && d.characterId != null ? d.characterId : null) ?? IA.lsGet('ia3:active-char') ?? 'solo');
      const snap = E.history.snapshot(d, Date.now());
      IA.setJSON(HKEY(char), E.history.merge(IA.getJSON(HKEY(char), []), snap));
    } catch {}
  };

  const TRACK_SLOT = {
    weapon_1: 'main_hand', weapon_2: 'off_hand', shield: 'off_hand', torch: 'torch',
    helmet: 'head', chest_armor: 'chest', boots: 'feet', gloves: 'hands',
    belt: 'belt', amulet: 'amulet', ring_1: 'ring', ring_2: 'ring',
  };

  function farmBySlug() {
    const sy = IA.data.systems || {};
    const biomeName = new Map((sy.biomes || []).map((b) => [b.id, b.name]));
    const out = {};
    for (const m of sy.monsters || []) {
      if (!m.material_slug || !biomeName.has(m.biome_id)) continue;
      (out[m.material_slug] ||= []);
      const name = biomeName.get(m.biome_id);
      if (!out[m.material_slug].includes(name) && out[m.material_slug].length < 3) out[m.material_slug].push(name);
    }
    return out;
  }

  /* Инвентарь — тот же источник, что у «Хранилища» (/api/items-page/N, только неснаряжённые);
    cap 10 страниц, чтобы экран не висел на полном stash. */
  async function loadInventoryPages() {
    try {
      const first = await L.get('/api/items-page/1', 30000);
      const items = [...(first.data || [])];
      const last = Math.min(first.last_page || 1, 10);
      for (let p = 2; p <= last; p++) {
        try { items.push(...((await L.get('/api/items-page/' + p, 30000)).data || [])); }
        catch { break; }
      }
      return items;
    } catch { return null; }
  }

  function stepCard(s) {
    const kids = [
      el('div', { class: 'row between' },
        el('h4', { class: 'now-title' }, el('span', { class: 'now-num', text: String(s.pri) }), s.title),
        s.chips && s.chips.length ? el('span', {}, s.chips.map((c) => el('span', { class: 'chip ' + (c.cls || ''), text: c.text }))) : null),
      el('p', { class: 'small' }, s.text),
    ];
    if (s.progress && s.progress.max > 0) {
      const pct = Math.min(100, Math.round((s.progress.value / s.progress.max) * 100));
      kids.push(el('div', { class: 'gbar teal' }, el('i', { style: 'width:' + pct + '%' }),
        s.progress.label ? el('span', { text: s.progress.label }) : null));
    }
    if (s.facts && s.facts.length) {
      kids.push(el('div', { class: 'kv' }, s.facts.flatMap((f) => [el('span', { class: 'k', text: f.label }), el('span', { text: String(f.value) })])));
    }
    if (s.view) kids.push(el('button', { class: 'btn small', onclick: () => IA.activate(s.view) },
      tx('Открыть', 'Open') + ' →'));
    return el('div', { class: 'now-step' }, ...kids.filter(Boolean));
  }

  function historyCard(dash) {
    const char = String((dash && dash.characterId != null ? dash.characterId : null) ?? IA.lsGet('ia3:active-char') ?? 'solo');
    const list = IA.getJSON(HKEY(char), []);
    const card = el('div', { class: 'card' }, el('h3', {}, tx('Прогресс', 'Progress')));
    card.append(el('p', { class: 'small muted' }, tx(
      `Снимки пишутся при синхронизации аккаунта (хранятся только на этом устройстве). Сейчас снимков: ${list.length}.`,
      `Snapshots are recorded on every account sync (stored only on this device). Snapshots so far: ${list.length}.`)));
    if (list.length < 2) {
      card.append(el('p', { class: 'small', text: tx(
        'Первый снимок уже записан. Динамика (+золото/ML за сутки и неделю) появится после следующих синхронизаций.',
        'The first snapshot is in. Deltas (+gold/ML per day and week) appear after the next syncs.') }));
      return card;
    }
    const now = Date.now();
    const rows = [];
    const deltaLine = (label, field, days) => {
      const d = E.history.deltaSince(list, field, days, now);
      if (!d || d.diff === 0) return;
      const sign = d.diff > 0 ? '+' : '';
      const spanH = Math.max(1, Math.round((d.toAt - d.fromAt) / 3600000));
      rows.push([`${label} · ${spanH}${tx('ч', 'h')}`, sign + fmtNum(d.diff)]);
    };
    const spans = [[tx('Сутки', 'Day'), 1], [tx('Неделя', 'Week'), 7], [tx('Месяц', 'Month'), 30]];
    for (const [label, days] of spans) {
      deltaLine(label + ' · ML', 'ml', days);
      deltaLine(label + ' · ' + tx('ур.', 'lv.'), 'level', days);
      deltaLine(label + ' · ' + tx('золото', 'gold'), 'gold', days);
      deltaLine(label + ' · GS', 'gs', days);
    }
    if (rows.length) card.append(el('div', { class: 'kv' },
      rows.flatMap(([k, v]) => [el('span', { class: 'k', text: k }), el('span', { text: v })])));
    const series = E.history.series(list, 'gold', 48);
    if (series.length >= 2) {
      const max = Math.max(...series.map((x) => x.v), 1);
      card.append(el('h4', { text: tx('Золото по снимкам', 'Gold over snapshots') }),
        el('div', { class: 'hist-bars' }, series.map((x) =>
          el('i', { style: 'height:' + Math.max(4, Math.round((x.v / max) * 100)) + '%', title: new Date(x.at).toLocaleString(ru() ? 'ru-RU' : 'en-US') + ' · ' + fmtNum(x.v) }))),
        el('p', { class: 'small muted' }, tx(
          `От ${fmtNum(series[0].v)} до ${fmtNum(series[series.length - 1].v)}`,
          `From ${fmtNum(series[0].v)} to ${fmtNum(series[series.length - 1].v)}`)));
    }
    const first = list[0], last = list[list.length - 1];
    const dstr = (ms) => new Date(ms).toLocaleDateString(ru() ? 'ru-RU' : 'en-GB');
    card.append(el('p', { class: 'small muted' }, tx(
      `Период истории: ${dstr(first.at)} — ${dstr(last.at)}.`, `History period: ${dstr(first.at)} — ${dstr(last.at)}.`)));
    return card;
  }

  async function render(root) {
    if (!L.hasToken()) {
      if (IA.ui && IA.ui.needAccount) IA.ui.needAccount(root);
      root.append(el('div', { class: 'card' },
        el('h3', {}, t('tab.now')),
        el('p', { class: 'small' }, tx(
          'Экран «Сейчас» строится по вашим живым данным: ML-гейт, слабые слоты и доступность прокачки, свободные очки навыков и их дифф с приоритетами, глава гида, подземелье, карта звёзд vs официальная сборка и разбор хранилища.',
          'The Now screen is built from your live data: ML gate, weak gear slots and upgrade affordability, free skill points and their priority diff, guide chapter, dungeon, star map vs the official build, and storage triage.')),
        el('p', { class: 'small muted' }, tx(
          'Без аккаунта общие советы по классу — во вкладке «Советы». История прогресса начнёт писаться с первой синхронизации.',
          'Without an account, general class advice is in the Advice tab. Progress history starts at the first sync.'))));
      return;
    }
    const body = el('div', {});
    root.append(body);
    let lastKey = null;

    /* Напоминание о подземелье: только чтение (/api/dungeon) + локальный таймер.
       Приложение НЕ заходит в подземелья само — вход только кнопкой пользователя
       в «Активностях» или в самой игре. */
    let dgTimer = null, dgCountEl = null;
    const fmtLeft = (sec) => {
      sec = Math.max(0, Math.round(sec));
      const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
      return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    };
    function stopDgTimer() { if (dgTimer) { clearInterval(dgTimer); dgTimer = null; } }
    function startDgTimer(expiresAtSec) {
      stopDgTimer();
      if (!expiresAtSec) return;
      let fired = false;
      dgTimer = setInterval(async () => {
        const left = expiresAtSec - Date.now() / 1000;
        if (left > 0) { if (dgCountEl) dgCountEl.textContent = fmtLeft(left); return; }
        if (fired) return;
        fired = true;
        stopDgTimer();
        // Кулдаун истёк: перечитываем статус один раз (событийно) и напоминаем, если разрешено.
        if (IA.getJSON('ia3:dungeon-notify', false) && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification(tx('Подземелье готово!', 'Dungeon is ready!'), {
              body: tx('Кулдаун пуст — можно сходить в поход. Хорошей добычи!', 'Cooldown is empty — time for a run. Good loot!'),
              tag: 'ia3-dungeon',
            });
          } catch {}
        }
        if (body.isConnected) load(false);
      }, 1000);
    }

    async function load(force) {
      let dash;
      try { dash = await L.dashboard(0); }
      catch (e) {
        if (lastKey == null) {
          body.replaceChildren(el('div', { class: 'card' },
            el('div', { class: 'note bad' }, e.message),
            el('button', { class: 'btn small', onclick: () => load(true) }, tx('Повторить', 'Retry'))));
        }
        return;
      }
      IA.recordHistory(dash);
      const [cons, skills, dungeon, invItems] = await Promise.all([
        L.get('/api/constellations?stats=0', 30000).catch(() => null),
        L.get('/api/skills').catch(() => null),
        L.get('/api/dungeon').catch(() => null),
        loadInventoryPages(),
      ]);
      const k = L.key([dash, cons, skills, dungeon, invItems]);
      if (!force && k === lastKey) return;
      const sy = IA.data.systems || {}, fg = IA.data.forge || {};
      const ml = dash.monsterLevel || IA.profile().ml || 1;
      const clsNow = dash.characterClassId || IA.profile().cls;
      const smData = IA.data.starmap || {};
      const builds = smData.recommended_builds || [];
      const goalNow = IA.profile().goal
        || (builds.find((b) => b.class_ids?.includes(clsNow) && b.id !== 'harmony') || {}).goal || 'attack';
      const recommendedBuild = builds.find((b) => b.class_ids?.includes(clsNow) && b.goal === goalNow)
        || builds.find((b) => b.class_ids?.includes(clsNow) && b.id !== 'harmony')
        || builds.find((b) => b.class_ids?.includes(clsNow)) || null;
      let skillPriorities = null, skillMaxById = null;
      if (IA.skillPriorities) { try { skillPriorities = IA.skillPriorities(clsNow, goalNow); } catch {} }
      if (skills && skills.classSkillTabs) {
        skillMaxById = {};
        for (const tree of skills.classSkillTabs) for (const sk of tree.skills || []) {
          if (sk.id && sk.max_rank != null) skillMaxById[sk.id] = sk.max_rank;
        }
      }
      let recommendBySlot = null;
      if (IA.gearAdvice) {
        try {
          const adv = IA.gearAdvice(clsNow, ml, goalNow);
          recommendBySlot = {};
          for (const s of adv.slots || []) {
            const slot = TRACK_SLOT[s.track];
            if (slot && s.item && !recommendBySlot[slot]) recommendBySlot[slot] = { name: s.item, tier: s.tier };
          }
        } catch {}
      }
      const steps = E.compute({
        dash, skills, constellations: cons, dungeon,
        skillPriorities, skillMaxById, inventoryItems: invItems,
        recommendedBuild, smPowers: smData.powers,
        guideLocks: sy.guide_locks, guideChapters: sy.guide_chapters,
        floorTierTable: (IA.data.gear || {}).item_floor_tier_by_level,
        recommendBySlot,
        matNames: Object.fromEntries((fg.materials || []).map((m) => [m.slug, m.name])),
        farmBySlug: farmBySlug(),
        forge: fg, lang: IA.lang,
      });
      const missed = [!cons && '/api/constellations', !skills && '/api/skills', !dungeon && '/api/dungeon', invItems == null && '/api/items-page'].filter(Boolean);
      const head = el('div', { class: 'card' },
        el('div', { class: 'row between' },
          el('h3', {}, (dash.characterName || t('tab.now')) + (dash.characterClassName ? ' · ' + dash.characterClassName : '')),
          el('button', { class: 'btn small', onclick: () => load(true) }, '⟳ ' + tx('Обновить', 'Refresh'))),
        el('div', { class: 'row' },
          el('span', { class: 'chip gold' }, 'ML ' + ml),
          dash.level != null ? el('span', { class: 'chip plain' }, tx('Уровень ', 'Level ') + dash.level) : null,
          dash.gear_score != null ? el('span', { class: 'chip plain' }, 'GS ' + fmtNum(dash.gear_score)) : null,
          el('span', { class: 'muted small' }, tx('обновлено ', 'updated ') + new Date().toLocaleTimeString(ru() ? 'ru-RU' : 'en-GB', { hour: '2-digit', minute: '2-digit' }))),
        missed.length ? el('p', { class: 'small muted' }, tx(
          `Не загрузилось (шаги по ним пропущены): ${missed.join(', ')}`, `Failed to load (their steps are skipped): ${missed.join(', ')}`)) : null);
      const stepsCard = el('div', { class: 'card' }, el('h3', {}, tx('Что делать сейчас', 'What to do now')));
      if (steps.length) for (const s of steps) stepsCard.append(stepCard(s));
      else stepsCard.append(el('p', { class: 'small muted' }, tx(
        'Конкретных шагов по текущим данным не нашлось — прогресс идёт по плану.',
        'No concrete steps from current data — progress is on track.')));
      /* Карточка-напоминание о следующем билете подземелья (только чтение). */
      stopDgTimer();
      dgCountEl = null;
      let dgCard = null;
      const dg = E.dungeonReady(dungeon, Date.now() / 1000);
      if (dungeon && dg && !dg.ready) {
        const canNotify = typeof Notification !== 'undefined';
        const perm = canNotify ? Notification.permission : 'unsupported';
        const prefOn = IA.getJSON('ia3:dungeon-notify', false);
        dgCountEl = el('b', { class: 'num', text: fmtLeft(dg.leftSec) });
        dgCard = el('div', { class: 'card' },
          el('h3', {}, tx('Подземелье: следующий билет', 'Dungeon: next ticket')),
          el('div', { class: 'row' },
            el('span', { class: 'muted small' }, tx('осталось ', 'left ')),
            dgCountEl,
            dg.tickets != null ? el('span', { class: 'chip plain' }, tx('билетов: ', 'tickets: ') + dg.tickets) : null,
            canNotify && perm !== 'granted'
              ? el('button', { class: 'btn small', onclick: async () => { try { await Notification.requestPermission(); } catch {} IA.setJSON('ia3:dungeon-notify', true); load(true); } }, '🔔 ' + tx('Напоминать', 'Notify me'))
              : null,
            canNotify && perm === 'granted' && prefOn ? el('span', { class: 'chip good' }, '🔔 ' + tx('напоминание включено', 'reminder on')) : null),
          el('p', { class: 'small muted' }, tx('Приложение само в подземелья не ходит — оно только напомнит, когда билет восстановится. Заход — кнопкой в «Активностях» или в самой игре.', 'The app never enters dungeons on its own — it only reminds you when a ticket refills. Enter via the button in Activities or in the game itself.')));
      }
      if (IA.keepScroll(() => body.replaceChildren(...[head, stepsCard, dgCard, historyCard(dash)].filter(Boolean)))) lastKey = k;
      if (dgCard && dungeon) startDgTimer(dungeon.dungeonCooldownExpirationTime);
    }
    await load(true);
  }

  IA.registerView('now', render);
})();
