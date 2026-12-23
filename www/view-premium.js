/* Страница «Премиум» — как в игре. Покупка и подарок возможны только в официальном приложении. */
(function () {
  'use strict';
  const { el, getJSON } = IA;
  const L = IA.live;
  const tx = (r, e) => (IA.lang === 'ru' ? r : e);
  const GIFT = 1500;
  const PERKS = [
    ['Поддержи разработку', 'Помоги IdleArc работать и развиваться', 'Support development', 'Help IdleArc keep running and growing'],
    ['Бонус Arcstone', '+20% Arcstone ко всем покупкам', 'Arcstone bonus', '+20% Arcstone on every purchase'],
    ['Автоподбор питомца под уязвимость', 'Для каждого монстра делает активным питомца, который наносит ему больше всего урона. Уязвимость монстра учитывается.', 'Auto pet for vulnerability', 'Activates the pet that deals the most damage to each monster, vulnerability included.'],
    ['Автопревращение', 'Автоматически превращает фрагменты во фрагменты следующего тира.', 'Auto convert', 'Turns fragments into next-tier fragments automatically.'],
    ['Автопревращение материалов монстров', 'Автоматически превращает материалы монстров из более ранних биомов в выбранный материал (5 → 1), оставляя запас каждого.', 'Auto convert monster materials', 'Converts materials from earlier biomes into the chosen one (5 → 1), keeping a reserve of each.'],
    ['Золотое имя', 'Выделяйся золотым именем в рейтингах, гильдии и чате', 'Golden name', 'Stand out in rankings, guild and chat'],
    ['Выбор питомца', 'Всегда выбирай из двух питомцев при вылуплении', 'Pet choice', 'Always pick one of two pets when hatching'],
    ['Больше места в хранилище', '+36 дополнительных ячеек для предметов в хранилище', 'More storage', '+36 item slots in storage'],
    ['Больше места для питомцев', '+36 дополнительных мест для питомцев', 'More pet space', '+36 pet slots'],
    ['Сумка рун побольше', '+20 мест в сумке рун', 'Bigger rune bag', '+20 rune slots'],
    ['Авторазбор рун', 'Автоматически превращает ненужные руны в рунную пыль по твоим правилам: по размеру, типу и бонусу', 'Rune auto salvage', 'Salvages unwanted runes into dust by your rules: size, type and bonus'],
    ['Макс. улучшение', 'Улучшай ячейку снаряжения одним нажатием, насколько хватит ресурсов, вплоть до следующего тира', 'Max upgrade', 'Upgrade a gear slot in one tap, as far as resources allow, up to the next tier'],
    ['Переброс рун', 'Массовый переброс рун в мастерской: стол заполняется сам, нужные руны защищены, а переброс идёт до нужного результата', 'Rune reforge', 'Bulk rune reforging: the table fills itself, keepers are protected, rolls until the target'],
    ['Доп. ячейка монстра', 'Выбирай 4 монстров вместо 3', 'Extra monster slot', 'Pick 4 monsters instead of 3'],
    ['Пропуск анимаций боссов', 'Мгновенно пропускай вступительные анимации боёв с боссами', 'Skip boss intros', 'Skip boss fight intro animations instantly'],
    ['Ежедневные билеты', '1 билет на босса + 2 билета в подземелье бесплатно каждый день для авторежима.', 'Daily tickets', '1 boss ticket + 2 dungeon tickets free every day for auto mode.'],
    ['Вылупление без нажатий', 'Питомцы ниже выбранной редкости отпускаются автоматически, а следующее яйцо открывается само. Выбери редкость один раз, отойди и вернись к горе эссенции и осколков питомцев.', 'Hands-free hatching', 'Pets below the chosen rarity are released and the next egg opens by itself.'],
  ];

  function show() {
    if (document.querySelector('.prem-page')) return;
    const status = el('div', { class: 'prem-status' });
    const gift = el('div', {});
    const close = () => { page.remove(); removeEventListener('keydown', onKey); removeEventListener('hashchange', close); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const page = el('div', { class: 'prem-page', role: 'dialog', 'aria-label': tx('Премиум', 'Premium') },
      el('div', { class: 'prem-col' },
        el('div', { class: 'prem-top' }, el('button', { class: 'icon-btn', 'aria-label': tx('Назад', 'Back'), onclick: close }, '←'), el('h2', { text: tx('Премиум', 'Premium') })),
        status,
        el('div', { class: 'card' }, el('h3', { text: tx('Преимущества Премиума', 'Premium perks') }),
          PERKS.map((p) => el('div', { class: 'prem-perk' }, el('b', { text: tx(p[0], p[2]) }), el('span', { class: 'muted', text: tx(p[1], p[3]) })))),
        gift));
    document.body.append(page);
    addEventListener('keydown', onKey);
    addEventListener('hashchange', close);

    const giftCard = () => {
      const arc = (getJSON('ia3:hero', null) || {}).arcstone;
      const poor = arc != null && arc < GIFT;
      gift.replaceChildren(el('div', { class: 'card' }, el('h3', { text: tx('Подарить Премиум', 'Gift Premium') }),
        el('p', { class: 'muted', text: tx('Отправь другу 30 дней Премиума за 1,5K Arcstone.', 'Send a friend 30 days of Premium for 1.5K Arcstone.') }),
        el('button', { class: 'btn', disabled: 'disabled' }, poor ? tx('Недостаточно Arcstone.', 'Not enough Arcstone.') : tx('Подарить можно в официальной игре', 'Gift it in the official game'))));
    };
    const note = (title, text) => status.replaceChildren(el('div', { class: 'card' }, el('h3', { text: title }), el('p', { class: 'muted', text })));
    giftCard();
    if (!L.hasToken()) return note(tx('Аккаунт не подключён', 'No account linked'), tx('Подключите аккаунт через ⚙, чтобы увидеть статус Премиума.', 'Link your account via ⚙ to see your Premium status.'));
    note(tx('Загружаю статус…', 'Loading status…'), '');
    L.dashboard().then(giftCard).catch(() => {});
    L.get('/api/user/premium-status').then((p) => {
      const until = p.expires_at ? new Date(p.expires_at).toLocaleDateString(IA.lang === 'ru' ? 'ru-RU' : 'en-GB') : '';
      status.replaceChildren(el('div', { class: 'card prem-card' + (p.is_premium ? ' on' : '') },
        el('h3', { text: p.is_premium ? tx('Премиум активен', 'Premium active') : tx('Премиум не активен', 'Premium inactive') }),
        p.is_premium ? el('span', { class: 'prem-badge', text: tx('ПРЕМИУМ', 'PREMIUM') }) : null,
        el('p', { class: 'muted', text: p.is_premium ? (until ? tx('Истекает: ', 'Expires: ') + until : '') : tx('Оформляется в официальном приложении игры.', 'Purchased in the official game app.') })));
    }).catch((e) => note(tx('Не удалось получить статус', 'Could not load status'), e.message));
  }

  IA.showPremium = show;
})();
