function create_due_dates() {
  const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const CALENDAR_DAY_COUNT = 42;
  const WATCH_INTERVAL_MS = 60 * 1000;
  const REMINDER_SETTING_KEY = 'sydex_due_reminders';
  const LAST_REMINDER_KEY = 'sydex_last_reminder';
  const REMINDER_LINE_COUNT = 3;
  const FILTERS = ['all', 'overdue', 'today', 'week', 'none'];
  const ARROW_DAY_STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  const CALENDAR_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
  const DONE_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  const PREVIOUS_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';
  const NEXT_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';

  function get_locale() {
    return window.i18n.getLanguage() === 'tr' ? 'tr-TR' : 'en-US';
  }

  function get_first_weekday() {
    return window.i18n.getLanguage() === 'tr' ? 1 : 0;
  }

  function to_date_key(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function from_date_key(date_key) {
    const [year, month, day] = date_key.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function get_today_key() {
    return to_date_key(new Date());
  }

  function add_days(date_key, day_count) {
    const date = from_date_key(date_key);
    date.setDate(date.getDate() + day_count);
    return to_date_key(date);
  }

  function get_week_start(date_key) {
    const weekday = from_date_key(date_key).getDay();
    return add_days(date_key, -((weekday - get_first_weekday() + 7) % 7));
  }

  function get_day_distance(date_key) {
    return Math.round((from_date_key(date_key) - from_date_key(get_today_key())) / DAY_MS);
  }

  function get_due_date(task) {
    return DATE_PATTERN.test(task.due_date) ? task.due_date : null;
  }

  function get_status(task, is_done) {
    const due_date = get_due_date(task);
    if (!due_date) return 'none';
    if (is_done) return 'done';
    const day_distance = get_day_distance(due_date);
    if (day_distance < 0) return 'overdue';
    return day_distance <= 1 ? 'soon' : 'later';
  }

  function format_date(date_key, options) {
    return new Intl.DateTimeFormat(get_locale(), options).format(from_date_key(date_key));
  }

  function format_short_date(date_key) {
    const is_this_year = date_key.slice(0, 4) === get_today_key().slice(0, 4);
    return format_date(date_key, { day: 'numeric', month: 'short', ...(is_this_year ? {} : { year: 'numeric' }) });
  }

  function format_label(date_key) {
    const day_distance = get_day_distance(date_key);
    if (day_distance === 0) return window.i18n.t('due.today');
    if (day_distance === 1) return window.i18n.t('due.tomorrow');
    return format_short_date(date_key);
  }

  function create_badge(task, is_done) {
    const status = get_status(task, is_done);
    if (status === 'none') return null;
    const due_date = get_due_date(task);
    const badge = document.createElement('div');
    badge.className = `task-due-badge due-${status}`;
    badge.innerHTML = status === 'done' ? DONE_ICON : CALENDAR_ICON;
    badge.title = format_date(due_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const label = document.createElement('span');
    label.textContent = status === 'overdue'
      ? window.i18n.t('due.overdueLabel', { date: format_short_date(due_date) })
      : format_label(due_date);
    badge.appendChild(label);
    return badge;
  }

  function matches_filter(task, is_done, filter) {
    if (filter === 'all') return true;
    const due_date = get_due_date(task);
    if (filter === 'none') return !due_date;
    if (!due_date || is_done) return false;
    const day_distance = get_day_distance(due_date);
    if (filter === 'overdue') return day_distance < 0;
    if (filter === 'today') return day_distance === 0;
    return day_distance >= 0 && day_distance < 7;
  }

  function get_filter_options() {
    return FILTERS.map(filter => ({ value: filter, label: window.i18n.t(`filter.due.${filter}`) }));
  }

  function create_text_button(class_name, text, on_click) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = class_name;
    button.textContent = text;
    button.onclick = on_click;
    return button;
  }

  function create_icon_button(icon, label, on_click) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-btn';
    button.innerHTML = icon;
    button.setAttribute('aria-label', label);
    button.onclick = on_click;
    return button;
  }

  function create_control(current_date, on_change) {
    let selected_date = current_date || null;
    let focused_date = selected_date || get_today_key();

    const container = document.createElement('div');
    container.className = 'date-control';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'date-toggle';
    const toggle_label = document.createElement('span');
    toggle.appendChild(toggle_label);
    toggle.insertAdjacentHTML('beforeend', CALENDAR_ICON);
    const popover = document.createElement('div');
    popover.className = 'date-popover';
    popover.popover = 'auto';
    toggle.popoverTargetElement = popover;
    container.append(toggle, popover);

    const render_toggle = () => {
      toggle_label.textContent = selected_date ? format_label(selected_date) : window.i18n.t('due.none');
      toggle.classList.toggle('has-date', Boolean(selected_date));
    };

    const select_date = (date_key) => {
      selected_date = date_key;
      render_toggle();
      popover.hidePopover();
      if (on_change) on_change(date_key);
    };

    const show_month = (month_offset) => {
      const date = from_date_key(focused_date);
      const target_month = new Date(date.getFullYear(), date.getMonth() + month_offset, 1);
      const last_day = new Date(target_month.getFullYear(), target_month.getMonth() + 1, 0).getDate();
      target_month.setDate(Math.min(date.getDate(), last_day));
      focused_date = to_date_key(target_month);
      render_calendar();
    };

    const focus_day = () => popover.querySelector('.date-day[tabindex="0"]').focus();

    const create_header = () => {
      const header = document.createElement('div');
      header.className = 'date-header';
      const month_label = document.createElement('span');
      month_label.className = 'date-month';
      month_label.textContent = format_date(focused_date, { month: 'long', year: 'numeric' });
      header.append(
        create_icon_button(PREVIOUS_ICON, window.i18n.t('due.previousMonth'), () => show_month(-1)),
        month_label,
        create_icon_button(NEXT_ICON, window.i18n.t('due.nextMonth'), () => show_month(1))
      );
      return header;
    };

    const create_day = (date_key) => {
      const day = create_text_button('date-day', String(from_date_key(date_key).getDate()), () => select_date(date_key));
      day.tabIndex = date_key === focused_date ? 0 : -1;
      day.classList.toggle('is-outside', date_key.slice(0, 7) !== focused_date.slice(0, 7));
      day.classList.toggle('is-today', date_key === get_today_key());
      day.classList.toggle('is-selected', date_key === selected_date);
      day.setAttribute('aria-label', format_date(date_key, { weekday: 'long', day: 'numeric', month: 'long' }));
      day.setAttribute('aria-pressed', String(date_key === selected_date));
      return day;
    };

    const create_grid = () => {
      const grid = document.createElement('div');
      grid.className = 'date-grid';
      const first_day = get_week_start(`${focused_date.slice(0, 7)}-01`);
      for (let index = 0; index < 7; index += 1) {
        const weekday = document.createElement('span');
        weekday.className = 'date-weekday';
        weekday.textContent = format_date(add_days(first_day, index), { weekday: 'short' });
        grid.appendChild(weekday);
      }
      for (let index = 0; index < CALENDAR_DAY_COUNT; index += 1) {
        grid.appendChild(create_day(add_days(first_day, index)));
      }
      grid.onkeydown = (e) => {
        const day_step = ARROW_DAY_STEPS[e.key];
        if (!day_step) return;
        e.preventDefault();
        focused_date = add_days(focused_date, day_step);
        render_calendar();
        focus_day();
      };
      return grid;
    };

    const create_shortcuts = () => {
      const shortcuts = document.createElement('div');
      shortcuts.className = 'date-shortcuts';
      const today = get_today_key();
      shortcuts.append(
        create_text_button('date-shortcut', window.i18n.t('due.today'), () => select_date(today)),
        create_text_button('date-shortcut', window.i18n.t('due.tomorrow'), () => select_date(add_days(today, 1))),
        create_text_button('date-shortcut', window.i18n.t('due.inOneWeek'), () => select_date(add_days(today, 7)))
      );
      if (selected_date) {
        shortcuts.appendChild(create_text_button('date-shortcut date-remove', window.i18n.t('due.remove'), () => select_date(null)));
      }
      return shortcuts;
    };

    function render_calendar() {
      popover.replaceChildren(create_header(), create_grid(), create_shortcuts());
    }

    popover.addEventListener('beforetoggle', (e) => {
      if (e.newState !== 'open') return;
      focused_date = selected_date || get_today_key();
      render_calendar();
    });
    popover.addEventListener('toggle', (e) => {
      if (e.newState === 'open') focus_day();
    });
    popover.addEventListener('keydown', (e) => e.stopPropagation());
    popover.addEventListener('click', (e) => e.stopPropagation());

    render_toggle();
    Object.defineProperty(container, 'value', { get: () => selected_date });
    return container;
  }

  function create_field(current_date, on_change) {
    const row = document.createElement('div');
    row.className = 'task-field-row';
    const label = document.createElement('span');
    label.className = 'task-field-label';
    label.textContent = window.i18n.t('due.label');
    const control = create_control(current_date, on_change);
    row.append(label, control);
    Object.defineProperty(row, 'value', { get: () => control.value });
    return row;
  }

  function are_reminders_enabled() {
    return localStorage.getItem(REMINDER_SETTING_KEY) !== 'off';
  }

  function set_reminders_enabled(is_enabled) {
    localStorage.setItem(REMINDER_SETTING_KEY, is_enabled ? 'on' : 'off');
  }

  function find_tasks_due_today(boards, username) {
    const today = get_today_key();
    return boards.flatMap(board => board.columns
      .filter(column => !column.is_done)
      .flatMap(column => column.tasks)
      .filter(task => get_due_date(task) === today)
      .filter(task => !task.assignedTo || task.assignedTo === 'none' || task.assignedTo === username)
      .map(task => ({ board_id: board.id, text: task.text })));
  }

  function remind_once_a_day({ boards, user, on_open }) {
    const reminder_id = `${user.id}:${get_today_key()}`;
    if (!are_reminders_enabled() || localStorage.getItem(LAST_REMINDER_KEY) === reminder_id) return;
    localStorage.setItem(LAST_REMINDER_KEY, reminder_id);
    const tasks = find_tasks_due_today(boards, user.username);
    if (tasks.length === 0) return;
    const title = window.i18n.t(tasks.length === 1 ? 'due.reminderOne' : 'due.reminderMany', { count: tasks.length });
    const body = tasks.slice(0, REMINDER_LINE_COUNT).map(task => task.text.slice(0, 80)).join('\n');
    const notification = new Notification(title, { body });
    notification.onclick = () => on_open(tasks[0].board_id);
  }

  function watch_day({ on_tick, on_day_change }) {
    let current_day = get_today_key();
    setInterval(() => {
      if (get_today_key() !== current_day) {
        current_day = get_today_key();
        on_day_change();
      }
      on_tick();
    }, WATCH_INTERVAL_MS);
  }

  return {
    get_locale,
    to_date_key,
    get_today_key,
    add_days,
    get_week_start,
    get_day_distance,
    get_due_date,
    format_date,
    format_short_date,
    create_badge,
    matches_filter,
    get_filter_options,
    create_field,
    are_reminders_enabled,
    set_reminders_enabled,
    remind_once_a_day,
    watch_day
  };
}

window.due_dates = create_due_dates();
