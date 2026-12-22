function create_board_stats() {
  const TIMELINE_DAY_COUNT = 14;
  const TIMELINE_HEIGHT = 144;
  const MAX_BLOCK_HEIGHT = 24;
  const TIMELINE_COUNT_HEIGHT = 20;
  const BLOCK_GAP = 2;
  const WEEK_COUNT = 8;
  const PRIORITIES = ['urgent', 'medium', 'low', 'none'];
  const CREATION_TIME_PATTERN = /^t(\d{13})/;
  const WARNING_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';

  const translate = (key, params) => window.i18n.t(key, params);
  let is_table_visible = false;

  function create_element(tag_name, class_name, text) {
    const element = document.createElement(tag_name);
    if (class_name) element.className = class_name;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function get_board_tasks(board) {
    return board.columns.flatMap(column => column.tasks.map(task => ({ task, column, is_done: Boolean(column.is_done) })));
  }

  function format_task_count(count) {
    return `${count} ${translate(count === 1 ? 'stats.taskUnit' : 'stats.tasksUnit')}`;
  }

  function get_percent(count, total) {
    return total > 0 ? Math.round((count / total) * 100) : 0;
  }

  function create_tooltip(view) {
    const tooltip = create_element('div', 'stats-tooltip');
    view.appendChild(tooltip);

    const place = (left, top) => {
      const view_rect = view.getBoundingClientRect();
      const max_left = view_rect.width - tooltip.offsetWidth - 8;
      tooltip.style.left = `${Math.max(8, Math.min(left - view_rect.left + 12, max_left))}px`;
      tooltip.style.top = `${Math.max(8, top - view_rect.top - tooltip.offsetHeight - 10)}px`;
    };

    const show = (get_lines, left, top) => {
      const [value, ...details] = get_lines();
      tooltip.replaceChildren(
        create_element('strong', '', value),
        ...details.map(detail => create_element('span', '', detail))
      );
      tooltip.classList.add('visible');
      place(left, top);
    };

    const hide = () => tooltip.classList.remove('visible');

    return (element, get_lines) => {
      element.addEventListener('pointermove', (e) => show(get_lines, e.clientX, e.clientY));
      element.addEventListener('pointerleave', hide);
      element.addEventListener('focus', () => {
        const rect = element.getBoundingClientRect();
        show(get_lines, rect.left + rect.width / 2, rect.top);
      });
      element.addEventListener('blur', hide);
    };
  }

  function create_table({ headings, rows }) {
    const table = create_element('table', 'stats-table');
    const heading_row = table.createTHead().insertRow();
    headings.forEach(heading => {
      const cell = create_element('th', '', heading);
      cell.scope = 'col';
      heading_row.appendChild(cell);
    });
    const body = table.createTBody();
    rows.forEach(row => {
      const table_row = body.insertRow();
      row.forEach(value => { table_row.insertCell().textContent = value; });
    });
    return table;
  }

  function create_section({ class_name = '', title, note, chart, table }) {
    const section = create_element('section', `stats-section ${class_name}`.trim());
    section.appendChild(create_element('h3', 'stats-section-title', title));
    const chart_body = create_element('div', 'stats-chart-body');
    chart_body.appendChild(chart);
    section.appendChild(chart_body);
    if (table) {
      const table_body = create_element('div', 'stats-table-body');
      table_body.appendChild(create_table(table));
      section.appendChild(table_body);
    }
    if (note) section.appendChild(create_element('p', 'stats-note', note));
    return section;
  }

  function create_figure(value, label, class_name = '') {
    const figure = create_element('div', `stats-figure ${class_name}`.trim());
    const value_element = create_element('span', 'stats-figure-value', value);
    figure.append(value_element, create_element('span', 'stats-figure-label', label));
    if (class_name === 'is-overdue') value_element.insertAdjacentHTML('afterbegin', WARNING_ICON);
    return figure;
  }

  function create_summary(entries, has_done_column) {
    const open_entries = entries.filter(entry => !entry.is_done);
    const done_count = entries.length - open_entries.length;
    const count_matching = (filter) => open_entries.filter(entry => window.due_dates.matches_filter(entry.task, false, filter)).length;
    const overdue_count = count_matching('overdue');

    const summary = create_element('div', 'stats-summary');
    const figures = create_element('div', 'stats-figures');
    figures.appendChild(create_figure(String(open_entries.length), translate('stats.openTasks'), 'is-main'));
    if (has_done_column) {
      figures.appendChild(create_figure(`${get_percent(done_count, entries.length)}%`, translate('stats.completed', { count: done_count })));
    }
    figures.append(
      create_figure(String(overdue_count), translate('stats.overdueTasks'), overdue_count > 0 ? 'is-overdue' : ''),
      create_figure(String(count_matching('week')), translate('stats.dueInWeek'))
    );
    summary.appendChild(figures);
    return summary;
  }

  function create_table_toggle(view) {
    const button = create_element('button', 'secondary-btn stats-table-toggle');
    button.type = 'button';
    const render = () => {
      view.classList.toggle('is-table-visible', is_table_visible);
      button.textContent = translate(is_table_visible ? 'stats.showCharts' : 'stats.showTables');
    };
    button.onclick = () => {
      is_table_visible = !is_table_visible;
      render();
    };
    render();
    return button;
  }

  function get_timeline_slots(entries) {
    const today = window.due_dates.get_today_key();
    const days = Array.from({ length: TIMELINE_DAY_COUNT }, (unused, index) => {
      const date_key = window.due_dates.add_days(today, index);
      return {
        class_name: index === 0 ? 'is-today' : '',
        label: index === 0 ? translate('due.today') : window.due_dates.format_date(date_key, { weekday: 'short' }),
        day_number: window.due_dates.format_date(date_key, { day: 'numeric' }),
        name: window.due_dates.format_date(date_key, { weekday: 'long', day: 'numeric', month: 'long' }),
        entries: []
      };
    });
    const overdue = { class_name: 'is-overdue', label: translate('stats.overdue'), day_number: '', name: translate('stats.overdue'), entries: [] };
    const later = { class_name: 'is-later', label: translate('stats.later'), day_number: '', name: translate('stats.later'), entries: [] };
    entries.forEach(entry => {
      const day_distance = window.due_dates.get_day_distance(window.due_dates.get_due_date(entry.task));
      const slot = day_distance < 0 ? overdue : days[day_distance] || later;
      slot.entries.push(entry);
    });
    return [overdue, ...days, later];
  }

  function create_timeline(slots, { attach_tooltip, on_open_task }) {
    const largest_count = Math.max(...slots.map(slot => slot.entries.length));
    const unit_height = Math.min(MAX_BLOCK_HEIGHT, TIMELINE_HEIGHT / largest_count);
    const block_gap = unit_height > BLOCK_GAP * 2 ? BLOCK_GAP : 0;
    const timeline = create_element('div', 'stats-timeline');

    slots.forEach(slot => {
      const column = create_element('div', `timeline-slot ${slot.class_name}`.trim());
      const pile = create_element('div', 'timeline-pile');
      pile.style.height = `${largest_count * unit_height + TIMELINE_COUNT_HEIGHT}px`;
      pile.style.gap = `${block_gap}px`;
      if (slot.entries.length > 0) pile.appendChild(create_element('span', 'timeline-count', String(slot.entries.length)));
      slot.entries.forEach(({ task, column: task_column }) => {
        const block = create_element('button', 'timeline-block');
        block.type = 'button';
        block.style.height = `${unit_height - block_gap}px`;
        block.setAttribute('aria-label', `${task.text}, ${window.due_dates.format_short_date(task.due_date)}`);
        block.onclick = () => on_open_task(task.id);
        attach_tooltip(block, () => [task.text, window.due_dates.format_short_date(task.due_date), task_column.name]);
        pile.appendChild(block);
      });
      const label = create_element('div', 'timeline-label');
      label.appendChild(create_element('span', 'timeline-label-name', slot.label));
      if (slot.day_number) label.appendChild(create_element('span', '', slot.day_number));
      column.append(pile, label);
      timeline.appendChild(column);
    });
    return timeline;
  }

  function create_timeline_section(entries, context) {
    const open_entries = entries.filter(entry => !entry.is_done);
    const dated_entries = open_entries.filter(entry => window.due_dates.get_due_date(entry.task));
    const undated_count = open_entries.length - dated_entries.length;
    const title = translate('stats.timeline');
    if (dated_entries.length === 0) {
      return create_section({
        class_name: 'is-wide',
        title,
        chart: create_element('p', 'stats-empty', translate('stats.timelineEmpty'))
      });
    }

    const slots = get_timeline_slots(dated_entries);
    return create_section({
      class_name: 'is-wide',
      title,
      note: undated_count > 0 ? translate(undated_count === 1 ? 'stats.undatedOne' : 'stats.undatedMany', { count: undated_count }) : '',
      chart: create_timeline(slots, context),
      table: {
        headings: [translate('stats.date'), translate('stats.tasks')],
        rows: slots.filter(slot => slot.entries.length > 0).map(slot => [slot.name, slot.entries.length])
      }
    });
  }

  function create_priority_section(entries, attach_tooltip) {
    const open_entries = entries.filter(entry => !entry.is_done);
    const parts = PRIORITIES.map(priority => ({
      priority,
      name: translate(priority === 'none' ? 'stats.noPriority' : `priority.${priority}`),
      count: open_entries.filter(entry => (entry.task.priority || 'none') === priority).length
    }));
    const chart = create_element('div', 'priority-chart');
    const bar = create_element('div', 'priority-bar');
    const legend = create_element('ul', 'stats-key');
    parts.forEach(part => {
      const percent = get_percent(part.count, open_entries.length);
      if (part.count > 0) {
        const segment = create_element('div', `priority-segment is-${part.priority}`, percent >= 12 ? `${percent}%` : '');
        segment.style.flexGrow = part.count;
        segment.tabIndex = 0;
        segment.setAttribute('role', 'img');
        segment.setAttribute('aria-label', `${part.name}: ${format_task_count(part.count)}, ${percent}%`);
        attach_tooltip(segment, () => [format_task_count(part.count), `${part.name}, ${percent}%`]);
        bar.appendChild(segment);
      }
      const item = create_element('li', 'stats-key-item');
      item.append(create_element('span', `stats-swatch is-${part.priority}`), create_element('span', '', part.name), create_element('strong', '', String(part.count)));
      legend.appendChild(item);
    });
    if (open_entries.length === 0) bar.classList.add('is-empty');
    chart.append(bar, legend);
    return create_section({
      title: translate('stats.priorities'),
      chart,
      table: {
        headings: [translate('stats.priority'), translate('stats.tasks')],
        rows: parts.map(part => [part.name, part.count])
      }
    });
  }

  function get_creation_time(task) {
    const match = CREATION_TIME_PATTERN.exec(task.id);
    return match ? Number(match[1]) : null;
  }

  function get_weeks(entries) {
    const this_week = window.due_dates.get_week_start(window.due_dates.get_today_key());
    const weeks = Array.from({ length: WEEK_COUNT }, (unused, index) => {
      const start = window.due_dates.add_days(this_week, (index - WEEK_COUNT + 1) * 7);
      return { start, added: 0, completed: 0 };
    });
    const count_event = (timestamp, series) => {
      if (!timestamp) return;
      const start = window.due_dates.get_week_start(window.due_dates.to_date_key(new Date(timestamp)));
      const week = weeks.find(candidate => candidate.start === start);
      if (week) week[series] += 1;
    };
    entries.forEach(({ task, is_done }) => {
      count_event(get_creation_time(task), 'added');
      if (is_done) count_event(task.completed_at, 'completed');
    });
    return weeks;
  }

  function get_axis_maximum(largest_value) {
    const steps = [2, 4, 6, 10, 20, 30, 40, 60, 80, 100];
    return steps.find(step => step >= largest_value) || Math.ceil(largest_value / 100) * 100;
  }

  function create_weekly_chart(weeks, series, attach_tooltip) {
    const axis_maximum = get_axis_maximum(Math.max(...weeks.flatMap(week => series.map(item => week[item.key]))));
    const chart = create_element('div', 'weekly-chart');
    const plot = create_element('div', 'weekly-plot');
    [axis_maximum, axis_maximum / 2, 0].forEach(tick => {
      const line = create_element('div', 'weekly-tick');
      line.style.bottom = `${(tick / axis_maximum) * 100}%`;
      line.appendChild(create_element('span', '', String(tick)));
      plot.appendChild(line);
    });
    const groups = create_element('div', 'weekly-groups');
    const labels = create_element('div', 'weekly-labels');
    weeks.forEach((week, index) => {
      const group = create_element('div', 'weekly-group');
      const week_name = translate('stats.weekOf', { date: window.due_dates.format_short_date(week.start) });
      const readings = series.map(item => `${item.name}: ${week[item.key]}`);
      group.tabIndex = 0;
      group.setAttribute('role', 'img');
      group.setAttribute('aria-label', [week_name, ...readings].join(', '));
      attach_tooltip(group, () => [week_name, ...readings]);
      series.forEach(item => {
        const bar = create_element('div', `weekly-bar is-${item.key}`);
        bar.style.height = `${(week[item.key] / axis_maximum) * 100}%`;
        group.appendChild(bar);
      });
      groups.appendChild(group);
      labels.appendChild(create_element('span', index % 2 === 1 ? '' : 'is-optional', window.due_dates.format_short_date(week.start)));
    });
    plot.appendChild(groups);
    chart.append(plot, labels);
    return chart;
  }

  function create_weekly_section(entries, has_done_column, attach_tooltip) {
    const weeks = get_weeks(entries);
    const series = [{ key: 'added', name: translate('stats.added') }];
    if (has_done_column) series.push({ key: 'completed', name: translate('stats.finished') });
    const chart = create_element('div');
    if (series.length > 1) {
      const legend = create_element('ul', 'stats-key');
      series.forEach(item => {
        const legend_item = create_element('li', 'stats-key-item');
        legend_item.append(create_element('span', `stats-swatch is-${item.key}`), create_element('span', '', item.name));
        legend.appendChild(legend_item);
      });
      chart.appendChild(legend);
    }
    chart.appendChild(create_weekly_chart(weeks, series, attach_tooltip));
    return create_section({
      title: translate(has_done_column ? 'stats.weeklyBoth' : 'stats.weeklyAdded'),
      note: has_done_column ? '' : translate('stats.doneHint'),
      chart,
      table: {
        headings: [translate('stats.week'), ...series.map(item => item.name)],
        rows: weeks.map(week => [window.due_dates.format_short_date(week.start), ...series.map(item => week[item.key])])
      }
    });
  }

  function create_workload_section(entries, attach_tooltip) {
    const counts = new Map();
    entries.filter(entry => !entry.is_done).forEach(({ task }) => {
      const assignee = task.assignedTo || 'none';
      counts.set(assignee, (counts.get(assignee) || 0) + 1);
    });
    const people = [...counts]
      .map(([assignee, count]) => ({ name: assignee === 'none' ? translate('stats.unassigned') : assignee, is_unassigned: assignee === 'none', count }))
      .sort((first, second) => first.is_unassigned - second.is_unassigned || second.count - first.count);
    const title = translate('stats.workload');
    if (people.length === 0) return create_section({ title, chart: create_element('p', 'stats-empty', translate('stats.noOpenTasks')) });

    const largest_count = Math.max(...people.map(person => person.count));
    const chart = create_element('div', 'workload-chart');
    people.forEach(person => {
      const row = create_element('div', 'workload-row');
      const track = create_element('div', 'workload-track');
      const bar = create_element('div', `workload-bar${person.is_unassigned ? ' is-unassigned' : ''}`);
      bar.style.width = `${(person.count / largest_count) * 100}%`;
      track.append(bar, create_element('span', 'workload-count', String(person.count)));
      const name = create_element('span', 'workload-name', person.name);
      row.append(name, track);
      attach_tooltip(row, () => [format_task_count(person.count), person.name]);
      chart.appendChild(row);
    });
    return create_section({
      title,
      chart,
      table: { headings: [translate('stats.person'), translate('stats.tasks')], rows: people.map(person => [person.name, person.count]) }
    });
  }

  function create_view(board, categories_chart, on_open_task) {
    const entries = get_board_tasks(board);
    const has_done_column = board.columns.some(column => column.is_done);
    const view = create_element('div', 'board-stats-view');
    const attach_tooltip = create_tooltip(view);
    const summary = create_summary(entries, has_done_column);
    summary.appendChild(create_table_toggle(view));

    view.append(
      summary,
      create_timeline_section(entries, { attach_tooltip, on_open_task }),
      create_section({
        title: translate('stats.categories'),
        chart: categories_chart,
        table: {
          headings: [translate('stats.category'), translate('stats.tasks')],
          rows: board.columns.map(column => [column.name, column.tasks.length])
        }
      }),
      create_priority_section(entries, attach_tooltip),
      create_weekly_section(entries, has_done_column, attach_tooltip)
    );
    if (board.hasCollaborators || board.isShared) view.appendChild(create_workload_section(entries, attach_tooltip));
    return view;
  }

  return { create_view };
}

window.board_stats = create_board_stats();
