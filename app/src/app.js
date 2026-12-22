// DOM Elements
let statsOpen = false;
const boardList = document.getElementById('board-list');
const columnsContainer = document.getElementById('columns-container');
const activeBoardTitle = document.getElementById('active-board-title');
const boardView = document.getElementById('board-view');
const settingsView = document.getElementById('settings-view');
const homeView = document.getElementById('home-view');
const homeNavBtn = document.getElementById('home-nav-btn');

// Auth Elements
const authScreen = document.getElementById('auth-screen');
const formLogin = document.getElementById('form-login');
const formRegister = document.getElementById('form-register');
const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const btnLogin = document.getElementById('btn-login');
const btnRegister = document.getElementById('btn-register');

// Modals
const modalOverlay = document.getElementById('modal-overlay');
const modalTitle = document.getElementById('modal-title');
const modalInput = document.getElementById('modal-input');
const modalSaveBtn = document.getElementById('modal-save-btn');
const modalCancelBtn = document.getElementById('modal-cancel-btn');

const confirmOverlay = document.getElementById('confirm-overlay');
const confirmTitle = document.getElementById('confirm-title');
const confirmMessage = document.getElementById('confirm-message');
const confirmYesBtn = document.getElementById('confirm-yes-btn');
const confirmCancelBtn = document.getElementById('confirm-cancel-btn');

// Buttons
const addBoardBtn = document.getElementById('add-board-btn');
const addFolderBtn = document.getElementById('add-folder-btn');
const addColumnBtn = document.getElementById('add-column-btn');
const boardSearchContainer = document.getElementById('board-search-container');
const boardSearchInput = document.getElementById('board-search-input');
const statsBtn = document.getElementById('stats-btn');
const collaboratorsBtn = document.getElementById('collaborators-btn');
const editBoardTitleBtn = document.getElementById('edit-board-title-btn');
const settingsBtn = document.getElementById('settings-btn');

// Inline Edit Elements
const boardTitleDisplay = document.getElementById('board-title-display');
const boardTitleEdit = document.getElementById('board-title-edit');
const boardTitleInput = document.getElementById('board-title-input');
const saveBoardTitleBtn = document.getElementById('save-board-title-btn');
const cancelBoardTitleBtn = document.getElementById('cancel-board-title-btn');

let modalAction = null; // To keep track of what the modal is saving
let currentActionContext = null; // Store ID context for modal
let draggedTask = null; // Reference to currently dragged task
let draggedColumn = null; // Reference to currently dragged column
let activeBoardCollaborators = [];
let currentPriorityFilter = 'all';
let currentAssigneeFilter = 'all';
let current_due_filter = 'all';

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escape_html(value) {
  return String(value).replace(/[&<>"']/g, character => HTML_ENTITIES[character]);
}

function get_error_text(err, fallback_key) {
  const message = (err && err.message) || '';
  const translation_key = `serverError.${/^server error/i.test(message) ? 'Server error' : message}`;
  const translated = window.i18n.t(translation_key, { minutes: err && err.retry_minutes });
  if (translated !== translation_key) return translated;
  return message || window.i18n.t(fallback_key);
}

function set_page_title(translation_key) {
  activeBoardTitle.dataset.i18n = translation_key;
  activeBoardTitle.textContent = window.i18n.t(translation_key);
}

function set_dropdown_label(label, option) {
  label.textContent = option.textContent;
  label.dataset.i18n = option.dataset.i18n;
}

function get_background_tone(background) {
  const option = [...document.querySelectorAll('.bg-option')].find(bg_option => bg_option.dataset.bg === background);
  return (option && option.dataset.tone) || '';
}

function is_user_editing() {
  const editor_selector = [
    '.inline-new-task',
    '.inline-new-column',
    '.inline-join-board',
    '.inline-new-board',
    '.inline-new-folder',
    '.inline-rename-input',
    '.task-card.editing',
    '.dragging'
  ].join(', ');
  return document.querySelector(editor_selector) !== null || !boardTitleEdit.classList.contains('hidden');
}

function capture_board_view() {
  return {
    query: boardSearchInput.value,
    priority_filter: currentPriorityFilter,
    assignee_filter: currentAssigneeFilter,
    due_filter: current_due_filter,
    is_filter_open: !document.getElementById('board-filter-popup').classList.contains('hidden'),
    scroll_left: boardView.scrollLeft,
    scroll_top: boardView.scrollTop
  };
}

function restore_board_view(view) {
  boardSearchInput.value = view.query;
  currentPriorityFilter = view.priority_filter;
  currentAssigneeFilter = view.assignee_filter;
  current_due_filter = view.due_filter;
  renderSearchFilters();
  document.getElementById('board-filter-popup').classList.toggle('hidden', !view.is_filter_open);
  applyBoardSearchAndFilter();
  boardView.scrollLeft = view.scroll_left;
  boardView.scrollTop = view.scroll_top;
}

function render_synced_view() {
  window._pendingSync = false;
  renderBoards();
  if (!settingsView.classList.contains('hidden')) return;
  const was_stats_open = statsOpen;
  const view = capture_board_view();
  renderActiveBoard();
  if (!store.getActiveBoard()) return;
  if (was_stats_open) {
    statsBtn.onclick();
  } else {
    restore_board_view(view);
  }
}

function flush_pending_sync() {
  if (window._pendingSync && !is_user_editing()) render_synced_view();
}

document.addEventListener('dragend', (e) => {
  const is_cancelled_task_drag = e.target.classList?.contains('task-card') && e.dataTransfer.dropEffect === 'none';
  if (is_cancelled_task_drag) {
    render_synced_view();
  } else {
    flush_pending_sync();
  }
});

function updateSidebarProfile() {
  const sidebarUsername = document.getElementById('sidebar-username');
  const sidebarAvatar = document.getElementById('sidebar-avatar');
  
  try {
    const userStr = localStorage.getItem('sydex_user');
    if (userStr) {
      const user = JSON.parse(userStr);
      if (user && user.username) {
        sidebarUsername.textContent = user.username;
        if (user.avatar) {
          sidebarAvatar.textContent = '';
          sidebarAvatar.style.backgroundImage = `url(${user.avatar})`;
        } else {
          sidebarAvatar.textContent = user.username.charAt(0).toUpperCase();
          sidebarAvatar.style.backgroundImage = 'none';
        }
      }
    }
  } catch(e) {
    console.error('Failed to parse sydex_user', e);
  }
}

async function loadActiveBoardCollaborators() {
  const board = store.getActiveBoard();
  if (board && (board.hasCollaborators || board.isShared)) {
    try {
      const data = await window.api.getCollaborators(board.id);
      activeBoardCollaborators = data.collaborators || [];
      renderSearchFilters();
    } catch (err) {
      console.error('Failed to load active board collaborators', err);
      activeBoardCollaborators = [];
    }
  } else {
    activeBoardCollaborators = [];
  }
}

function createSearchFilterDropdown(options, defaultValue, onChange) {
  const container = document.createElement('div');
  container.className = 'custom-dropdown';
  container.style.width = '120px';
  container.style.marginLeft = '6px';

  const selectedDiv = document.createElement('div');
  selectedDiv.className = 'dropdown-selected';
  selectedDiv.style.cssText = 'padding: 6px 10px; border-radius: 6px; font-size: 12px; background: rgba(var(--overlay-rgb), 0.05); border: 1px solid rgba(var(--overlay-rgb), 0.1); color: var(--text-main); height: 30px; display: flex; align-items: center; justify-content: space-between;';

  const selectedSpan = document.createElement('span');
  selectedSpan.style.cssText = 'overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 90px;';
  selectedDiv.appendChild(selectedSpan);

  // SVG arrow
  selectedDiv.insertAdjacentHTML('beforeend', `
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left: 4px; flex-shrink: 0;">
      <polyline points="6 9 12 15 18 9"></polyline>
    </svg>
  `);

  const optionsDiv = document.createElement('div');
  optionsDiv.className = 'dropdown-options';
  optionsDiv.style.cssText = 'top: calc(100% + 4px); min-width: 120px; max-height: 200px; overflow-y: auto; z-index: 1001;';

  let selectedValue = defaultValue;

  const updateSelectedDisplay = (val) => {
    const item = options.find(p => p.value === val);
    selectedSpan.textContent = item ? item.label : val;
    
    Array.from(optionsDiv.children).forEach(opt => {
      opt.classList.toggle('active', opt.dataset.value === val);
    });
  };

  options.forEach(p => {
    const opt = document.createElement('div');
    opt.className = 'dropdown-option';
    opt.dataset.value = p.value;
    opt.textContent = p.label;
    opt.style.cssText = 'padding: 6px 8px; font-size: 11px;';
    opt.onclick = (e) => {
      e.stopPropagation();
      selectedValue = p.value;
      updateSelectedDisplay(p.value);
      container.classList.remove('open');
      if (onChange) onChange(p.value);
    };
    optionsDiv.appendChild(opt);
  });

  updateSelectedDisplay(selectedValue);

  selectedDiv.onclick = (e) => {
    e.stopPropagation();
    
    document.querySelectorAll('.custom-dropdown.open').forEach(d => {
      if (d !== container) {
        d.classList.remove('open');
      }
    });

    container.classList.toggle('open');
  };

  const clickOutsideHandler = (e) => {
    if (!document.body.contains(container)) {
      document.removeEventListener('click', clickOutsideHandler);
      return;
    }
    if (!container.contains(e.target)) {
      container.classList.remove('open');
    }
  };
  document.addEventListener('click', clickOutsideHandler);

  container.appendChild(selectedDiv);
  container.appendChild(optionsDiv);

  Object.defineProperty(container, 'value', {
    get: () => selectedValue,
    set: (val) => {
      selectedValue = val;
      updateSelectedDisplay(val);
    },
    configurable: true
  });

  return container;
}

function renderSearchFilters() {
  const container = document.getElementById('board-search-container');
  const popup = document.getElementById('board-filter-popup');
  if (!container || !popup) return;

  popup.innerHTML = '';

  const priorityItem = document.createElement('div');
  priorityItem.className = 'filter-popup-item';
  priorityItem.style.cssText = 'display: flex; flex-direction: column; gap: 4px;';

  const priorityLabel = document.createElement('span');
  priorityLabel.textContent = window.i18n ? window.i18n.t('priority.label') : 'Priority:';
  priorityLabel.style.cssText = 'font-size: 11px; color: var(--text-muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;';
  priorityItem.appendChild(priorityLabel);

  const priorities = [
    { value: 'all', label: window.i18n ? window.i18n.t('filter.allPriorities') : 'All Priorities' },
    { value: 'none', label: window.i18n ? window.i18n.t('priority.none') : 'None' },
    { value: 'low', label: window.i18n ? window.i18n.t('priority.low') : 'Low' },
    { value: 'medium', label: window.i18n ? window.i18n.t('priority.medium') : 'Medium' },
    { value: 'urgent', label: window.i18n ? window.i18n.t('priority.urgent') : 'Urgent' }
  ];

  const priorityDropdown = createSearchFilterDropdown(priorities, currentPriorityFilter, (val) => {
    currentPriorityFilter = val;
    applyBoardSearchAndFilter();
  });
  priorityDropdown.style.width = '100%';
  priorityDropdown.style.marginLeft = '0';
  priorityItem.appendChild(priorityDropdown);
  popup.appendChild(priorityItem);

  const due_item = document.createElement('div');
  due_item.className = 'filter-popup-item';
  due_item.style.cssText = priorityItem.style.cssText;
  const due_label = document.createElement('span');
  due_label.textContent = window.i18n.t('due.label');
  due_label.style.cssText = priorityLabel.style.cssText;
  const due_dropdown = createSearchFilterDropdown(window.due_dates.get_filter_options(), current_due_filter, (filter) => {
    current_due_filter = filter;
    applyBoardSearchAndFilter();
  });
  due_dropdown.style.width = '100%';
  due_dropdown.style.marginLeft = '0';
  due_item.append(due_label, due_dropdown);
  popup.appendChild(due_item);

  const board = store.getActiveBoard();
  if (board && (board.hasCollaborators || board.isShared)) {
    const assigneeItem = document.createElement('div');
    assigneeItem.className = 'filter-popup-item';
    assigneeItem.style.cssText = 'display: flex; flex-direction: column; gap: 4px;';

    const assigneeLabel = document.createElement('span');
    assigneeLabel.textContent = window.i18n ? window.i18n.t('assignee.label') : 'Assignee:';
    assigneeLabel.style.cssText = 'font-size: 11px; color: var(--text-muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;';
    assigneeItem.appendChild(assigneeLabel);

    const assignees = [
      { value: 'all', label: window.i18n ? window.i18n.t('filter.allAssignees') : 'All Assignees' },
      { value: 'none', label: window.i18n ? window.i18n.t('priority.none') : 'None' }
    ];

    activeBoardCollaborators.forEach(c => {
      if (c.username && !assignees.some(o => o.value === c.username)) {
        assignees.push({ value: c.username, label: c.username });
      }
    });

    if (currentAssigneeFilter && currentAssigneeFilter !== 'all' && currentAssigneeFilter !== 'none' && !assignees.some(o => o.value === currentAssigneeFilter)) {
      assignees.push({ value: currentAssigneeFilter, label: currentAssigneeFilter });
    }

    const assigneeDropdown = createSearchFilterDropdown(assignees, currentAssigneeFilter, (val) => {
      currentAssigneeFilter = val;
      applyBoardSearchAndFilter();
    });
    assigneeDropdown.style.width = '100%';
    assigneeDropdown.style.marginLeft = '0';
    assigneeItem.appendChild(assigneeDropdown);
    popup.appendChild(assigneeItem);
  }

  const filterBtn = document.getElementById('board-filter-btn');
  if (filterBtn) {
    const isActive = (currentPriorityFilter !== 'all') || (currentAssigneeFilter !== 'all') || (current_due_filter !== 'all');
    filterBtn.style.color = isActive ? 'var(--primary-color)' : 'var(--text-muted)';
    filterBtn.style.background = isActive ? 'rgba(var(--overlay-rgb), 0.1)' : '';
    filterBtn.style.borderColor = isActive ? 'rgba(var(--overlay-rgb), 0.2)' : 'transparent';
  }
}

function normalize_search_text(text) {
  return text.toLocaleLowerCase('tr').replace(/ı/g, 'i');
}

function applyBoardSearchAndFilter() {
  const query = boardSearchInput ? normalize_search_text(boardSearchInput.value).trim() : '';
  const tasks = document.querySelectorAll('.task-card:not(.inline-new-task)');
  
  tasks.forEach(taskEl => {
    const taskId = taskEl.dataset.id;
    const columnId = taskEl.dataset.columnId;
    
    const board = store.getActiveBoard();
    let task = null;
    let is_done = false;
    if (board) {
      const col = board.columns.find(c => c.id === columnId);
      if (col) {
        task = col.tasks.find(t => t.id === taskId);
        is_done = Boolean(col.is_done);
      }
    }
    
    if (!task) return;

    const textMatches = normalize_search_text(task.text).includes(query);
    const taskPriority = task.priority || 'none';
    const priorityMatches = (currentPriorityFilter === 'all') || (taskPriority === currentPriorityFilter);
    const taskAssignee = task.assignedTo || 'none';
    const assigneeMatches = (currentAssigneeFilter === 'all') || (taskAssignee === currentAssigneeFilter);

    const due_matches = window.due_dates.matches_filter(task, is_done, current_due_filter);

    if (textMatches && priorityMatches && assigneeMatches && due_matches) {
      taskEl.style.display = '';
    } else {
      taskEl.style.display = 'none';
    }
  });
}

function updateHomeGreeting(forceWelcomeBack = false) {
  const greetingTitle = document.getElementById('home-greeting-title');
  if (!greetingTitle) return;

  let username = 'User';
  try {
    const userStr = localStorage.getItem('sydex_user');
    if (userStr) {
      const user = JSON.parse(userStr);
      if (user && user.username) {
        username = user.username;
      }
    }
  } catch(e) {
    // Ignore parse error
  }

  let greeting = window.i18n ? window.i18n.t('greeting.goodEvening') : 'Good evening';
  if (forceWelcomeBack) {
    greeting = window.i18n ? window.i18n.t('greeting.welcomeBack') : 'Welcome Back!';
  } else {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) {
      greeting = window.i18n ? window.i18n.t('greeting.goodMorning') : 'Good morning';
    } else if (hour >= 12 && hour < 18) {
      greeting = window.i18n ? window.i18n.t('greeting.goodAfternoon') : 'Good afternoon';
    }
  }

  // If greeting is Welcome Back!, we don't need a comma. So we format differently.
  if (forceWelcomeBack) {
    greetingTitle.textContent = `${greeting} ${username}`;
  } else {
    greetingTitle.textContent = `${greeting}, ${username}`;
  }
}

// Avatar Crop Logic
const avatar_input = document.getElementById('avatar-upload-input');
const sidebar_avatar = document.getElementById('sidebar-avatar');
const avatar_wrapper = document.getElementById('avatar-wrapper');
const app_container = document.querySelector('.app-container');

const crop_overlay = document.getElementById('crop-overlay');
const crop_modal = document.getElementById('crop-modal');
const crop_hint = document.getElementById('crop-hint');
const crop_close_btn = document.getElementById('crop-close-btn');
const crop_container = document.getElementById('crop-container');
const crop_image = document.getElementById('crop-image');
const crop_mask = document.getElementById('crop-mask');
const crop_current = document.getElementById('crop-current');
const crop_zoom_slider = document.getElementById('crop-zoom-slider');
const crop_zoom_out_btn = document.getElementById('crop-zoom-out-btn');
const crop_zoom_in_btn = document.getElementById('crop-zoom-in-btn');
const crop_rotate_btn = document.getElementById('crop-rotate-btn');
const crop_preview_image = document.getElementById('crop-preview-image');
const crop_preview_name = document.getElementById('crop-preview-name');
const crop_remove_btn = document.getElementById('crop-remove-btn');
const crop_choose_btn = document.getElementById('crop-choose-btn');
const crop_choose_another_btn = document.getElementById('crop-choose-another-btn');
const crop_save_btn = document.getElementById('crop-save-btn');

const CROP_FRAME_SIZE = 240;
const CROP_PREVIEW_SIZE = 32;
const CROP_EXPORT_SIZE = 300;
const CROP_MAX_ZOOM = 4;
const CROP_ZOOM_STEP = 1.25;
const CROP_MOVE_STEP = 8;
const CROP_OVERDRAG_RATIO = 0.3;
const CROP_ARROW_DIRECTIONS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
};

let crop_state = { zoom: 1, min_scale: 1, angle: 0, pan_x: 0, pan_y: 0 };
let crop_drag = null;

function get_saved_user() {
  try {
    return JSON.parse(localStorage.getItem('sydex_user')) || {};
  } catch (err) {
    return {};
  }
}

function set_translated_text(element, translation_key) {
  element.dataset.i18n = translation_key;
  element.textContent = window.i18n.t(translation_key);
}

function clamp_number(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function get_crop_limits() {
  const scale = crop_state.min_scale * crop_state.zoom;
  const is_sideways = crop_state.angle % 180 !== 0;
  const width = (is_sideways ? crop_image.naturalHeight : crop_image.naturalWidth) * scale;
  const height = (is_sideways ? crop_image.naturalWidth : crop_image.naturalHeight) * scale;
  return {
    x: Math.max(0, (width - CROP_FRAME_SIZE) / 2),
    y: Math.max(0, (height - CROP_FRAME_SIZE) / 2)
  };
}

function get_overdrag_position(position, limit) {
  const allowed_position = clamp_number(position, -limit, limit);
  return allowed_position + (position - allowed_position) * CROP_OVERDRAG_RATIO;
}

function render_crop({ is_settling = false } = {}) {
  const limits = get_crop_limits();
  const visible_x = get_overdrag_position(crop_state.pan_x, limits.x);
  const visible_y = get_overdrag_position(crop_state.pan_y, limits.y);
  const scale = crop_state.min_scale * crop_state.zoom;
  const placement = `translate(${visible_x}px, ${visible_y}px) rotate(${crop_state.angle}deg) scale(${scale})`;
  const zoom_percent = Math.log(crop_state.zoom) / Math.log(CROP_MAX_ZOOM) * 100;

  crop_modal.classList.toggle('is-settling', is_settling);
  crop_image.style.transform = `translate(-50%, -50%) ${placement}`;
  crop_preview_image.style.transform = `translate(-50%, -50%) scale(${CROP_PREVIEW_SIZE / CROP_FRAME_SIZE}) ${placement}`;
  crop_zoom_slider.value = zoom_percent;
  crop_zoom_slider.style.setProperty('--zoom-percent', `${zoom_percent}%`);
  crop_zoom_out_btn.disabled = crop_state.zoom <= 1;
  crop_zoom_in_btn.disabled = crop_state.zoom >= CROP_MAX_ZOOM;
}

function move_crop(pan_x, pan_y, options) {
  const limits = get_crop_limits();
  crop_state.pan_x = clamp_number(pan_x, -limits.x, limits.x);
  crop_state.pan_y = clamp_number(pan_y, -limits.y, limits.y);
  render_crop(options);
}

function zoom_crop(zoom, { anchor_x = 0, anchor_y = 0, is_settling = false } = {}) {
  const new_zoom = clamp_number(zoom, 1, CROP_MAX_ZOOM);
  const zoom_ratio = new_zoom / crop_state.zoom;
  crop_state.zoom = new_zoom;
  move_crop(
    anchor_x - (anchor_x - crop_state.pan_x) * zoom_ratio,
    anchor_y - (anchor_y - crop_state.pan_y) * zoom_ratio,
    { is_settling }
  );
}

function rotate_crop() {
  crop_state.angle += 90;
  move_crop(-crop_state.pan_y, crop_state.pan_x, { is_settling: true });
}

if (avatar_wrapper && avatar_input && crop_overlay) {
  const is_crop_open = () => !crop_overlay.classList.contains('hidden');
  const is_editing_photo = () => crop_modal.dataset.mode === 'editing';

  const show_crop_hint = (translation_key, is_error = false) => {
    set_translated_text(crop_hint, translation_key);
    crop_hint.classList.toggle('is-error', is_error);
  };

  const show_crop_mode = (mode) => {
    crop_modal.dataset.mode = mode;
    crop_container.tabIndex = mode === 'editing' ? 0 : -1;
    show_crop_hint(mode === 'editing' ? 'crop.adjust_hint' : 'crop.choose_hint');
  };

  const show_crop_error = () => show_crop_hint('crop.unreadable', true);

  const open_crop = () => {
    const user = get_saved_user();
    const username = user.username || '';
    crop_current.textContent = user.avatar ? '' : username.charAt(0).toUpperCase();
    crop_current.style.backgroundImage = user.avatar ? `url(${user.avatar})` : 'none';
    crop_remove_btn.classList.toggle('hidden', !user.avatar);
    crop_preview_name.textContent = username;
    show_crop_mode('current');
    app_container.inert = true;
    crop_overlay.classList.remove('hidden');
    crop_choose_btn.focus();
  };

  const choose_photo = () => avatar_input.click();

  const load_photo = (file) => {
    if (!file || crop_modal.inert) return;
    if (!file.type.startsWith('image/')) {
      show_crop_error();
      return;
    }

    const reader = new FileReader();
    reader.onerror = show_crop_error;
    reader.onload = (reader_event) => {
      crop_image.onerror = () => {
        show_crop_mode('current');
        show_crop_error();
        crop_choose_btn.focus();
      };
      crop_image.onload = () => {
        // Reset state
        crop_drag = null;
        crop_state = { zoom: 1, min_scale: 1, angle: 0, pan_x: 0, pan_y: 0 };

        // Min scale ensures image completely covers the 240x240 mask
        crop_state.min_scale = CROP_FRAME_SIZE / Math.min(crop_image.naturalWidth, crop_image.naturalHeight);

        render_crop();
        show_crop_mode('editing');
        crop_container.focus();
      };
      crop_image.src = reader_event.target.result;
      crop_preview_image.src = reader_event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const accept_dropped_photo = (drop_area, on_drop) => {
    const has_files = (e) => e.dataTransfer.types.includes('Files');
    drop_area.addEventListener('dragover', (e) => {
      if (!has_files(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      drop_area.classList.add('is-drop-target');
    });
    drop_area.addEventListener('dragleave', (e) => {
      if (!drop_area.contains(e.relatedTarget)) drop_area.classList.remove('is-drop-target');
    });
    drop_area.addEventListener('drop', (e) => {
      if (!has_files(e)) return;
      e.preventDefault();
      drop_area.classList.remove('is-drop-target');
      on_drop(e.dataTransfer.files[0]);
    });
  };

  avatar_wrapper.addEventListener('click', open_crop);
  crop_current.addEventListener('click', choose_photo);
  crop_choose_btn.addEventListener('click', choose_photo);
  crop_choose_another_btn.addEventListener('click', choose_photo);

  avatar_input.addEventListener('change', () => {
    load_photo(avatar_input.files[0]);
    avatar_input.value = ''; // Reset input
  });

  accept_dropped_photo(crop_overlay, load_photo);
  accept_dropped_photo(avatar_wrapper, (file) => {
    open_crop();
    load_photo(file);
  });

  document.addEventListener('paste', (e) => {
    if (!is_crop_open() || !e.clipboardData.files.length) return;
    e.preventDefault();
    load_photo(e.clipboardData.files[0]);
  });

  // Dragging logic
  crop_container.addEventListener('dragstart', (e) => {
    e.preventDefault(); // prevent native image dragging
  });

  crop_container.addEventListener('pointerdown', (e) => {
    if (!is_editing_photo() || e.button !== 0) return;
    crop_container.setPointerCapture(e.pointerId);
    crop_drag = { start_x: e.clientX - crop_state.pan_x, start_y: e.clientY - crop_state.pan_y };
    crop_modal.classList.add('is-dragging');
    show_crop_hint('crop.adjust_hint');
  });

  crop_container.addEventListener('pointermove', (e) => {
    if (!crop_drag) return;
    crop_state.pan_x = e.clientX - crop_drag.start_x;
    crop_state.pan_y = e.clientY - crop_drag.start_y;
    render_crop();
  });

  const end_crop_drag = () => {
    crop_modal.classList.remove('is-dragging');
    if (!crop_drag) return;
    crop_drag = null;
    move_crop(crop_state.pan_x, crop_state.pan_y, { is_settling: true });
  };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(event_name => {
    crop_container.addEventListener(event_name, end_crop_drag);
  });

  const get_crop_anchor = (e) => {
    const area = crop_container.getBoundingClientRect();
    return {
      anchor_x: e.clientX - area.left - area.width / 2,
      anchor_y: e.clientY - area.top - area.height / 2
    };
  };

  crop_container.addEventListener('wheel', (e) => {
    if (!is_editing_photo()) return;
    e.preventDefault();
    if (crop_drag) return;
    const wheel_speed = e.ctrlKey ? 0.01 : 0.0015;
    zoom_crop(crop_state.zoom * Math.exp(-e.deltaY * wheel_speed), get_crop_anchor(e));
  }, { passive: false });

  crop_container.addEventListener('dblclick', (e) => {
    if (!is_editing_photo()) return;
    const new_zoom = crop_state.zoom > 1 ? 1 : 2;
    zoom_crop(new_zoom, { ...get_crop_anchor(e), is_settling: true });
  });

  crop_container.addEventListener('keydown', (e) => {
    if (e.target !== crop_container || !is_editing_photo() || crop_drag) return;
    const direction = CROP_ARROW_DIRECTIONS[e.key];
    if (direction) {
      const distance = e.shiftKey ? CROP_MOVE_STEP * 4 : CROP_MOVE_STEP;
      move_crop(crop_state.pan_x + direction[0] * distance, crop_state.pan_y + direction[1] * distance);
    } else if (e.key === '+' || e.key === '=') {
      zoom_crop(crop_state.zoom * CROP_ZOOM_STEP, { is_settling: true });
    } else if (e.key === '-') {
      zoom_crop(crop_state.zoom / CROP_ZOOM_STEP, { is_settling: true });
    } else if (e.key === 'Enter') {
      crop_save_btn.click();
    } else {
      return;
    }
    e.preventDefault();
  });

  // Zoom slider
  crop_zoom_slider.addEventListener('input', () => {
    zoom_crop(CROP_MAX_ZOOM ** (crop_zoom_slider.value / 100));
  });
  crop_zoom_out_btn.addEventListener('click', () => zoom_crop(crop_state.zoom / CROP_ZOOM_STEP, { is_settling: true }));
  crop_zoom_in_btn.addEventListener('click', () => zoom_crop(crop_state.zoom * CROP_ZOOM_STEP, { is_settling: true }));
  crop_rotate_btn.addEventListener('click', rotate_crop);

  // Close/Cancel
  const close_crop = () => {
    if (!is_crop_open()) return;
    crop_overlay.classList.add('hidden');
    app_container.inert = false;
    avatar_wrapper.focus({ focusVisible: false });
  };
  const cancel_crop = () => {
    if (!crop_modal.inert) close_crop();
  };
  crop_close_btn.addEventListener('click', cancel_crop);
  crop_overlay.addEventListener('click', (e) => {
    if (e.target === crop_overlay && !is_editing_photo()) cancel_crop();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel_crop();
  });
  window.addEventListener('session_ended', close_crop);

  const send_avatar = async (avatar, failure_key) => {
    crop_modal.inert = true;
    try {
      await window.api.updateAvatar(avatar);
      return true;
    } catch (err) {
      console.error(err);
      notify(get_error_text(err, failure_key), 'error');
      return false;
    } finally {
      crop_modal.inert = false;
    }
  };

  const land_photo_in_sidebar = (photo) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      updateSidebarProfile();
      return;
    }
    const start = crop_mask.getBoundingClientRect();
    const end = sidebar_avatar.getBoundingClientRect();
    const flying_photo = document.createElement('div');
    flying_photo.className = 'crop-flying-photo';
    flying_photo.style.backgroundImage = `url(${photo})`;
    flying_photo.style.left = `${start.left}px`;
    flying_photo.style.top = `${start.top}px`;
    document.body.appendChild(flying_photo);

    const landing = flying_photo.animate([
      { transform: 'none' },
      { transform: `translate(${end.left - start.left}px, ${end.top - start.top}px) scale(${end.width / start.width})` }
    ], { duration: 420, easing: 'cubic-bezier(0.5, 0, 0.15, 1)', fill: 'forwards' });
    landing.onfinish = () => {
      updateSidebarProfile();
      flying_photo.remove();
    };
  };

  crop_remove_btn.addEventListener('click', async () => {
    const user = get_saved_user();
    if (!await send_avatar('', 'crop.remove_failed')) {
      crop_remove_btn.focus();
      return;
    }
    close_crop();
    updateSidebarProfile();
    notify(window.i18n.t('crop.removed'), 'warning', 5000, {
      text: window.i18n.t('notify.undo'),
      onClick: async () => {
        if (get_saved_user().id !== user.id) return;
        if (await send_avatar(user.avatar, 'crop.failed')) updateSidebarProfile();
      }
    });
  });

  // Save
  crop_save_btn.addEventListener('click', async () => {
    const canvas = document.createElement('canvas');
    canvas.width = CROP_EXPORT_SIZE;
    canvas.height = CROP_EXPORT_SIZE;
    const ctx = canvas.getContext('2d');
    const export_ratio = CROP_EXPORT_SIZE / CROP_FRAME_SIZE;
    const scale = crop_state.min_scale * crop_state.zoom;

    // Fill background black just in case
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, CROP_EXPORT_SIZE, CROP_EXPORT_SIZE);
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(CROP_EXPORT_SIZE / 2, CROP_EXPORT_SIZE / 2);
    ctx.scale(export_ratio, export_ratio);
    ctx.translate(crop_state.pan_x, crop_state.pan_y);
    ctx.rotate(crop_state.angle * Math.PI / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(crop_image, -crop_image.naturalWidth / 2, -crop_image.naturalHeight / 2);

    const photo = canvas.toDataURL('image/jpeg', 0.9);

    set_translated_text(crop_save_btn, 'crop.saving');
    const is_saved = await send_avatar(photo, 'crop.failed');
    set_translated_text(crop_save_btn, 'modal.save');
    if (!is_saved) {
      crop_save_btn.focus();
      return;
    }
    land_photo_in_sidebar(photo);
    close_crop();
  });
}

function open_reminded_board(board_id) {
  if (window.electronAPI && window.electronAPI.show_window) window.electronAPI.show_window();
  if (!store.get_board(board_id)) return;
  store.setActiveBoard(board_id);
  renderBoards();
  renderActiveBoard(true);
}

function check_due_reminders() {
  if (!window.api.token || !store.is_loaded()) return;
  window.due_dates.remind_once_a_day({
    boards: store.getBoards(),
    user: get_saved_user(),
    on_open: open_reminded_board
  });
}

async function init() {
  updateSidebarProfile();
  await window.connection_monitor.wait_until_online();
  await store.load();

  if (!window.api.token) {
    authScreen.classList.remove('hidden');
  } else {
    loadPermissions();
  }

  // Apply startup location preference
  const startupPref = localStorage.getItem('sydex-startup-location') || 'home';
  if (startupPref === 'home') {
    store.setActiveBoard(null);
  } else if (startupPref === 'last') {
    const lastBoardId = localStorage.getItem('sydex-last-board-id');
    if (lastBoardId && store.getBoards().find(b => b.id === lastBoardId)) {
      store.setActiveBoard(lastBoardId);
    } else {
      store.setActiveBoard(null);
    }
  }

  renderBoards();
  renderActiveBoard();

  // Save current board on window close for "Last Location" startup
  window.addEventListener('beforeunload', () => {
    const activeId = store.data.activeBoardId || '';
    localStorage.setItem('sydex-last-board-id', activeId);
  });

  // Real-time WebSocket sync for collaboration
  if (window.api) {
    window.api.connectSocket();

    // Track if a deferred sync is pending
    window._pendingSync = false;

    window.api.onBoardUpdated(async (data) => {
      // Use the board data pushed directly from the server (no re-fetch needed)
      const pushed_data = data.boardData;

      if (window.api.token) {
        // Check if user is actively editing something
        const is_editing = is_user_editing;

        // Always update the store data silently
        const is_synced = await store.sync_remote(pushed_data);
        if (!is_synced) return;

        if (is_editing()) {
          // Defer re-render until editing is done
          window._pendingSync = true;
        } else {
          render_synced_view();
        }
      }
    });
    window.api.on_comments_changed(window.task_panel.handle_remote_change);
  }

  check_due_reminders();
  window.due_dates.watch_day({
    on_tick: check_due_reminders,
    on_day_change: () => {
      if (!window.api.token) return;
      window._pendingSync = true;
      flush_pending_sync();
    }
  });

  // Loading Screen Logic
  const loadingScreen = document.getElementById('loading-screen');
  const progressBar = document.getElementById('loading-progress-bar');
  const statusText = document.getElementById('loading-status');
  
  if (loadingScreen && progressBar && statusText) {
    const startNormalLoading = () => {
      const statuses = [
        window.i18n.t('loading.core'),
        window.i18n.t('loading.boards'),
        window.i18n.t('loading.tasks'),
        window.i18n.t('loading.preferences'),
        window.i18n.t('loading.almostReady')
      ];
      
      progressBar.style.transition = 'none'; // Use JS for perfect smoothness
      
      const totalDuration = 3000; // 3 seconds total smooth loading
      let elapsed = 0;
      let lastTime = performance.now();
      let isFrozen = false;
      
      // Pick 3 random percentages to freeze at
      const freezePoints = [
        Math.random() * 20 + 20, // freeze somewhere between 20-40%
        Math.random() * 20 + 50, // freeze somewhere between 50-70%
        Math.random() * 10 + 85  // freeze somewhere between 85-95%
      ];
      
      function updateProgress(currentTime) {
        const deltaTime = currentTime - lastTime;
        lastTime = currentTime;
        
        if (!isFrozen) {
          elapsed += deltaTime;
        }
        
        let progress = (elapsed / totalDuration) * 100;
        if (progress >= 100) progress = 100;
        
        progressBar.style.width = `${progress}%`;
        const statusIndex = Math.floor((progress / 100) * statuses.length);
        statusText.textContent = statuses[Math.min(statusIndex, statuses.length - 1)];
        
        if (progress >= 100) {
          statusText.textContent = window.i18n.t('loading.welcome');
          setTimeout(() => {
            loadingScreen.style.opacity = '0';
            loadingScreen.style.visibility = 'hidden';
            setTimeout(() => {
              loadingScreen.remove();
            }, 500);
          }, 750);
          return;
        }
        
        // Trigger freeze if we cross a freeze point
        if (freezePoints.length > 0 && progress >= freezePoints[0]) {
          freezePoints.shift(); // remove used point
          isFrozen = true;
          setTimeout(() => {
            isFrozen = false;
            lastTime = performance.now(); // reset delta so it doesn't jump
          }, 200); // Freeze for exactly 200ms
        }
        
        requestAnimationFrame(updateProgress);
      }
      
      // Start animation loop
      requestAnimationFrame((t) => { lastTime = t; updateProgress(t); });
    };

    if (window.electronAPI && window.electronAPI.checkForUpdates) {
      statusText.textContent = window.i18n.t('update.checking');
      progressBar.style.width = '10%';
      
      window.electronAPI.checkForUpdates().then(result => {
        if (result && result.available) {
          statusText.textContent = window.i18n.t('update.downloading');
          progressBar.style.transition = 'width 0.2s';
          progressBar.style.width = '0%';
          
          let update_timed_out = false;
          const download_timeout = setTimeout(() => {
            update_timed_out = true;
            console.warn('Update download timed out');
            statusText.textContent = window.i18n.t('update.timedOutLoading');
            setTimeout(() => {
              startNormalLoading();
            }, 1200);
          }, 45000);

          const handle_update_error = (err_msg) => {
            if (update_timed_out) return;
            update_timed_out = true;
            clearTimeout(download_timeout);
            console.error('Update download error:', err_msg);
            statusText.textContent = window.i18n.t('update.failedLoading');
            setTimeout(() => {
              startNormalLoading();
            }, 1200);
          };

          const error_listener = window.electronAPI.on_update_error || window.electronAPI.onUpdateError;
          if (error_listener) {
            error_listener(handle_update_error);
          }

          window.electronAPI.onUpdateProgress((percent) => {
            if (update_timed_out) return;
            progressBar.style.width = `${percent}%`;
            statusText.textContent = `${window.i18n.t('update.downloading')} ${Math.round(percent)}%`;
          });

          window.electronAPI.onUpdateDownloaded(() => {
            if (update_timed_out) return;
            clearTimeout(download_timeout);
            statusText.textContent = window.i18n.t('update.restarting');
            progressBar.style.width = '100%';
            setTimeout(() => {
              window.electronAPI.installUpdate();
            }, 1000);
          });

          window.electronAPI.downloadUpdate();
        } else {
          startNormalLoading();
        }
      }).catch(err => {
        console.error('Update error:', err);
        startNormalLoading();
      });
    } else {
      startNormalLoading();
    }
  }
}

// --- RENDERING ---

function renderBoards() {
  // FLIP: capture old positions
  const oldPositions = {};
  boardList.querySelectorAll('.board-item').forEach(el => {
    const id = el.dataset?.boardId;
    if (id) oldPositions[id] = el.getBoundingClientRect();
  });

  boardList.innerHTML = '';
  const sharedBoardList = document.getElementById('shared-board-list');
  if (sharedBoardList) sharedBoardList.innerHTML = '';

  const folders = store.data.folders || [];
  const allBoards = store.getBoards();
  const ownedBoards = allBoards.filter(b => !b.isShared);
  const sharedBoards = allBoards.filter(b => b.isShared);

  const sharedBoardsContainer = document.getElementById('shared-boards-container');
  if (sharedBoardsContainer) {
    if (sharedBoards.length > 0) {
      sharedBoardsContainer.style.display = 'flex';
      const savedHeight = localStorage.getItem('sydex-top-list-height');
      if (savedHeight) boardList.style.flex = `0 0 ${savedHeight}`;
    } else {
      sharedBoardsContainer.style.display = 'none';
      boardList.style.flex = '1';
    }
  }

  // 1. Render Folders
  folders.forEach(folder => {
    const folderEl = document.createElement('li');
    folderEl.className = 'folder-item';
    folderEl.dataset.folderId = folder.id;
    folderEl.style.marginBottom = '2px';
    folderEl.style.borderRadius = 'var(--radius-sm)';
    folderEl.innerHTML = `
      <div class="folder-title" style="display: flex; align-items: center; justify-content: space-between; width: 100%; cursor: pointer; padding: 8px 15px;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="folder-icon" style="transform: ${folder.expanded ? 'rotate(90deg)' : 'rotate(0)'}; transition: transform 0.2s;">
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
          <span style="font-size: 13px; font-weight: 600; text-transform: uppercase; color: var(--text-muted);">${escape_html(folder.name)}</span>
        </div>
        <div style="display: flex; gap: 2px;">
          <button class="icon-btn add-nested-board-btn tooltip-btn" data-tooltip="${window.i18n.t('tooltip.addBoard')}" style="opacity: 0; transition: opacity 0.2s;" title=""><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></button>
          <button class="icon-btn delete-folder-btn tooltip-btn" data-tooltip="${window.i18n.t('confirm.deleteFolderTitle')}" style="opacity: 0; transition: opacity 0.2s;" title=""><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
        </div>
      </div>
    `;

    folderEl.addEventListener('dragover', (e) => { e.preventDefault(); folderEl.style.background = 'rgba(var(--overlay-rgb), 0.05)'; });
    folderEl.addEventListener('dragleave', (e) => folderEl.style.background = '');
    folderEl.addEventListener('drop', (e) => {
      e.preventDefault(); folderEl.style.background = '';
      if (draggedBoardId) { store.moveBoardToFolder(draggedBoardId, folder.id); renderBoards(); }
    });

    const folderTitle = folderEl.querySelector('.folder-title');
    const deleteBtn = folderEl.querySelector('.delete-folder-btn');
    const addNestedBtn = folderEl.querySelector('.add-nested-board-btn');

    folderEl.onmouseenter = () => {
      deleteBtn.style.opacity = '1';
      addNestedBtn.style.opacity = '1';
    };
    folderEl.onmouseleave = () => {
      deleteBtn.style.opacity = '0';
      addNestedBtn.style.opacity = '0';
    };

    addNestedBtn.onclick = (e) => {
      e.stopPropagation();
      if (!folder.expanded) { 
        store.toggleFolder(folder.id); 
        folderBoardsWrapper.classList.add('expanded');
        folderEl.querySelector('.folder-icon').style.transform = 'rotate(90deg)';
      }
      createInlineBoard(folder.id);
    };

    deleteBtn.onclick = (e) => {
      e.stopPropagation();
      openConfirmModal(
        window.i18n.t('confirm.deleteFolderTitle'),
        window.i18n.t('confirm.deleteFolderMessage', { name: folder.name }),
        () => {
          const snap = store.createSnapshot();
          store.deleteFolder(folder.id, true);
          renderBoards();
          renderActiveBoard();
          notify(window.i18n.t('notify.folderAndBoardsDeleted'), 'warning', 5000, { text: window.i18n.t('notify.undo'), onClick: () => { store.restoreSnapshot(snap); renderBoards(); renderActiveBoard(true); } });
        },
        window.i18n.t('confirm.deleteFolderOnly'),
        () => {
          const snap = store.createSnapshot();
          store.deleteFolder(folder.id, false);
          renderBoards();
          renderActiveBoard();
          notify(window.i18n.t('notify.folderDeleted'), 'warning', 5000, { text: window.i18n.t('notify.undo'), onClick: () => { store.restoreSnapshot(snap); renderBoards(); renderActiveBoard(true); } });
        }
      );
      confirmYesBtn.textContent = window.i18n.t('confirm.deleteFolderWithBoards');
    };

    const folderBoardsWrapper = document.createElement('div');
    folderBoardsWrapper.className = `folder-boards-wrapper ${folder.expanded ? 'expanded' : ''}`;
    const folderBoardsList = document.createElement('ul');
    folderBoardsList.className = 'folder-boards-list';
    
    ownedBoards.filter(b => b.folderId === folder.id).forEach(board => {
      folderBoardsList.appendChild(createBoardItem(board, true));
    });
    
    folderBoardsWrapper.appendChild(folderBoardsList);
    folderEl.appendChild(folderBoardsWrapper);

    folderTitle.onclick = () => { 
      store.toggleFolder(folder.id); 
      const isExpanded = store.data.folders.find(f => f.id === folder.id).expanded;
      const icon = folderEl.querySelector('.folder-icon');
      if (isExpanded) {
        folderBoardsWrapper.classList.add('expanded');
        icon.style.transform = 'rotate(90deg)';
      } else {
        folderBoardsWrapper.classList.remove('expanded');
        icon.style.transform = 'rotate(0)';
      }
    };
    
    boardList.appendChild(folderEl);
  });

  // Divider between folders and uncategorized
  if (folders.length > 0) {
    const divider = document.createElement('li');
    divider.className = 'sidebar-divider';
    const hasUncategorized = ownedBoards.some(b => !b.folderId);
    if (hasUncategorized) {
      divider.innerHTML = `<div class="divider-line"></div><span class="divider-label">${window.i18n.t('nav.uncategorized')}</span><div class="divider-line"></div>`;
    } else {
      divider.innerHTML = '<div class="divider-line"></div>';
    }
    boardList.appendChild(divider);

    // Drop box - only visible during drag
    const dropBox = document.createElement('li');
    dropBox.className = 'uncategorized-drop-box';
    dropBox.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> ' + window.i18n.t('nav.dropToUncategorize');
    dropBox.addEventListener('dragover', (e) => { e.preventDefault(); dropBox.classList.add('drop-box-active'); });
    dropBox.addEventListener('dragleave', () => dropBox.classList.remove('drop-box-active'));
    dropBox.addEventListener('drop', (e) => {
      e.preventDefault(); dropBox.classList.remove('drop-box-active');
      if (draggedBoardId) { store.moveBoardToFolder(draggedBoardId, null); renderBoards(); }
    });
    boardList.appendChild(dropBox);
  }

  // 2. Render Root Boards
  ownedBoards.filter(b => !b.folderId).forEach(board => boardList.appendChild(createBoardItem(board, false)));

  // 3. Render Shared Boards
  if (sharedBoardList) {
    sharedBoards.forEach(board => {
      const el = createBoardItem(board, false);
      // Optional: Add owner name indicator
      const nameSpan = el.querySelector('.board-name');
      if (nameSpan && board.ownerName) {
        nameSpan.innerHTML = `${escape_html(board.name)} <span style="font-size: 10px; color: var(--primary-color); opacity: 0.8; margin-left: 5px; border: 1px solid var(--primary-color); padding: 1px 4px; border-radius: 4px;">@${escape_html(board.ownerName)}</span>`;
      }
      sharedBoardList.appendChild(el);
    });
  }

  // FLIP: animate to new positions
  boardList.querySelectorAll('.board-item').forEach(el => {
    const id = el.dataset?.boardId;
    if (id && oldPositions[id]) {
      const newRect = el.getBoundingClientRect();
      const deltaY = oldPositions[id].top - newRect.top;
      if (Math.abs(deltaY) > 1) {
        el.style.transform = `translateY(${deltaY}px)`;
        el.style.transition = 'none';
        requestAnimationFrame(() => {
          el.style.transition = 'transform 0.25s cubic-bezier(0.25, 0.1, 0.25, 1)';
          el.style.transform = '';
        });
      }
    }
  });
}

let draggedBoardId = null;

function clear_board_drop_targets() {
  document.querySelectorAll('.board-item.drop-target').forEach(item => item.classList.remove('drop-target', 'drop-after'));
}

function is_pointer_in_lower_half(e, element) {
  const area = element.getBoundingClientRect();
  return e.clientY > area.top + area.height / 2;
}

function createBoardItem(board, isNested) {
  const li = document.createElement('li');
  li.className = `board-item ${board.id === store.data.activeBoardId ? 'active' : ''}`;
  li.dataset.boardId = board.id;
  li.textContent = board.name;
  if (isNested) {
    li.style.marginLeft = '15px';
    li.style.width = 'auto';
  }

  li.draggable = true;
  li.addEventListener('dragstart', (e) => {
    draggedBoardId = board.id;
    e.dataTransfer.setData('text/plain', board.id);
    setTimeout(() => li.style.opacity = '0.5', 0);
    // Show drop box
    const dropBox = boardList.querySelector('.uncategorized-drop-box');
    if (dropBox) { dropBox.style.visibility = 'visible'; dropBox.style.maxHeight = '50px'; dropBox.style.padding = '12px'; dropBox.style.marginTop = '4px'; dropBox.style.marginBottom = '4px'; }
  });
  li.addEventListener('dragend', () => {
    draggedBoardId = null;
    li.style.opacity = '1';
    clear_board_drop_targets();
    // Hide drop box
    const dropBox = boardList.querySelector('.uncategorized-drop-box');
    if (dropBox) { dropBox.style.visibility = 'hidden'; dropBox.style.maxHeight = '0'; dropBox.style.padding = '0 12px'; dropBox.style.marginTop = '0'; dropBox.style.marginBottom = '0'; dropBox.classList.remove('drop-box-active'); }
  });

  li.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (!draggedBoardId || draggedBoardId === board.id) return;
    // Clear others
    clear_board_drop_targets();
    li.classList.add('drop-target');
    li.classList.toggle('drop-after', is_pointer_in_lower_half(e, li));
  });

  li.addEventListener('dragleave', () => {
    li.classList.remove('drop-target', 'drop-after');
  });

  li.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    clear_board_drop_targets();
    if (!draggedBoardId || draggedBoardId === board.id) return;
    const draggedBoard = store.getBoards().find(b => b.id === draggedBoardId);
    if (!draggedBoard) return;

    // If different folder, move to target's folder first
    if ((draggedBoard.folderId || null) !== (board.folderId || null)) {
      store.moveBoardToFolder(draggedBoardId, board.folderId);
    }
    // Then reorder next to the target
    store.reorderBoard(draggedBoardId, board.id, is_pointer_in_lower_half(e, li));
    renderBoards();
  });

  li.onclick = () => {
    store.setActiveBoard(board.id);
    renderBoards();
    renderActiveBoard(true); // Animate on board switch
  };

  li.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showContextMenu(e.clientX, e.clientY, board);
  });

  return li;
}

function renderActiveBoard(animate = false, oldPositions = null) {
  const board = store.getActiveBoard();
  loadActiveBoardCollaborators();
  columnsContainer.innerHTML = '';
  
  if (animate) {
    columnsContainer.classList.remove('board-animate-in');
    void columnsContainer.offsetWidth; // Trigger reflow
    columnsContainer.classList.add('board-animate-in');
  }

  if (settingsView) {
    settingsView.classList.add('hidden');
    if (settingsBtn) settingsBtn.classList.remove('settings-active');
  }

  const existingStats = boardView.querySelector('.board-stats-view');
  if (existingStats) existingStats.remove();
  statsOpen = false;
  if (statsBtn) statsBtn.classList.remove('settings-active');

  if (!board) {
    window.task_panel.sync_with_board();
    // Show Home View when no board is selected
    if (homeView) homeView.classList.remove('hidden');
    if (homeNavBtn) homeNavBtn.classList.add('active');
    
    updateHomeGreeting();
    
    boardTitleDisplay.classList.remove('hidden');
    boardTitleEdit.classList.add('hidden');
    set_page_title('home.dashboard');
    boardView.classList.add('hidden');
    editBoardTitleBtn.classList.add('hidden');
    if (addColumnBtn) addColumnBtn.classList.add('hidden');
    if (boardSearchContainer) boardSearchContainer.classList.add('hidden');
    if (statsBtn) statsBtn.classList.add('hidden');
    const extrasBtn = document.getElementById('extras-btn');
    if (extrasBtn) extrasBtn.classList.add('hidden');
    if (collaboratorsBtn) collaboratorsBtn.classList.add('hidden');
    return;
  }

  // A board is selected, hide Home View
  if (homeView) homeView.classList.add('hidden');
  if (homeNavBtn) homeNavBtn.classList.remove('active');

  boardTitleDisplay.classList.remove('hidden');
  boardTitleEdit.classList.add('hidden');
  activeBoardTitle.removeAttribute('data-i18n');
  activeBoardTitle.textContent = board.name;
  boardView.classList.remove('hidden');
  
  // Apply Board Background
  if (board.background) {
    boardView.style.background = board.background;
  } else {
    boardView.style.background = ''; // reset to default
  }
  boardView.dataset.tone = get_background_tone(board.background);

  editBoardTitleBtn.classList.remove('hidden');
  if (addColumnBtn) addColumnBtn.classList.remove('hidden');
  if (boardSearchContainer) boardSearchContainer.classList.remove('hidden');
  currentPriorityFilter = 'all';
  currentAssigneeFilter = 'all';
  current_due_filter = 'all';
  if (boardSearchInput) {
    boardSearchInput.value = '';
  }
  const filterPopup = document.getElementById('board-filter-popup');
  if (filterPopup) filterPopup.classList.add('hidden');
  renderSearchFilters();
  if (statsBtn) statsBtn.classList.remove('hidden');
  const extrasBtn = document.getElementById('extras-btn');
  if (extrasBtn) extrasBtn.classList.remove('hidden');
  
  if (collaboratorsBtn) {
    if (board.hasCollaborators && !board.isShared) {
      collaboratorsBtn.classList.remove('hidden');
      collaboratorsBtn.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
          <circle cx="9" cy="7" r="4"></circle>
          <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
          <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
        </svg>
      `;
      collaboratorsBtn.title = window.i18n.t('tooltip.manageCollaborators');
    } else {
      collaboratorsBtn.classList.add('hidden');
    }
  }

  const existingEmpty = boardView.querySelector('.board-empty-state');
  if (existingEmpty) existingEmpty.remove();

  if (board.columns.length === 0) {
    const emptyState = document.createElement('div');
    emptyState.className = 'board-empty-state';
    emptyState.innerHTML = `
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 20px; opacity: 0.2;">
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
        <line x1="3" y1="9" x2="21" y2="9"></line>
        <line x1="9" y1="21" x2="9" y2="9"></line>
      </svg>
      <h2>${window.i18n ? window.i18n.t('board.empty.title') : 'This board is empty'}</h2>
      <p>${window.i18n ? window.i18n.t('board.empty.desc') : 'Click the <span style="display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; background: rgba(var(--overlay-rgb), 0.05); border-radius: 4px; border: 1px solid rgba(var(--overlay-rgb), 0.1); font-weight: 600; vertical-align: middle; margin: 0 2px; transform: translateY(-1px);">+</span> icon in the top right to add your first category.'}</p>
    `;
    boardView.appendChild(emptyState);
  } else {
    board.columns.forEach(col => {
      const colEl = createColumnElement(col);
      columnsContainer.appendChild(colEl);
    });
  }
  window.task_panel.sync_with_board();

  // FLIP: animate to new positions
  if (oldPositions) {
    columnsContainer.querySelectorAll('.column').forEach(col => {
      const id = col.dataset?.id;
      if (id && oldPositions[id]) {
        const newRect = col.getBoundingClientRect();
        const deltaX = oldPositions[id].left - newRect.left;
        // Also check deltaY if columns wrap
        const deltaY = oldPositions[id].top - newRect.top;
        
        if (Math.abs(deltaX) > 1 || Math.abs(deltaY) > 1) {
          col.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
          col.style.transition = 'none';
          requestAnimationFrame(() => {
            col.style.transition = 'transform 0.3s cubic-bezier(0.25, 0.1, 0.25, 1)';
            col.style.transform = '';
          });
        }
      }
    });
  }

}

// --- COLUMN DRAG & DROP EVENTS ---
columnsContainer.addEventListener('dragover', (e) => {
  if (!draggedColumn) return;
  e.preventDefault();
  const afterElement = getDragAfterColumn(columnsContainer, e.clientX);
  
  // Create or find column drop placeholder
  let placeholder = document.getElementById('column-drop-placeholder');
  if (!placeholder) {
    placeholder = document.createElement('div');
    placeholder.id = 'column-drop-placeholder';
    placeholder.className = 'column drop-placeholder';
    placeholder.style.height = draggedColumn.offsetHeight + 'px';
  }

  if (afterElement == null) {
    if (columnsContainer.lastElementChild !== placeholder) {
      columnsContainer.appendChild(placeholder);
    }
  } else {
    if (placeholder.nextElementSibling !== afterElement) {
      columnsContainer.insertBefore(placeholder, afterElement);
    }
  }
});

columnsContainer.addEventListener('dragleave', (e) => {
  // Only remove placeholder if we actually leave the container entirely
  if (!columnsContainer.contains(e.relatedTarget)) {
    const placeholder = document.getElementById('column-drop-placeholder');
    if (placeholder) placeholder.remove();
  }
});

columnsContainer.addEventListener('drop', (e) => {
  if (!draggedColumn) return;
  e.preventDefault();
  
  const placeholder = document.getElementById('column-drop-placeholder');
  let targetColId = null;
  
  if (placeholder) {
    const nextSibling = placeholder.nextElementSibling;
    if (nextSibling && nextSibling.dataset.id) {
      targetColId = nextSibling.dataset.id;
    }
    placeholder.remove();
  }
  
  const draggedId = draggedColumn.dataset.id;
  if (draggedId !== targetColId) {
    store.reorderColumn(draggedId, targetColId);
    renderActiveBoard();
    flush_pending_sync();
  }
});

function createColumnElement(column) {
  const board_id = store.data.activeBoardId;
  const div = document.createElement('div');
  div.className = 'column';
  div.dataset.id = column.id;
  div.draggable = false; // Initially false, toggled by header

  div.addEventListener('dragstart', (e) => {
    if (e.target !== div) return; // Prevent tasks from triggering column drag
    draggedColumn = div;
    setTimeout(() => div.classList.add('dragging'), 0);
  });

  div.addEventListener('dragend', (e) => {
    if (e.target !== div) return;
    div.classList.remove('dragging');
    draggedColumn = null;
    div.draggable = false; // Reset to false after drag
    const placeholder = document.getElementById('column-drop-placeholder');
    if (placeholder) placeholder.remove();
  });

  const header = document.createElement('div');
  header.className = 'column-header';

  // Only allow column dragging when grabbing the header
  header.addEventListener('mousedown', () => {
    div.draggable = true;
  });
  
  header.addEventListener('mouseup', () => {
    div.draggable = false;
  });
  
  header.addEventListener('mouseleave', () => {
    if (!draggedColumn) div.draggable = false;
  });

  const title = document.createElement('h3');
  title.textContent = column.name;

  // Inline rename on double-click
  const startRename = () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = column.name;
    input.maxLength = 30;
    input.className = 'inline-rename-input';
    input.style.cssText = 'width:100%; font-size:inherit; font-weight:inherit; padding:2px 4px; background:transparent; border:none; border-bottom:2px solid var(--primary-color); outline:none; color:var(--text-main);';

    title.replaceWith(input);
    input.focus();
    input.select();

    let saved = false;
    const save = () => {
      if (saved) return;
      saved = true;
      const newName = input.value.trim();
      if (newName && newName !== column.name) {
        const oldName = column.name;
        store.renameColumn(column.id, newName, board_id);
        title.textContent = newName;
        notify(window.i18n.t('notify.categoryRenamed'), 'info', 4000, {
          text: window.i18n.t('notify.undo'),
          onClick: () => {
            store.renameColumn(column.id, oldName, board_id);
            title.textContent = oldName;
            window._pendingSync = true;
            flush_pending_sync();
          }
        });
      }
      input.replaceWith(title);
      flush_pending_sync();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); save(); }
      if (e.key === 'Escape') { saved = true; input.replaceWith(title); flush_pending_sync(); }
    });
    input.addEventListener('blur', () => setTimeout(save, 100));
  };

  title.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    startRename();
  });

  // Rename button
  const renameBtn = document.createElement('button');
  renameBtn.className = 'icon-btn tooltip-btn tooltip-top';
  renameBtn.dataset.tooltip = window.i18n.t('context.rename');
  renameBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
  renameBtn.onclick = (e) => {
    e.stopPropagation();
    startRename();
  };

  let colDeleteConfirmState = false;
  let colDeleteTimer = null;
  const originalColDeleteIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'icon-btn tooltip-btn tooltip-top';
  deleteBtn.dataset.tooltip = window.i18n.t('tooltip.deleteCategory');
  deleteBtn.innerHTML = originalColDeleteIcon;
  deleteBtn.onclick = () => {
    if (!colDeleteConfirmState) {
      colDeleteConfirmState = true;
      deleteBtn.innerHTML = `<span style="font-size:12px; font-weight:600; margin-right:4px;">${window.i18n ? window.i18n.t('context.areYouSure') : 'Are you sure?'}</span>` + originalColDeleteIcon;
      deleteBtn.style.color = 'var(--danger-color)';
      deleteBtn.style.width = 'auto';
      deleteBtn.style.padding = '0 6px';
      deleteBtn.dataset.tooltip = window.i18n.t('tooltip.clickToConfirm');
      
      colDeleteTimer = setTimeout(() => {
        colDeleteConfirmState = false;
        deleteBtn.innerHTML = originalColDeleteIcon;
        deleteBtn.style.color = '';
        deleteBtn.style.width = '';
        deleteBtn.style.padding = '';
        deleteBtn.dataset.tooltip = window.i18n.t('tooltip.deleteCategory');
      }, 3000);
    } else {
      clearTimeout(colDeleteTimer);
      
      const oldPositions = {};
      columnsContainer.querySelectorAll('.column').forEach(c => {
        if (c.dataset.id) oldPositions[c.dataset.id] = c.getBoundingClientRect();
      });
      
      // Animate deletion
      div.style.transition = 'all 0.2s ease';
      div.style.opacity = '0';
      div.style.transform = 'scale(0.95)';
      
      setTimeout(() => {
        const snap = store.createSnapshot();
        store.deleteColumn(column.id);
        renderActiveBoard(false, oldPositions);
        notify(window.i18n.t('notify.categoryDeleted'), 'warning', 5000, {
          text: window.i18n.t('notify.undo'),
          onClick: () => {
            // 1. Record current positions before undo
            const colElements = Array.from(document.querySelectorAll('.column:not(.inline-new-column)'));
            const currentRects = new Map();
            colElements.forEach(el => {
              if (el.dataset.id) currentRects.set(el.dataset.id, el.getBoundingClientRect());
            });

            // 2. Restore and render without full board animation
            store.restoreSnapshot(snap, true);
            renderActiveBoard(false);

            // 3. Find elements again and animate
            const newElements = Array.from(document.querySelectorAll('.column:not(.inline-new-column)'));
            newElements.forEach(newEl => {
              const id = newEl.dataset.id;
              if (currentRects.has(id)) {
                // Existing column, apply FLIP
                const oldRect = currentRects.get(id);
                const newRect = newEl.getBoundingClientRect();
                const deltaX = oldRect.left - newRect.left;
                if (deltaX !== 0) {
                  newEl.style.transform = `translateX(${deltaX}px)`;
                  newEl.style.transition = 'none';
                  requestAnimationFrame(() => {
                    newEl.style.transition = 'transform 0.3s cubic-bezier(0.25, 1, 0.5, 1)';
                    newEl.style.transform = 'translateX(0)';
                    setTimeout(() => {
                      newEl.style.transition = '';
                      newEl.style.transform = '';
                    }, 300);
                  });
                }
              } else {
                // Restored column! Animate it popping in
                newEl.style.opacity = '0';
                newEl.style.transform = 'scale(0.9) translateX(-15px)';
                newEl.style.transition = 'none';
                requestAnimationFrame(() => {
                  newEl.style.transition = 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)';
                  newEl.style.opacity = '1';
                  newEl.style.transform = 'scale(1) translateX(0)';
                  setTimeout(() => {
                    newEl.style.transition = '';
                    newEl.style.transform = '';
                  }, 300);
                });
              }
            });
          }
        });
      }, 200);
    }
  };

  let clearConfirmState = false;
  let clearTimer = null;
  const originalClearIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>';
  const confirmClearIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  const clearBtn = document.createElement('button');
  clearBtn.className = 'icon-btn tooltip-btn tooltip-top';
  clearBtn.dataset.tooltip = window.i18n.t('tooltip.clearTasks');
  clearBtn.innerHTML = originalClearIcon;
  clearBtn.onclick = () => {
    if (column.tasks.length === 0) return;
    
    if (!clearConfirmState) {
      // Step 1: Change to checkmark for confirmation
      clearConfirmState = true;
      clearBtn.innerHTML = confirmClearIcon;
      clearBtn.style.color = 'var(--danger-color)';
      clearBtn.dataset.tooltip = window.i18n.t('tooltip.confirmClear');
      
      // Auto-reset if user doesn't click within 3 seconds
      clearTimer = setTimeout(() => {
        clearConfirmState = false;
        clearBtn.innerHTML = originalClearIcon;
        clearBtn.style.color = '';
        clearBtn.dataset.tooltip = window.i18n.t('tooltip.clearTasks');
      }, 3000);
    } else {
      // Step 2: Execute clear
      clearTimeout(clearTimer);
      const snap = store.createSnapshot();
      store.clearColumnTasks(column.id);
      renderActiveBoard();
      notify(window.i18n.t('notify.tasksCleared'), 'warning', 5000, { text: window.i18n.t('notify.undo'), onClick: () => { store.restoreSnapshot(snap, true); renderActiveBoard(true); } });
    }
  };

  const done_btn = document.createElement('button');
  done_btn.className = 'icon-btn tooltip-btn tooltip-top column-done-btn';
  done_btn.classList.toggle('is-active', Boolean(column.is_done));
  done_btn.dataset.tooltip = window.i18n.t(column.is_done ? 'tooltip.unmarkDone' : 'tooltip.markDone');
  done_btn.setAttribute('aria-label', window.i18n.t('tooltip.markDone'));
  done_btn.setAttribute('aria-pressed', String(Boolean(column.is_done)));
  done_btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>';
  done_btn.onclick = () => {
    const will_be_done = !column.is_done;
    store.set_done_column(column.id, will_be_done);
    renderActiveBoard();
    flush_pending_sync();
    notify(window.i18n.t(will_be_done ? 'notify.doneColumnSet' : 'notify.doneColumnCleared', { name: column.name }), 'success', 3500);
  };

  const actionsDiv = document.createElement('div');
  actionsDiv.style.display = 'flex';
  actionsDiv.style.gap = '4px';
  actionsDiv.appendChild(done_btn);
  actionsDiv.appendChild(renameBtn);
  actionsDiv.appendChild(clearBtn);
  actionsDiv.appendChild(deleteBtn);

  header.appendChild(title);
  header.appendChild(actionsDiv);

  const taskList = document.createElement('div');
  taskList.className = 'task-list';
  taskList.dataset.columnId = column.id;

  // Drag and Drop Events for Task List
  taskList.addEventListener('dragover', handleDragOver);
  taskList.addEventListener('drop', handleDrop);
  taskList.addEventListener('dragleave', handleDragLeave);

  if (column.tasks.length === 0) {
    const emptyState = document.createElement('div');
    emptyState.className = 'empty-column-msg';
    emptyState.textContent = window.i18n.t('column.empty');
    taskList.appendChild(emptyState);
  } else {
    column.tasks.forEach(task => {
      const taskEl = createTaskElement(task, column.id, Boolean(column.is_done));
      taskList.appendChild(taskEl);
    });
  }

  const addBtn = document.createElement('button');
  addBtn.className = 'add-task-btn';
  addBtn.innerHTML = window.i18n ? window.i18n.t('board.addTask') : '+ Add Task';
  addBtn.onclick = () => createInlineTask(column.id, taskList);

  div.appendChild(header);
  div.appendChild(addBtn);
  div.appendChild(taskList);

  return div;
}

function create_task_badges(task, is_done) {
  const badges = [];

  const priority = task.priority || 'none';
  if (priority !== 'none') {
    const badge = document.createElement('div');
    badge.className = `task-priority-badge priority-${priority}`;
    badge.textContent = window.i18n ? window.i18n.t(`priority.${priority}`) : priority;
    badge.style.marginTop = '0';
    badges.push(badge);
  }

  const due_badge = window.due_dates.create_badge(task, is_done);
  if (due_badge) badges.push(due_badge);

  const assignee = task.assignedTo || 'none';
  if (assignee !== 'none') {
    const badge = document.createElement('div');
    badge.className = 'task-assignee-badge';
    badge.style.cssText = 'display: inline-flex; align-items: center; gap: 4px; background: rgba(var(--overlay-rgb), 0.08); color: var(--text-muted); padding: 2px 6px; font-size: 11px; border-radius: 4px; font-weight: 500;';
    badge.innerHTML = `
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
        <circle cx="12" cy="7" r="4"></circle>
      </svg>
      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:80px;">${escape_html(assignee)}</span>
    `;
    badges.push(badge);
  }

  return badges;
}

function createTaskElement(task, columnId, is_done = false) {
  const div = document.createElement('div');
  div.className = 'task-card';

  const textSpan = document.createElement('span');
  textSpan.className = 'task-text';
  textSpan.textContent = task.text;
  textSpan.style.cssText = 'display:block; line-height:1.4;';
  div.appendChild(textSpan);

  const badges = create_task_badges(task, is_done);
  if (badges.length > 0) {
    const badges_row = document.createElement('div');
    badges_row.className = 'task-badges';
    badges_row.append(...badges);
    div.appendChild(badges_row);
  }

  div.draggable = true;
  div.dataset.id = task.id;
  div.dataset.columnId = columnId;
  div.tabIndex = 0;
  div.onclick = () => {
    if (!div.classList.contains('editing')) window.task_panel.open(task.id);
  };
  div.onkeydown = (e) => {
    if (e.target !== div || e.key !== 'Enter' || div.classList.contains('editing')) return;
    e.preventDefault();
    window.task_panel.open(task.id);
  };

  // Edit button
  const editBtn = document.createElement('button');
  editBtn.className = 'edit-task-btn';
  editBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
  editBtn.onclick = (e) => {
    e.stopPropagation();
    startEditTask(div, task, columnId);
  };

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'delete-task-btn';
  deleteBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  deleteBtn.onclick = (e) => {
    e.stopPropagation();
    
    // 1. First, record the positions of ALL tasks before deletion
    const taskElements = Array.from(document.querySelectorAll('.task-card:not(.inline-new-task)'));
    const initialRects = new Map();
    taskElements.forEach(el => {
      if (el.dataset.id) {
        initialRects.set(el.dataset.id, el.getBoundingClientRect());
      }
    });

    // 2. Animate out the deleted task
    div.style.transition = 'all 0.2s ease-in';
    div.style.opacity = '0';
    div.style.transform = 'scale(0.9) translateY(-10px)';
    
    setTimeout(() => {
      // 3. Delete and re-render
      const snap = store.createSnapshot();
      store.deleteTask(columnId, task.id);
      renderActiveBoard();
      notify(window.i18n.t('notify.taskDeleted'), 'warning', 5000, {
        text: window.i18n.t('notify.undo'),
        onClick: () => {
          // 1. Record current positions before undo
          const taskElements = Array.from(document.querySelectorAll('.task-card:not(.inline-new-task)'));
          const currentRects = new Map();
          taskElements.forEach(el => {
            if (el.dataset.id) currentRects.set(el.dataset.id, el.getBoundingClientRect());
          });

          // 2. Restore and render without full board animation
          store.restoreSnapshot(snap, true);
          renderActiveBoard(false);

          // 3. Find elements again and animate
          const newElements = Array.from(document.querySelectorAll('.task-card:not(.inline-new-task)'));
          newElements.forEach(newEl => {
            const id = newEl.dataset.id;
            if (currentRects.has(id)) {
              // Existing task, apply FLIP
              const oldRect = currentRects.get(id);
              const newRect = newEl.getBoundingClientRect();
              const deltaY = oldRect.top - newRect.top;
              const deltaX = oldRect.left - newRect.left;
              if (deltaY !== 0 || deltaX !== 0) {
                newEl.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
                newEl.style.transition = 'none';
                requestAnimationFrame(() => {
                  newEl.style.transition = 'transform 0.3s cubic-bezier(0.25, 1, 0.5, 1)';
                  newEl.style.transform = 'translate(0, 0)';
                  setTimeout(() => {
                    newEl.style.transition = '';
                    newEl.style.transform = '';
                  }, 300);
                });
              }
            } else {
              // Restored task! Animate it popping in
              newEl.style.opacity = '0';
              newEl.style.transform = 'scale(0.9) translateY(-10px)';
              newEl.style.transition = 'none';
              requestAnimationFrame(() => {
                newEl.style.transition = 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)';
                newEl.style.opacity = '1';
                newEl.style.transform = 'scale(1) translateY(0)';
                setTimeout(() => {
                  newEl.style.transition = '';
                  newEl.style.transform = '';
                }, 300);
              });
            }
          });
        }
      });

      // 4. Find new elements and apply FLIP animation
      const newElements = Array.from(document.querySelectorAll('.task-card:not(.inline-new-task)'));
      newElements.forEach(newEl => {
        const id = newEl.dataset.id;
        if (initialRects.has(id)) {
          const oldRect = initialRects.get(id);
          const newRect = newEl.getBoundingClientRect();
          
          const deltaY = oldRect.top - newRect.top;
          const deltaX = oldRect.left - newRect.left;
          
          // If the task moved, animate it from its old position
          if (deltaY !== 0 || deltaX !== 0) {
            newEl.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
            newEl.style.transition = 'none';
            
            // Force reflow and start animation
            requestAnimationFrame(() => {
              newEl.style.transition = 'transform 0.3s cubic-bezier(0.25, 1, 0.5, 1)';
              newEl.style.transform = 'translate(0, 0)';
              
              // Clean up inline styles after animation
              setTimeout(() => {
                newEl.style.transition = '';
                newEl.style.transform = '';
              }, 300);
            });
          }
        }
      });
    }, 200);
  };

  div.appendChild(editBtn);
  div.appendChild(deleteBtn);

  // Drag Events
  div.addEventListener('dragstart', () => {
    draggedTask = div;
    setTimeout(() => div.classList.add('dragging'), 0);
  });

  div.addEventListener('dragend', () => {
    div.classList.remove('dragging');
    draggedTask = null;
  });

  return div;
}

function createCustomPriorityDropdown(currentValue, onChange) {
  const container = document.createElement('div');
  container.className = 'custom-dropdown';
  container.style.width = '100px';

  const selectedDiv = document.createElement('div');
  selectedDiv.className = 'dropdown-selected';
  selectedDiv.style.cssText = 'padding: 4px 8px; border-radius: 6px; font-size: 11px;';

  const selectedSpan = document.createElement('span');
  selectedDiv.appendChild(selectedSpan);

  // SVG arrow
  selectedDiv.insertAdjacentHTML('beforeend', `
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left: 4px;">
      <polyline points="6 9 12 15 18 9"></polyline>
    </svg>
  `);

  const optionsDiv = document.createElement('div');
  optionsDiv.className = 'dropdown-options';
  optionsDiv.style.cssText = 'top: calc(100% + 2px); min-width: 100px;';

  const priorities = [
    { value: 'none', label: window.i18n ? window.i18n.t('priority.none') : 'None' },
    { value: 'low', label: window.i18n ? window.i18n.t('priority.low') : 'Low' },
    { value: 'medium', label: window.i18n ? window.i18n.t('priority.medium') : 'Medium' },
    { value: 'urgent', label: window.i18n ? window.i18n.t('priority.urgent') : 'Urgent' }
  ];

  let selectedValue = currentValue || 'none';

  const updateSelectedDisplay = (val) => {
    const item = priorities.find(p => p.value === val);
    selectedSpan.textContent = item ? item.label : val;
    
    Array.from(optionsDiv.children).forEach(opt => {
      opt.classList.toggle('active', opt.dataset.value === val);
    });
  };

  priorities.forEach(p => {
    const opt = document.createElement('div');
    opt.className = 'dropdown-option';
    opt.dataset.value = p.value;
    opt.textContent = p.label;
    opt.style.cssText = 'padding: 6px 8px; font-size: 11px;';
    opt.onclick = (e) => {
      e.stopPropagation();
      selectedValue = p.value;
      updateSelectedDisplay(p.value);
      container.classList.remove('open');
      container.style.zIndex = '';
      const taskCard = container.closest('.task-card');
      if (taskCard) {
        taskCard.style.zIndex = '';
      }
      if (onChange) onChange(p.value);
    };
    optionsDiv.appendChild(opt);
  });

  updateSelectedDisplay(selectedValue);

  selectedDiv.onclick = (e) => {
    e.stopPropagation();
    
    document.querySelectorAll('.custom-dropdown.open').forEach(d => {
      if (d !== container) {
        d.classList.remove('open');
        d.style.zIndex = '';
        const tc = d.closest('.task-card');
        if (tc) tc.style.zIndex = '';
      }
    });

    const isOpen = container.classList.toggle('open');
    if (isOpen) {
      container.style.zIndex = '1000';
      const taskCard = container.closest('.task-card');
      if (taskCard) {
        taskCard.style.zIndex = '100';
      }
    } else {
      container.style.zIndex = '';
      const taskCard = container.closest('.task-card');
      if (taskCard) {
        taskCard.style.zIndex = '';
      }
    }
  };

  const clickOutsideHandler = (e) => {
    if (!document.body.contains(container)) {
      document.removeEventListener('click', clickOutsideHandler);
      return;
    }
    if (!container.contains(e.target)) {
      container.classList.remove('open');
      container.style.zIndex = '';
      const taskCard = container.closest('.task-card');
      if (taskCard) {
        taskCard.style.zIndex = '';
      }
    }
  };
  document.addEventListener('click', clickOutsideHandler);

  container.appendChild(selectedDiv);
  container.appendChild(optionsDiv);

  Object.defineProperty(container, 'value', {
    get: () => selectedValue,
    configurable: true
  });

  return container;
}

function createCustomAssigneeDropdown(currentValue, onChange) {
  const container = document.createElement('div');
  container.className = 'custom-dropdown';
  container.style.width = '110px';

  const selectedDiv = document.createElement('div');
  selectedDiv.className = 'dropdown-selected';
  selectedDiv.style.cssText = 'padding: 4px 8px; border-radius: 6px; font-size: 11px;';

  const selectedSpan = document.createElement('span');
  selectedDiv.appendChild(selectedSpan);

  // SVG arrow
  selectedDiv.insertAdjacentHTML('beforeend', `
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left: 4px;">
      <polyline points="6 9 12 15 18 9"></polyline>
    </svg>
  `);

  const optionsDiv = document.createElement('div');
  optionsDiv.className = 'dropdown-options';
  optionsDiv.style.cssText = 'top: calc(100% + 2px); min-width: 110px; max-height: 150px; overflow-y: auto;';

  const optionsList = [
    { value: 'none', label: window.i18n ? window.i18n.t('priority.none') : 'None' }
  ];

  activeBoardCollaborators.forEach(c => {
    if (c.username && !optionsList.some(o => o.value === c.username)) {
      optionsList.push({ value: c.username, label: c.username });
    }
  });

  if (currentValue && currentValue !== 'none' && !optionsList.some(o => o.value === currentValue)) {
    optionsList.push({ value: currentValue, label: currentValue });
  }

  let selectedValue = currentValue || 'none';

  const updateSelectedDisplay = (val) => {
    const item = optionsList.find(p => p.value === val);
    selectedSpan.textContent = item ? item.label : val;
    
    Array.from(optionsDiv.children).forEach(opt => {
      opt.classList.toggle('active', opt.dataset.value === val);
    });
  };

  optionsList.forEach(p => {
    const opt = document.createElement('div');
    opt.className = 'dropdown-option';
    opt.dataset.value = p.value;
    opt.textContent = p.label;
    opt.style.cssText = 'padding: 6px 8px; font-size: 11px;';
    opt.onclick = (e) => {
      e.stopPropagation();
      selectedValue = p.value;
      updateSelectedDisplay(p.value);
      container.classList.remove('open');
      container.style.zIndex = '';
      const taskCard = container.closest('.task-card');
      if (taskCard) {
        taskCard.style.zIndex = '';
      }
      if (onChange) onChange(p.value);
    };
    optionsDiv.appendChild(opt);
  });

  updateSelectedDisplay(selectedValue);

  selectedDiv.onclick = (e) => {
    e.stopPropagation();
    
    document.querySelectorAll('.custom-dropdown.open').forEach(d => {
      if (d !== container) {
        d.classList.remove('open');
        d.style.zIndex = '';
        const tc = d.closest('.task-card');
        if (tc) tc.style.zIndex = '';
      }
    });

    const isOpen = container.classList.toggle('open');
    if (isOpen) {
      container.style.zIndex = '1000';
      const taskCard = container.closest('.task-card');
      if (taskCard) {
        taskCard.style.zIndex = '100';
      }
    } else {
      container.style.zIndex = '';
      const taskCard = container.closest('.task-card');
      if (taskCard) {
        taskCard.style.zIndex = '';
      }
    }
  };

  const clickOutsideHandler = (e) => {
    if (!document.body.contains(container)) {
      document.removeEventListener('click', clickOutsideHandler);
      return;
    }
    if (!container.contains(e.target)) {
      container.classList.remove('open');
      container.style.zIndex = '';
      const taskCard = container.closest('.task-card');
      if (taskCard) {
        taskCard.style.zIndex = '';
      }
    }
  };
  document.addEventListener('click', clickOutsideHandler);

  container.appendChild(selectedDiv);
  container.appendChild(optionsDiv);

  Object.defineProperty(container, 'value', {
    get: () => selectedValue,
    configurable: true
  });

  return container;
}

function startEditTask(div, task, columnId) {
  if (div.classList.contains('editing')) return;
  div.classList.add('editing');
  div.draggable = false;

  const currentText = task.text;

  // Clear the card and build edit UI
  div.textContent = '';
  div.style.padding = '8px';
  div.style.cursor = 'default';
  div.style.display = 'flex';
  div.style.flexDirection = 'column';
  div.style.alignItems = 'stretch';
  div.style.gap = '6px';

  const textarea = document.createElement('textarea');
  textarea.className = 'inline-edit-input';
  textarea.value = currentText;
  textarea.maxLength = 600;
  textarea.style.cssText = 'width:100%; font-size:14px; padding:0; background:transparent; border:none; outline:none; color:var(--text-main); resize:none; overflow:hidden; min-height:20px; transition: height 0.15s ease;';

  // Set initial height
  textarea.style.height = '20px';
  requestAnimationFrame(() => {
    textarea.style.height = textarea.scrollHeight + 'px';
  });

  // Auto-resize
  textarea.addEventListener('input', function() {
    this.style.height = '20px';
    this.style.height = this.scrollHeight + 'px';
  });

  const actionsDiv = document.createElement('div');
  actionsDiv.style.cssText = 'display:flex; flex-direction:column; gap:4px;';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'icon-btn';
  saveBtn.style.cssText = 'color:var(--primary-color);';
  saveBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'icon-btn';
  cancelBtn.style.cssText = 'color:var(--text-muted);';
  cancelBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  actionsDiv.appendChild(saveBtn);
  actionsDiv.appendChild(cancelBtn);

  const topRow = document.createElement('div');
  topRow.style.cssText = 'display:flex; align-items:center; gap:6px; width:100%;';
  topRow.appendChild(textarea);
  topRow.appendChild(actionsDiv);

  const priorityRow = document.createElement('div');
  priorityRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; width:100%; margin-top:6px; border-top:1px solid rgba(var(--overlay-rgb), 0.05); padding-top:6px;';
  
  const priorityLabel = document.createElement('span');
  priorityLabel.textContent = window.i18n ? window.i18n.t('priority.label') : 'Priority:';
  priorityLabel.style.cssText = 'font-size:11px; color:var(--text-muted); font-weight:500;';
  
  const select = createCustomPriorityDropdown(task.priority || 'none');
  
  priorityRow.appendChild(priorityLabel);
  priorityRow.appendChild(select);

  const due_field = window.due_dates.create_field(window.due_dates.get_due_date(task), () => textarea.focus());

  div.appendChild(topRow);
  div.appendChild(priorityRow);
  div.appendChild(due_field);

  let assigneeSelect = null;
  const board = store.getActiveBoard();
  if (board && (board.hasCollaborators || board.isShared)) {
    const assigneeRow = document.createElement('div');
    assigneeRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; width:100%; margin-top:6px; border-top:1px solid rgba(var(--overlay-rgb), 0.05); padding-top:6px;';
    
    const assigneeLabel = document.createElement('span');
    assigneeLabel.textContent = window.i18n ? window.i18n.t('assignee.label') : 'Assignee:';
    assigneeLabel.style.cssText = 'font-size:11px; color:var(--text-muted); font-weight:500;';
    
    assigneeSelect = createCustomAssigneeDropdown(task.assignedTo || 'none');
    
    assigneeRow.appendChild(assigneeLabel);
    assigneeRow.appendChild(assigneeSelect);
    div.appendChild(assigneeRow);
  }

  textarea.focus();
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);

  let finished = false;
  const saveEdit = () => {
    if (finished) return;
    finished = true;
    const newText = textarea.value.trim();
    const newPriority = select.value;
    const newAssignee = assigneeSelect ? assigneeSelect.value : (task.assignedTo || 'none');
    const new_due_date = due_field.value;
    const is_due_date_changed = new_due_date !== window.due_dates.get_due_date(task);
    if (newText && (newText !== currentText || newPriority !== task.priority || newAssignee !== task.assignedTo || is_due_date_changed)) {
      store.editTask(columnId, task.id, newText, newPriority, newAssignee, new_due_date);
    }
    renderActiveBoard();
    flush_pending_sync();
  };

  const cancelEdit = () => {
    if (finished) return;
    finished = true;
    renderActiveBoard();
    flush_pending_sync();
  };

  saveBtn.addEventListener('click', (e) => { e.stopPropagation(); saveEdit(); });
  cancelBtn.addEventListener('click', (e) => { e.stopPropagation(); cancelEdit(); });

  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      saveEdit();
    }
    if (e.key === 'Escape') {
      cancelEdit();
    }
  });
}

// --- DRAG AND DROP ---

function handleDragOver(e) {
  e.preventDefault();
  if (!draggedTask) return;
  const taskList = e.currentTarget;
  taskList.style.background = 'rgba(var(--overlay-rgb), 0.05)';

  const afterElement = getDragAfterElement(taskList, e.clientY);
  const draggable = document.querySelector('.task-card.dragging');
  if (draggable) {
    if (afterElement == null) {
      if (taskList.lastElementChild !== draggable) {
        taskList.appendChild(draggable);
      }
    } else {
      if (draggable.nextElementSibling !== afterElement) {
        taskList.insertBefore(draggable, afterElement);
      }
    }
  }
}

function handleDragLeave(e) {
  e.currentTarget.style.background = '';
}

function handleDrop(e) {
  e.preventDefault();
  const taskList = e.currentTarget;
  taskList.style.background = '';

  if (!draggedTask) return;

  const sourceColId = draggedTask.dataset.columnId;
  const targetColId = taskList.dataset.columnId;
  const taskId = draggedTask.dataset.id;

  // Find index in target col
  const children = [...taskList.querySelectorAll('.task-card')];
  const targetIndex = children.indexOf(draggedTask);

  if (sourceColId !== targetColId || targetIndex !== -1) {
    store.moveTask(sourceColId, targetColId, taskId, targetIndex);
    // Render to sync IDs and state properly
    renderActiveBoard();
    flush_pending_sync();
  }
}

function getDragAfterElement(container, y) {
  const draggableElements = [...container.querySelectorAll('.task-card:not(.dragging)')];

  return draggableElements.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) {
      return { offset: offset, element: child };
    } else {
      return closest;
    }
  }, { offset: Number.NEGATIVE_INFINITY }).element;
}

function getDragAfterColumn(container, x) {
  const draggableElements = [...container.querySelectorAll('.column:not(.dragging):not(.drop-placeholder)')];

  return draggableElements.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = x - box.left - box.width / 2;
    if (offset < 0 && offset > closest.offset) {
      return { offset: offset, element: child };
    } else {
      return closest;
    }
  }, { offset: Number.NEGATIVE_INFINITY }).element;
}

// --- MODALS AND ACTIONS ---

function openModal(title, action, context = null) {
  modalTitle.textContent = title;
  modalAction = action;
  currentActionContext = context;
  modalInput.value = '';
  modalInput.maxLength = action === 'task' ? 600 : 30;
  modalOverlay.classList.remove('hidden');
  modalInput.focus();
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  modalAction = null;
  currentActionContext = null;
}

function handleSaveModal() {
  const value = modalInput.value.trim();
  if (!value) return;

  if (modalAction === 'board') {
    store.addBoard(value, currentActionContext);
    renderBoards();
    renderActiveBoard();
  } else if (modalAction === 'folder') {
    store.addFolder(value);
    renderBoards();
  } else if (modalAction === 'column') {
    store.addColumn(value);
    renderActiveBoard();
  } else if (modalAction === 'task') {
    store.addTask(currentActionContext, value);
    renderActiveBoard();
  }

  closeModal();
}

// Event Listeners
if (addBoardBtn) addBoardBtn.onclick = () => createInlineBoard(null);
if (addFolderBtn) addFolderBtn.onclick = () => createInlineFolder();
if (addColumnBtn) addColumnBtn.onclick = () => createInlineColumn();

// --- STATS VIEW LOGIC ---

const CHART_COLOR_COUNT = 8;
const DONUT_SEGMENT_GAP = 2;

function get_chart_color(index) {
  return index < CHART_COLOR_COUNT ? `var(--chart-${index + 1})` : 'var(--chart-other)';
}

function buildStatsView(board) {
  const totalTasks = board.columns.reduce((sum, col) => sum + col.tasks.length, 0);

  // Build donut chart data
  const segments = board.columns.map((col, i) => ({
    name: col.name,
    count: col.tasks.length,
    color: get_chart_color(i),
    percent: totalTasks > 0 ? (col.tasks.length / totalTasks) * 100 : 0
  }));

  // SVG donut chart
  const radius = 80;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;
  let currentOffset = 0;
  const segment_gap = segments.filter(seg => seg.count > 0).length > 1 ? DONUT_SEGMENT_GAP : 0;

  let segmentsSVG = '';
  if (totalTasks === 0) {
    segmentsSVG = `<circle cx="100" cy="100" r="${radius}" fill="none" stroke="rgba(var(--overlay-rgb), 0.06)" stroke-width="${strokeWidth}" />`;
  } else {
    segments.forEach((seg, i) => {
      if (seg.count === 0) return;
      const dashLen = (seg.percent / 100) * circumference;
      const visible_length = Math.max(dashLen - segment_gap, 1);
      const dashGap = circumference - visible_length;
      segmentsSVG += `<circle
        cx="100" cy="100" r="${radius}"
        fill="none"
        stroke="${seg.color}"
        stroke-width="${strokeWidth}"
        stroke-dasharray="${visible_length} ${dashGap}"
        stroke-dashoffset="${-currentOffset}"
        class="donut-segment-visual"
        data-index="${i}"
        style="animation: donutGrow 0.6s cubic-bezier(0.16, 1, 0.3, 1) ${i * 0.08}s both; pointer-events: none;"
      />`;
      currentOffset += dashLen;
    });
  }

  // Legend items
  const legendHTML = segments.map((seg, i) => `
    <div class="stats-legend-item" data-index="${i}" data-name="${escape_html(seg.name)}" data-count="${seg.count}" data-color="${seg.color}">
      <span class="stats-legend-dot" style="background: ${seg.color};"></span>
      <span class="stats-legend-name">${escape_html(seg.name)}</span>
      <span class="stats-legend-count">${seg.count}</span>
    </div>
  `).join('');

  const statsView = document.createElement('div');
  statsView.className = 'stats-categories';
  statsView.innerHTML = `
    <div class="stats-chart-wrapper">
      <svg viewBox="0 0 200 200" class="donut-chart">
        ${segmentsSVG}
      </svg>
      <div class="donut-center-label">
        <span class="donut-total-number">${totalTasks}</span>
        <span class="donut-total-text">${window.i18n.t(totalTasks === 1 ? 'stats.task' : 'stats.tasks')}</span>
      </div>
      <div class="donut-tooltip">
        <span class="donut-tooltip-dot"></span>
        <span class="donut-tooltip-name"></span>
        <span class="donut-tooltip-count"></span>
      </div>
    </div>
    <div class="stats-legend">
      ${legendHTML || `<p class="stats-legend-empty">${window.i18n.t('stats.noCategories')}</p>`}
    </div>
  `;

  // Wire up hover tooltips
  const chartWrapper = statsView.querySelector('.stats-chart-wrapper');
  const tooltip = statsView.querySelector('.donut-tooltip');
  const tooltipDot = tooltip.querySelector('.donut-tooltip-dot');
  const tooltipName = tooltip.querySelector('.donut-tooltip-name');
  const tooltipCount = tooltip.querySelector('.donut-tooltip-count');
  const visuals = statsView.querySelectorAll('.donut-segment-visual');

  function highlightSegment(index) {
    const seg = segments[index];
    if (!seg) return;
    tooltipDot.style.background = seg.color;
    tooltipName.textContent = seg.name;
    tooltipCount.textContent = `${seg.count} ${window.i18n.t(seg.count === 1 ? 'stats.task' : 'stats.tasks')}`;
    tooltip.classList.add('visible');
    visuals.forEach(v => {
      v.style.opacity = v.getAttribute('data-index') === String(index) ? '1' : '0.25';
    });
  }

  function resetSegments() {
    tooltip.classList.remove('visible');
    visuals.forEach(v => { v.style.opacity = '1'; });
  }

  // Angle-based hover detection on the chart wrapper
  function getSegmentAtAngle(e) {
    const rect = chartWrapper.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const outerR = rect.width / 2;
    const innerR = outerR * 0.55;

    // Check if mouse is within the donut ring area
    if (dist < innerR || dist > outerR) return -1;

    // Calculate angle from top (12 o'clock), clockwise
    let angle = Math.atan2(dx, -dy) * (180 / Math.PI);
    if (angle < 0) angle += 360;

    // Find which segment this angle belongs to
    let cumulative = 0;
    for (let i = 0; i < segments.length; i++) {
      cumulative += segments[i].percent * 3.6; // percent to degrees
      if (angle < cumulative) return i;
    }
    return segments.length - 1;
  }

  let activeIndex = -1;
  chartWrapper.addEventListener('mousemove', (e) => {
    if (totalTasks === 0) return;
    const idx = getSegmentAtAngle(e);
    if (idx >= 0) {
      if (idx !== activeIndex) {
        activeIndex = idx;
        highlightSegment(idx);
      }
      const rect = chartWrapper.getBoundingClientRect();
      tooltip.style.left = (e.clientX - rect.left + 14) + 'px';
      tooltip.style.top = (e.clientY - rect.top - 24) + 'px';
      chartWrapper.style.cursor = 'pointer';
    } else {
      if (activeIndex !== -1) {
        activeIndex = -1;
        resetSegments();
      }
      chartWrapper.style.cursor = '';
    }
  });

  chartWrapper.addEventListener('mouseleave', () => {
    activeIndex = -1;
    resetSegments();
    chartWrapper.style.cursor = '';
  });

  // Legend item hover
  statsView.querySelectorAll('.stats-legend-item').forEach(item => {
    item.addEventListener('mouseenter', () => {
      const idx = parseInt(item.getAttribute('data-index'));
      highlightSegment(idx);
      tooltip.style.left = '50%';
      tooltip.style.top = '-10px';
    });
    item.addEventListener('mouseleave', resetSegments);
  });

  return statsView;
}

if (statsBtn) {
  statsBtn.onclick = () => {
    const board = store.getActiveBoard();
    if (!board) return;

    if (statsOpen) {
      statsOpen = false;
      statsBtn.classList.remove('settings-active');
      renderActiveBoard(true);
    } else {
      statsOpen = true;
      statsBtn.classList.add('settings-active');
      columnsContainer.innerHTML = '';
      
      if (addColumnBtn) addColumnBtn.classList.add('hidden');
      if (boardSearchContainer) boardSearchContainer.classList.add('hidden');

      const emptyState = boardView.querySelector('.board-empty-state');
      if (emptyState) emptyState.remove();
      const existingStats = boardView.querySelector('.board-stats-view');
      if (existingStats) existingStats.remove();

      boardView.appendChild(window.board_stats.create_view(board, buildStatsView(board), window.task_panel.open));
    }
  };
}

// --- HOME VIEW LOGIC ---
if (homeNavBtn) {
  homeNavBtn.onclick = () => {
    store.setActiveBoard(null);
    renderBoards();
    renderActiveBoard();
  };
}

// --- SETTINGS VIEW LOGIC ---
if (settingsBtn) {
  settingsBtn.onclick = () => {
    const isCurrentlyOpen = !settingsView.classList.contains('hidden');
    
    if (isCurrentlyOpen) {
      // Close settings
      settingsView.classList.add('hidden');
      settingsBtn.classList.remove('settings-active');
      renderActiveBoard();
    } else {
      // Open settings
      if (boardView) boardView.classList.add('hidden');
      if (homeView) homeView.classList.add('hidden');
      if (homeNavBtn) homeNavBtn.classList.remove('active');
      
      settingsView.classList.remove('hidden');
      settingsBtn.classList.add('settings-active');
      
      boardTitleDisplay.classList.remove('hidden');
      boardTitleEdit.classList.add('hidden');
      set_page_title('settings.title');
      editBoardTitleBtn.classList.add('hidden');
      if (addColumnBtn) addColumnBtn.classList.add('hidden');
      if (boardSearchContainer) boardSearchContainer.classList.add('hidden');
      if (statsBtn) statsBtn.classList.add('hidden');
      if (extrasBtn) extrasBtn.classList.add('hidden');
      if (collaboratorsBtn) collaboratorsBtn.classList.add('hidden');
    }
  };
}

// Settings Password Logic
const settingsNewPasswordInput = document.getElementById('settings-new-password');
const settingsPasswordError = document.getElementById('settings-password-error');
const btnChangePassword = document.getElementById('btn-change-password');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()_+={}\[\]:;"'<>,.?/\\|~`\-]).{8,}$/;
const RESEND_DELAY_SECONDS = 60;

function get_account_email() {
  const stored_user = localStorage.getItem('sydex_user');
  return stored_user ? JSON.parse(stored_user).email || '' : '';
}

function create_password_reset({ elements, text_keys, get_email, on_success }) {
  const { status, request_step, confirm_step, send_btn, resend_btn, code_input, password_input, password_error, submit_btn } = elements;
  let reset_email = '';
  let pending_action = null;
  let seconds_until_resend = 0;
  let resend_timer = null;
  let session_id = 0;

  const render = () => {
    const is_code_sent = reset_email !== '';
    const is_busy = pending_action !== null;
    status.textContent = is_code_sent
      ? window.i18n.t(text_keys.sent, { email: reset_email })
      : window.i18n.t(text_keys.intro);
    request_step.classList.toggle('hidden', is_code_sent);
    confirm_step.classList.toggle('hidden', !is_code_sent);
    resend_btn.classList.toggle('hidden', !is_code_sent);
    send_btn.textContent = window.i18n.t(pending_action === 'send' ? 'reset.sending' : 'reset.send');
    submit_btn.textContent = window.i18n.t(pending_action === 'submit' ? 'reset.submitting' : 'reset.submit');
    resend_btn.textContent = seconds_until_resend > 0
      ? window.i18n.t('reset.resendIn', { seconds: seconds_until_resend })
      : window.i18n.t('reset.resend');
    send_btn.disabled = is_busy;
    submit_btn.disabled = is_busy;
    resend_btn.disabled = is_busy || seconds_until_resend > 0;
  };

  const stop_resend_countdown = () => {
    clearInterval(resend_timer);
    seconds_until_resend = 0;
  };

  const start_resend_countdown = () => {
    stop_resend_countdown();
    seconds_until_resend = RESEND_DELAY_SECONDS;
    resend_timer = setInterval(() => {
      seconds_until_resend -= 1;
      if (seconds_until_resend <= 0) stop_resend_countdown();
      render();
    }, 1000);
  };

  const reset = () => {
    session_id += 1;
    stop_resend_countdown();
    reset_email = '';
    pending_action = null;
    code_input.value = '';
    password_input.value = '';
    validateInput(password_input, password_error, PASSWORD_PATTERN);
    render();
  };

  const run_action = async (action_name, action) => {
    if (pending_action) return false;
    const action_session_id = session_id;
    pending_action = action_name;
    render();
    try {
      await action();
      return action_session_id === session_id;
    } catch (err) {
      if (action_session_id === session_id) {
        notify(window.i18n.t(`reset.error.${err.error_code || 'offline'}`), 'error', 5000);
      }
      return false;
    } finally {
      if (action_session_id === session_id) {
        pending_action = null;
        render();
      }
    }
  };

  const send_code = async (email) => {
    if (!EMAIL_PATTERN.test(email)) {
      notify(window.i18n.t('reset.error.invalid_email'), 'warning');
      return;
    }
    const is_sent = await run_action('send', () => window.api.request_password_reset(email, window.i18n.getLanguage()));
    if (!is_sent) return;
    reset_email = email;
    code_input.value = '';
    start_resend_countdown();
    render();
    code_input.focus();
  };

  const submit = async () => {
    const code = code_input.value.trim();
    const new_password = password_input.value;
    if (!code) {
      notify(window.i18n.t('reset.codeRequired'), 'warning');
      return;
    }
    if (!PASSWORD_PATTERN.test(new_password)) {
      notify(window.i18n.t('reset.error.weak_password'), 'error', 5000);
      return;
    }
    const email = reset_email;
    const is_updated = await run_action('submit', () => window.api.confirm_password_reset(email, code, new_password));
    if (!is_updated) return;
    reset();
    on_success(email);
  };

  const request_code = () => send_code(get_email().trim());

  send_btn.onclick = request_code;
  resend_btn.onclick = () => send_code(reset_email);
  submit_btn.onclick = submit;
  password_input.addEventListener('input', () => validateInput(password_input, password_error, PASSWORD_PATTERN));
  [code_input, password_input].forEach(input => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });
  });
  window.addEventListener('languageChanged', render);
  render();

  return { reset, request_code };
}

const settings_password_reset = create_password_reset({
  elements: {
    status: document.getElementById('settings-reset-status'),
    request_step: document.getElementById('settings-reset-send'),
    confirm_step: document.getElementById('settings-reset-confirm'),
    send_btn: document.getElementById('settings-reset-send'),
    resend_btn: document.getElementById('settings-reset-resend'),
    code_input: document.getElementById('settings-reset-code'),
    password_input: settingsNewPasswordInput,
    password_error: settingsPasswordError,
    submit_btn: btnChangePassword
  },
  text_keys: { intro: 'reset.settingsIntro', sent: 'reset.settingsSent' },
  get_email: get_account_email,
  on_success: () => notify(window.i18n.t('reset.done'), 'success')
});

// Custom Theme Dropdown Logic
const themeDropdown = document.getElementById('theme-dropdown');
const themeSelected = document.getElementById('theme-selected');
const themeOptions = document.getElementById('theme-options');

if (themeDropdown && themeSelected && themeOptions) {
  themeSelected.onclick = (e) => {
    e.stopPropagation();
    themeDropdown.classList.toggle('open');
  };

  const options = themeOptions.querySelectorAll('.dropdown-option');
  options.forEach(option => {
    const is_saved_theme = option.dataset.value === window.theme_manager.get_theme();
    option.classList.toggle('active', is_saved_theme);
    if (is_saved_theme) set_dropdown_label(themeSelected.querySelector('span'), option);
  });
  options.forEach(option => {
    option.onclick = () => {
      // Update active class
      options.forEach(o => o.classList.remove('active'));
      option.classList.add('active');
      
      // Update selected text
      set_dropdown_label(themeSelected.querySelector('span'), option);
      
      // Close dropdown
      themeDropdown.classList.remove('open');
      
      // Apply theme change
      window.theme_manager.set_theme(option.dataset.value);
    };
  });

  // Close dropdown when clicking outside
  document.addEventListener('click', (e) => {
    if (!themeDropdown.contains(e.target)) {
      themeDropdown.classList.remove('open');
    }
  });
}

// Custom Language Dropdown Logic
const langDropdown = document.getElementById('lang-dropdown');
const langSelected = document.getElementById('lang-selected');
const langOptions = document.getElementById('lang-options');

if (langDropdown && langSelected && langOptions) {
  // Load saved language
  const savedLang = window.i18n ? window.i18n.getLanguage() : 'en';
  const langOpts = langOptions.querySelectorAll('.dropdown-option');
  langOpts.forEach(o => {
    o.classList.toggle('active', o.dataset.value === savedLang);
    if (o.dataset.value === savedLang) {
      langSelected.querySelector('span').textContent = o.textContent;
    }
  });

  langSelected.onclick = (e) => {
    e.stopPropagation();
    langDropdown.classList.toggle('open');
  };

  langOpts.forEach(option => {
    option.onclick = () => {
      // Update active class
      langOpts.forEach(o => o.classList.remove('active'));
      option.classList.add('active');
      
      // Update selected text
      langSelected.querySelector('span').textContent = option.textContent;
      
      // Close dropdown
      langDropdown.classList.remove('open');
      
      // Apply language change
      if (window.i18n) {
        window.i18n.setLanguage(option.dataset.value);
        if (window.electronAPI && window.electronAPI.saveSettings) {
          window.electronAPI.getSettings().then(settings => {
            window.electronAPI.saveSettings({ ...settings, language: option.dataset.value });
          }).catch(err => console.error('Failed to save language setting:', err));
        }
      }
    };
  });

  // Close dropdown when clicking outside
  document.addEventListener('click', (e) => {
    if (!langDropdown.contains(e.target)) {
      langDropdown.classList.remove('open');
    }
  });
}

// Custom Startup Location Dropdown Logic
const startupDropdown = document.getElementById('startup-dropdown');
const startupSelected = document.getElementById('startup-selected');
const startupOptionsEl = document.getElementById('startup-options');

if (startupDropdown && startupSelected && startupOptionsEl) {
  // Load saved preference
  const savedStartup = localStorage.getItem('sydex-startup-location') || 'home';
  const startupOpts = startupOptionsEl.querySelectorAll('.dropdown-option');
  startupOpts.forEach(o => {
    o.classList.toggle('active', o.dataset.value === savedStartup);
    if (o.dataset.value === savedStartup) {
      set_dropdown_label(startupSelected.querySelector('span'), o);
    }
  });

  startupSelected.onclick = (e) => {
    e.stopPropagation();
    startupDropdown.classList.toggle('open');
  };

  startupOpts.forEach(option => {
    option.onclick = () => {
      startupOpts.forEach(o => o.classList.remove('active'));
      option.classList.add('active');
      set_dropdown_label(startupSelected.querySelector('span'), option);
      startupDropdown.classList.remove('open');
      localStorage.setItem('sydex-startup-location', option.dataset.value);
      notify(window.i18n.t('notify.startupLocationUpdated'), 'success', 2000);
    };
  });

  document.addEventListener('click', (e) => {
    if (!startupDropdown.contains(e.target)) {
      startupDropdown.classList.remove('open');
    }
  });
}

// Custom Close Behavior Dropdown Logic
const closeDropdown = document.getElementById('close-dropdown');
const closeSelected = document.getElementById('close-selected');
const closeOptionsEl = document.getElementById('close-options');

if (closeDropdown && closeSelected && closeOptionsEl) {
  if (window.electronAPI && window.electronAPI.getSettings) {
    window.electronAPI.getSettings()
      .then(settings => {
        const savedClose = settings.closeBehavior || 'exit'; // Default is exit
        const closeOpts = closeOptionsEl.querySelectorAll('.dropdown-option');
        closeOpts.forEach(o => {
          o.classList.toggle('active', o.dataset.value === savedClose);
          if (o.dataset.value === savedClose) {
            closeSelected.querySelector('span').textContent = o.textContent;
            closeSelected.querySelector('span').setAttribute('data-i18n', o.getAttribute('data-i18n'));
          }
        });
      })
      .catch(err => console.warn('Failed to load close behavior settings:', err));
  }

  closeSelected.onclick = (e) => {
    e.stopPropagation();
    closeDropdown.classList.toggle('open');
  };

  const closeOpts = closeOptionsEl.querySelectorAll('.dropdown-option');
  closeOpts.forEach(option => {
    option.onclick = async () => {
      closeOpts.forEach(o => o.classList.remove('active'));
      option.classList.add('active');
      closeSelected.querySelector('span').textContent = option.textContent;
      closeSelected.querySelector('span').setAttribute('data-i18n', option.getAttribute('data-i18n'));
      closeDropdown.classList.remove('open');
      
      const behavior = option.dataset.value;
      try {
        if (window.electronAPI && window.electronAPI.saveSettings) {
          const currentSettings = await window.electronAPI.getSettings().catch(() => ({}));
          await window.electronAPI.saveSettings({ ...currentSettings, closeBehavior: behavior });
          notify(window.i18n.t('notify.closeBehaviorUpdated'), 'success', 2000);
        }
      } catch (err) {
        console.error('Failed to save close behavior settings:', err);
        notify(window.i18n.t('notify.settingFailed'), 'error');
      }
    };
  });

  document.addEventListener('click', (e) => {
    if (!closeDropdown.contains(e.target)) {
      closeDropdown.classList.remove('open');
    }
  });
}

// Hardware Acceleration Toggle Logic
const hwAccelToggle = document.getElementById('settings-hardware-accel');
const runOnStartupToggle = document.getElementById('settings-run-on-startup');

if (hwAccelToggle || runOnStartupToggle) {
  if (window.electronAPI && window.electronAPI.getSettings) {
    // Load initial state safely
    window.electronAPI.getSettings()
      .then(settings => {
        if (hwAccelToggle) hwAccelToggle.checked = settings.hardwareAcceleration !== false; // true by default
        if (runOnStartupToggle) runOnStartupToggle.checked = settings.runOnStartup === true; // false by default
      })
      .catch(err => console.warn('Failed to load settings:', err));

    hwAccelToggle.addEventListener('change', async (e) => {
      const isEnabled = e.target.checked;
      try {
        await window.electronAPI.saveSettings({ hardwareAcceleration: isEnabled });
        openConfirmModal(
          window.i18n.t('confirm.restartTitle'),
          window.i18n.t('confirm.restartMessage'),
          () => window.electronAPI.relaunchApp(),
          null, null,
          window.i18n.t('confirm.restartNow'),
          window.i18n.t('confirm.later')
        );
      } catch (err) {
        console.error('Failed to save hardware acceleration settings:', err);
      }
    });

    if (runOnStartupToggle) {
      runOnStartupToggle.addEventListener('change', async (e) => {
        const isEnabled = e.target.checked;
        try {
          // Keep hardwareAcceleration state alongside runOnStartup
          const currentSettings = await window.electronAPI.getSettings().catch(() => ({}));
          await window.electronAPI.saveSettings({ ...currentSettings, runOnStartup: isEnabled });
          
          notify(window.i18n.t(isEnabled ? 'notify.startupEnabled' : 'notify.startupDisabled'), 'success');
        } catch (err) {
          console.error('Failed to save run on startup settings:', err);
          notify(window.i18n.t('notify.settingFailed'), 'error');
        }
      });
    }
  } else {
    // Fallback if preload script hasn't updated yet (requires full app restart first)
    hwAccelToggle.addEventListener('change', (e) => {
      e.preventDefault();
      // Revert the toggle visually
      hwAccelToggle.checked = !e.target.checked;
      openConfirmModal(
        window.i18n.t('confirm.restartTitle'),
        window.i18n.t('confirm.reopenMessage'),
        () => {
          if (window.electronAPI && window.electronAPI.relaunchApp) {
            window.electronAPI.relaunchApp();
          } else {
            notify(window.i18n.t('notify.reopenManually'), 'warning', 5000);
          }
        },
        null, null,
        window.i18n.t('confirm.gotIt'),
        window.i18n.t('modal.cancel')
      );
    });
  }
}

// Permissions Toggle Logic
const permEmailsToggle = document.getElementById('settings-perm-emails');
const permTelemetryToggle = document.getElementById('settings-perm-telemetry');

async function loadPermissions() {
  if (!window.api.token) return;
  try {
    const perms = await window.api.getPermissions();
    if (permEmailsToggle) permEmailsToggle.checked = perms.permEmails === 1;
    if (permTelemetryToggle) permTelemetryToggle.checked = perms.permTelemetry === 1;
  } catch (err) {
    console.warn('Failed to load permissions:', err);
  }
}

if (permEmailsToggle) {
  permEmailsToggle.addEventListener('change', async (e) => {
    try {
      await window.api.updatePermissions({ permEmails: e.target.checked ? 1 : 0 });
      notify(window.i18n.t(e.target.checked ? 'notify.emailsEnabled' : 'notify.emailsDisabled'), 'success');
    } catch (err) {
      e.target.checked = !e.target.checked;
      notify(window.i18n.t('notify.settingFailed'), 'error');
    }
  });
}

if (permTelemetryToggle) {
  permTelemetryToggle.addEventListener('change', async (e) => {
    try {
      await window.api.updatePermissions({ permTelemetry: e.target.checked ? 1 : 0 });
      notify(window.i18n.t(e.target.checked ? 'notify.telemetryEnabled' : 'notify.telemetryDisabled'), 'success');
    } catch (err) {
      e.target.checked = !e.target.checked;
      notify(window.i18n.t('notify.settingFailed'), 'error');
    }
  });
}

function createInlineColumn() {
  const board_id = store.data.activeBoardId;
  const existing = columnsContainer.querySelector('.inline-new-column');
  if (existing) existing.remove();

  const div = document.createElement('div');
  div.className = 'column inline-new-column';
  div.style.padding = '15px';
  div.style.animation = 'inlineSlideIn 0.2s ease-out';
  div.style.display = 'flex';
  div.style.flexDirection = 'column';
  div.style.gap = '10px';
  div.style.height = 'max-content';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'inline-edit-input';
  input.placeholder = window.i18n.t('placeholder.categoryName');
  input.maxLength = 30;
  input.style.cssText = 'width:100%; font-size:15px; font-weight:500; padding:4px 0; background:transparent; border:none; border-bottom:2px solid var(--primary-color); outline:none; color:var(--text-main);';

  const actionsDiv = document.createElement('div');
  actionsDiv.style.cssText = 'display:flex; gap:8px; align-items:center; margin-top:5px;';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'primary-btn';
  saveBtn.style.padding = '6px 12px';
  saveBtn.textContent = window.i18n.t('context.addCategory');

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'icon-btn';
  cancelBtn.style.color = 'var(--text-muted)';
  cancelBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  actionsDiv.appendChild(saveBtn);
  actionsDiv.appendChild(cancelBtn);

  div.appendChild(input);
  div.appendChild(actionsDiv);
  
  columnsContainer.appendChild(div);
  
  // Scroll to the right
  const boardView = document.getElementById('board-view');
  boardView.scrollLeft = boardView.scrollWidth;
  
  input.focus();

  let saved = false;
  const saveInlineCol = () => {
    if (saved) return;
    saved = true;
    const text = input.value.trim();
    if (text) {
      div.style.transition = 'all 0.2s ease';
      div.style.opacity = '0';
      div.style.transform = 'scale(0.95)';
      setTimeout(() => {
        div.remove();
        store.addColumn(text, board_id);
        if (store.data.activeBoardId !== board_id) {
          flush_pending_sync();
          return;
        }
        
        // Animate empty state out before re-rendering
        const emptyState = boardView.querySelector('.board-empty-state');
        if (emptyState) {
          // Must clear the CSS animation first (forwards fill-mode overrides inline styles)
          emptyState.style.animation = 'none';
          emptyState.style.opacity = '1';
          void emptyState.offsetWidth; // Force reflow
          emptyState.style.transition = 'all 0.3s ease-in';
          emptyState.style.opacity = '0';
          emptyState.style.transform = 'translate(-50%, -50%) scale(0.9)';
          setTimeout(() => {
            emptyState.remove();
            renderActiveBoard();
          }, 300);
        } else {
          renderActiveBoard();
        }
      }, 180);
    } else {
      cancelInline();
    }
  };

  const cancelInline = () => {
    saved = true;
    div.style.animation = 'inlineFadeOut 0.15s ease forwards';
    setTimeout(() => {
      div.remove();
      flush_pending_sync();
    }, 150);
  };

  saveBtn.onclick = (e) => { e.stopPropagation(); saveInlineCol(); };
  cancelBtn.onclick = (e) => { e.stopPropagation(); cancelInline(); };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { 
      e.preventDefault(); 
      saveInlineCol(); 
    }
    if (e.key === 'Escape') cancelInline();
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (!saved) saveInlineCol();
    }, 150);
  });
}

function createInlineBoard(folderId) {
  const existing = boardList.querySelector('.inline-new-board');
  if (existing) existing.remove();

  const li = document.createElement('li');
  li.className = 'board-item inline-new-board';
  if (folderId) {
    li.style.marginLeft = '15px';
    li.style.width = 'auto';
  }

  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'display:flex; align-items:center; gap:8px; width:100%;';

  const dot = document.createElement('div');
  dot.style.cssText = 'width:6px; height:6px; border-radius:50%; background:var(--primary-color); flex-shrink:0;';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'inline-edit-input';
  input.placeholder = window.i18n.t('placeholder.boardName');
  input.maxLength = 20;
  input.style.cssText = 'width:100%; font-size:14px; padding:0; background:transparent; border-bottom:1px solid var(--primary-color) !important;';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'icon-btn';
  saveBtn.style.cssText = 'flex-shrink:0; color:var(--primary-color);';
  saveBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'icon-btn';
  cancelBtn.style.cssText = 'flex-shrink:0; color:var(--text-muted);';
  cancelBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  wrapper.appendChild(dot);
  wrapper.appendChild(input);
  wrapper.appendChild(saveBtn);
  wrapper.appendChild(cancelBtn);
  li.appendChild(wrapper);

  // Insert at top or after folder's last board
  if (folderId) {
    const targetFolder = boardList.querySelector(`.folder-item[data-folder-id="${folderId}"]`);
    if (targetFolder) {
      const nestedList = targetFolder.querySelector('.folder-boards-list');
      if (nestedList) {
        nestedList.appendChild(li);
      } else {
        boardList.appendChild(li); // Fallback
      }
    } else {
      boardList.appendChild(li); // Fallback
    }
  } else {
    boardList.insertBefore(li, boardList.firstChild);
  }

  input.focus();

  let saved = false;
  const saveInlineBoard = () => {
    if (saved) return;
    saved = true;
    const name = input.value.trim();
    if (name) {
      // Animate out first, then create
      li.style.transition = 'all 0.2s ease';
      li.style.opacity = '0';
      li.style.transform = 'scale(0.95)';
      setTimeout(() => {
        li.remove();
        const newBoard = store.addBoard(name, folderId);
        renderBoards();
        renderActiveBoard();
        // Find and animate the new board item
        const newItem = boardList.querySelector('.board-item.active');
        if (newItem) {
          newItem.classList.add('board-just-created');
          setTimeout(() => newItem.classList.remove('board-just-created'), 500);
        }
      }, 180);
    } else {
      li.style.animation = 'inlineFadeOut 0.15s ease forwards';
      setTimeout(() => { li.remove(); flush_pending_sync(); }, 150);
    }
  };

  const cancelInline = () => {
    saved = true;
    li.style.animation = 'inlineFadeOut 0.15s ease forwards';
    setTimeout(() => { li.remove(); flush_pending_sync(); }, 150);
  };

  saveBtn.onclick = (e) => { e.stopPropagation(); saveInlineBoard(); };
  cancelBtn.onclick = (e) => { e.stopPropagation(); cancelInline(); };

  input.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); saveInlineBoard(); }
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancelInline();
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (!saved) saveInlineBoard();
    }, 150);
  });
}

function createInlineFolder() {
  const existing = boardList.querySelector('.inline-new-folder');
  if (existing) existing.remove();

  const li = document.createElement('li');
  li.className = 'folder-item inline-new-folder';
  li.style.padding = '8px 15px';
  li.style.animation = 'inlineSlideIn 0.2s ease-out';

  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'display:flex; align-items:center; gap:8px; width:100%;';

  const icon = document.createElement('div');
  icon.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--primary-color)" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>';
  icon.style.cssText = 'flex-shrink:0; display:flex;';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'inline-edit-input';
  input.placeholder = window.i18n.t('placeholder.folderName');
  input.maxLength = 20;
  input.style.cssText = 'width:100%; font-size:13px; padding:0; background:transparent; font-weight:600; border-bottom:1px solid var(--primary-color) !important;';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'icon-btn';
  saveBtn.style.cssText = 'flex-shrink:0; color:var(--primary-color);';
  saveBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'icon-btn';
  cancelBtn.style.cssText = 'flex-shrink:0; color:var(--text-muted);';
  cancelBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  wrapper.appendChild(icon);
  wrapper.appendChild(input);
  wrapper.appendChild(saveBtn);
  wrapper.appendChild(cancelBtn);
  li.appendChild(wrapper);

  boardList.insertBefore(li, boardList.firstChild);
  input.focus();

  let saved = false;
  const saveInlineFolder = () => {
    if (saved) return;
    saved = true;
    const name = input.value.trim();
    if (name) {
      li.style.transition = 'all 0.2s ease';
      li.style.opacity = '0';
      li.style.transform = 'scale(0.95)';
      setTimeout(() => {
        li.remove();
        store.addFolder(name);
        renderBoards();
        flush_pending_sync();
      }, 180);
    } else {
      li.style.animation = 'inlineFadeOut 0.15s ease forwards';
      setTimeout(() => { li.remove(); flush_pending_sync(); }, 150);
    }
  };

  const cancelInline = () => {
    saved = true;
    li.style.animation = 'inlineFadeOut 0.15s ease forwards';
    setTimeout(() => { li.remove(); flush_pending_sync(); }, 150);
  };

  saveBtn.onclick = (e) => { e.stopPropagation(); saveInlineFolder(); };
  cancelBtn.onclick = (e) => { e.stopPropagation(); cancelInline(); };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveInlineFolder();
    if (e.key === 'Escape') cancelInline();
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (!saved) saveInlineFolder();
    }, 150);
  });
}

function createInlineJoinBoard() {
  const existing = boardList.querySelector('.inline-join-board');
  if (existing) existing.remove();

  const li = document.createElement('li');
  li.className = 'board-item inline-join-board';
  li.style.padding = '8px 15px';
  li.style.animation = 'inlineSlideIn 0.2s ease-out';

  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'display:flex; align-items:center; gap:8px; width:100%;';

  const icon = document.createElement('div');
  icon.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--primary-color)" stroke-width="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>';
  icon.style.cssText = 'flex-shrink:0; display:flex;';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'inline-edit-input';
  input.placeholder = window.i18n.t('placeholder.inviteCode');
  input.maxLength = 10;
  input.style.cssText = 'width:100%; font-size:13px; padding:0; background:transparent; font-weight:600; border-bottom:1px solid var(--primary-color) !important;';

  const joinBtn = document.createElement('button');
  joinBtn.className = 'icon-btn tooltip-btn';
  joinBtn.dataset.tooltip = window.i18n.t('tooltip.join');
  joinBtn.style.cssText = 'flex-shrink:0; color:var(--primary-color);';
  joinBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'icon-btn tooltip-btn';
  cancelBtn.dataset.tooltip = window.i18n.t('modal.cancel');
  cancelBtn.style.cssText = 'flex-shrink:0; color:var(--text-muted);';
  cancelBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  wrapper.appendChild(icon);
  wrapper.appendChild(input);
  wrapper.appendChild(joinBtn);
  wrapper.appendChild(cancelBtn);
  li.appendChild(wrapper);

  boardList.insertBefore(li, boardList.firstChild);
  input.focus();

  let processing = false;
  const submitJoin = () => {
    if (processing) return;
    processing = true;
    const code = input.value.trim();
    if (code) {
      input.disabled = true;
      icon.innerHTML = '<div class="spinner" style="width:14px; height:14px; border:2px solid var(--primary-color); border-top-color:transparent; border-radius:50%; animation:spin 1s linear infinite;"></div>';
      
      window.api.joinBoard(code).then(res => {
        notify(window.i18n.t('notify.joinedBoard'), 'success');
        return store.load();
      }).then(() => {
        li.remove();
        renderBoards();
        renderActiveBoard();
      }).catch(err => {
        notify(get_error_text(err, 'serverError.Server error'), 'error');
        input.disabled = false;
        processing = false;
        icon.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--primary-color)" stroke-width="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>';
        input.focus();
      });
    } else {
      li.style.animation = 'inlineFadeOut 0.15s ease forwards';
      setTimeout(() => { li.remove(); flush_pending_sync(); }, 150);
    }
  };

  const cancelInline = () => {
    processing = true;
    li.style.animation = 'inlineFadeOut 0.15s ease forwards';
    setTimeout(() => { li.remove(); flush_pending_sync(); }, 150);
  };

  joinBtn.onclick = (e) => { e.stopPropagation(); submitJoin(); };
  cancelBtn.onclick = (e) => { e.stopPropagation(); cancelInline(); };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitJoin();
    if (e.key === 'Escape') cancelInline();
  });
}

function createInlineTask(columnId, taskList) {
  // Remove existing if any
  const existing = taskList.querySelector('.inline-new-task');
  if (existing) existing.remove();
  
  // Remove empty state message if it exists
  const emptyMsg = taskList.querySelector('.empty-column-msg');
  if (emptyMsg) emptyMsg.style.display = 'none';

  const div = document.createElement('div');
  div.className = 'task-card inline-new-task';
  div.style.padding = '8px';
  div.style.animation = 'inlineSlideIn 0.2s ease-out';
  div.style.display = 'flex';
  div.style.flexDirection = 'column';
  div.style.alignItems = 'stretch';
  div.style.gap = '6px';

  const input = document.createElement('textarea');
  input.className = 'inline-edit-input';
  input.placeholder = window.i18n.t('placeholder.taskDescription');
  input.maxLength = 600;
  input.style.cssText = 'width:100%; font-size:14px; padding:0; background:transparent; border:none; outline:none; color:var(--text-main); resize:none; overflow:hidden; min-height:20px; height:20px; transition: height 0.15s ease;';
  
  // Auto-resize textarea with animation
  input.addEventListener('input', function() {
    const currentHeight = this.style.height;
    this.style.transition = 'none';
    this.style.height = '20px';
    const newHeight = this.scrollHeight + 'px';
    this.style.height = currentHeight;
    this.offsetHeight; // Force reflow
    this.style.transition = 'height 0.15s ease';
    this.style.height = newHeight;
  });

  const actionsDiv = document.createElement('div');
  actionsDiv.style.cssText = 'display:flex; flex-direction:column; gap:4px;';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'icon-btn';
  saveBtn.style.cssText = 'color:var(--primary-color);';
  saveBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'icon-btn';
  cancelBtn.style.cssText = 'color:var(--text-muted);';
  cancelBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  actionsDiv.appendChild(saveBtn);
  actionsDiv.appendChild(cancelBtn);

  const topRow = document.createElement('div');
  topRow.style.cssText = 'display:flex; align-items:center; gap:6px; width:100%;';
  topRow.appendChild(input);
  topRow.appendChild(actionsDiv);

  const priorityRow = document.createElement('div');
  priorityRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; width:100%; margin-top:6px; border-top:1px solid rgba(var(--overlay-rgb), 0.05); padding-top:6px;';
  
  const priorityLabel = document.createElement('span');
  priorityLabel.textContent = window.i18n ? window.i18n.t('priority.label') : 'Priority:';
  priorityLabel.style.cssText = 'font-size:11px; color:var(--text-muted); font-weight:500;';
  
  const select = createCustomPriorityDropdown('none');
  
  priorityRow.appendChild(priorityLabel);
  priorityRow.appendChild(select);

  const due_field = window.due_dates.create_field(null, () => input.focus());

  div.appendChild(topRow);
  div.appendChild(priorityRow);
  div.appendChild(due_field);

  let assigneeSelect = null;
  const board = store.getActiveBoard();
  if (board && (board.hasCollaborators || board.isShared)) {
    const assigneeRow = document.createElement('div');
    assigneeRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; width:100%; margin-top:6px; border-top:1px solid rgba(var(--overlay-rgb), 0.05); padding-top:6px;';
    
    const assigneeLabel = document.createElement('span');
    assigneeLabel.textContent = window.i18n ? window.i18n.t('assignee.label') : 'Assignee:';
    assigneeLabel.style.cssText = 'font-size:11px; color:var(--text-muted); font-weight:500;';
    
    assigneeSelect = createCustomAssigneeDropdown('none');
    
    assigneeRow.appendChild(assigneeLabel);
    assigneeRow.appendChild(assigneeSelect);
    div.appendChild(assigneeRow);
  }

  taskList.prepend(div);
  
  // Scroll to top
  taskList.scrollTop = 0;
  
  input.focus();

  let saved = false;
  const saveInlineTask = () => {
    if (saved) return;
    saved = true;
    const text = input.value.trim();
    const priority = select.value;
    const assignee = assigneeSelect ? assigneeSelect.value : 'none';
    const due_date = due_field.value;
    if (text) {
      div.style.transition = 'all 0.2s ease';
      div.style.opacity = '0';
      div.style.transform = 'scale(0.95)';
      setTimeout(() => {
        div.remove();
        store.addTask(columnId, text, priority, assignee, due_date);
        renderActiveBoard();
        flush_pending_sync();
      }, 180);
    } else {
      cancelInline();
    }
  };

  const cancelInline = () => {
    saved = true;
    div.style.animation = 'inlineFadeOut 0.15s ease forwards';
    setTimeout(() => {
      div.remove();
      if (emptyMsg && taskList.querySelectorAll('.task-card').length === 0) {
        emptyMsg.style.display = '';
      }
      // Apply deferred sync if pending
      flush_pending_sync();
    }, 150);
  };

  saveBtn.onclick = (e) => { e.stopPropagation(); saveInlineTask(); };
  cancelBtn.onclick = (e) => { e.stopPropagation(); cancelInline(); };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { 
      e.preventDefault(); 
      saveInlineTask(); 
    }
    if (e.key === 'Escape') cancelInline();
  });
}

editBoardTitleBtn.onclick = () => {
  const board = store.getActiveBoard();
  const is_settings_open = !settingsView.classList.contains('hidden');
  if (board && !is_settings_open) {
    boardTitleDisplay.classList.add('hidden');
    boardTitleEdit.classList.remove('hidden');
    boardTitleInput.value = board.name;
    boardTitleInput.focus();
  }
};

activeBoardTitle.onclick = editBoardTitleBtn.onclick;
activeBoardTitle.style.cursor = 'text';

saveBoardTitleBtn.onclick = () => {
  const board = store.getActiveBoard();
  const newName = boardTitleInput.value.trim();
  if (board && newName) {
    store.updateBoardName(board.id, newName);
    renderBoards();
    renderActiveBoard();
  }
};

cancelBoardTitleBtn.onclick = () => {
  boardTitleDisplay.classList.remove('hidden');
  boardTitleEdit.classList.add('hidden');
  flush_pending_sync();
};

boardTitleInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') saveBoardTitleBtn.onclick();
});

boardTitleInput.addEventListener('blur', () => {
  setTimeout(() => {
    if (!boardTitleEdit.classList.contains('hidden')) {
      saveBoardTitleBtn.onclick();
    }
  }, 150);
});

const confirmAltYesBtn = document.getElementById('confirm-alt-yes-btn');

let confirmActionCallback = null;
let confirmAltActionCallback = null;

function openConfirmModal(title, message, callback, altText = null, altCallback = null, confirmText = window.i18n.t('modal.delete'), cancelText = window.i18n.t('modal.cancel')) {
  confirmTitle.textContent = title;
  confirmMessage.textContent = message;
  confirmActionCallback = callback;
  confirmYesBtn.textContent = confirmText;
  confirmCancelBtn.textContent = cancelText;

  if (altText && altCallback) {
    confirmAltYesBtn.textContent = altText;
    confirmAltYesBtn.classList.remove('hidden');
    confirmAltActionCallback = altCallback;
  } else {
    confirmAltYesBtn.classList.add('hidden');
    confirmAltActionCallback = null;
  }

  confirmOverlay.classList.remove('hidden');
}

function closeConfirmModal() {
  confirmOverlay.classList.add('hidden');
  confirmActionCallback = null;
  confirmAltActionCallback = null;
}

confirmCancelBtn.onclick = closeConfirmModal;
confirmYesBtn.onclick = () => {
  if (confirmActionCallback) confirmActionCallback();
  closeConfirmModal();
};
confirmAltYesBtn.onclick = () => {
  if (confirmAltActionCallback) confirmAltActionCallback();
  closeConfirmModal();
};

modalCancelBtn.onclick = closeModal;
modalSaveBtn.onclick = handleSaveModal;

modalInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') handleSaveModal();
});

// Sidebar resizing logic removed as sidebar is now fixed width

// --- PROFILE MENU ---
const profileMenuBtn = document.getElementById('profile-menu-btn');
const profilePopup = document.getElementById('profile-popup');

profileMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  profilePopup.classList.toggle('hidden');
  const extrasMenu = document.getElementById('extras-menu');
  if (extrasMenu && !extrasMenu.classList.contains('hidden')) {
    extrasMenu.classList.add('hidden');
  }
  const bgPickerPopup = document.getElementById('bg-picker-popup');
  if (bgPickerPopup && !bgPickerPopup.classList.contains('hidden')) {
    bgPickerPopup.classList.add('hidden');
  }
});

document.addEventListener('click', () => {
  profilePopup.classList.add('hidden');
});

profilePopup.addEventListener('click', (e) => {
  e.stopPropagation();
  profilePopup.classList.add('hidden');
});

// --- EXTRAS MENU & BACKGROUND PICKER ---
const extrasBtn = document.getElementById('extras-btn');
const extrasMenu = document.getElementById('extras-menu');
const showBgPickerBtn = document.getElementById('show-bg-picker-btn');
const bgPickerPopup = document.getElementById('bg-picker-popup');

if (extrasBtn && extrasMenu && bgPickerPopup) {
  const bgOptions = bgPickerPopup.querySelectorAll('.bg-option');
  const extrasAddCollabBtn = document.getElementById('extras-add-collab-btn');

  const updateActiveBgUI = (bg) => {
    bgOptions.forEach(btn => {
      if (btn.dataset.bg === bg) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  };

  extrasBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    extrasMenu.classList.toggle('hidden');
    bgPickerPopup.classList.add('hidden');
    
    const activeBoard = store.getActiveBoard();
    const extrasBannedBtn = document.getElementById('extras-banned-btn');

    if (extrasAddCollabBtn) {
      if (activeBoard && !activeBoard.isShared) {
        extrasAddCollabBtn.style.display = 'flex';
        extrasAddCollabBtn.previousElementSibling.style.display = 'block';
      } else {
        extrasAddCollabBtn.style.display = 'none';
        extrasAddCollabBtn.previousElementSibling.style.display = 'none';
      }
    }

    // Show Banned Users button only for owned boards that have bans
    if (extrasBannedBtn) {
      extrasBannedBtn.style.display = 'none';
      if (activeBoard && !activeBoard.isShared) {
        try {
          const data = await window.api.getBannedUsers(activeBoard.id);
          if (data.bannedUsers && data.bannedUsers.length > 0) {
            extrasBannedBtn.style.display = 'flex';
          }
        } catch (e) { /* ignore */ }
      }
    }

    if (!profilePopup.classList.contains('hidden')) {
      profilePopup.classList.add('hidden');
    }
  });

  if (extrasAddCollabBtn) {
    extrasAddCollabBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      extrasMenu.classList.add('hidden');
      const activeBoard = store.getActiveBoard();
      if (activeBoard && !activeBoard.isShared) {
        window.openInviteModal(activeBoard.id);
      }
    });
  }

  // Banned Users button click
  const extrasBannedBtn = document.getElementById('extras-banned-btn');
  if (extrasBannedBtn) {
    extrasBannedBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      extrasMenu.classList.add('hidden');
      const activeBoard = store.getActiveBoard();
      if (activeBoard && !activeBoard.isShared) {
        window.openManageCollaboratorsModal(activeBoard.id);
      }
    });
  }

  if (showBgPickerBtn) {
    showBgPickerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      extrasMenu.classList.add('hidden');
      const activeBoard = store.getActiveBoard();
      if (activeBoard) {
        updateActiveBgUI(activeBoard.background || '');
      }
      bgPickerPopup.classList.remove('hidden');
    });
  }

  document.addEventListener('click', () => {
    extrasMenu.classList.add('hidden');
    bgPickerPopup.classList.add('hidden');
  });

  extrasMenu.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  bgPickerPopup.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  bgOptions.forEach(btn => {
    btn.addEventListener('click', () => {
      const bg = btn.dataset.bg;
      const activeBoard = store.getActiveBoard();
      if (activeBoard) {
        store.setBoardBackground(activeBoard.id, bg);
        boardView.style.background = bg;
        boardView.dataset.tone = get_background_tone(bg);
        updateActiveBgUI(bg);
      }
    });
  });
}

// --- NOTIFICATION SYSTEM ---
const notifyContainer = document.getElementById('notify-container');

const NOTIFY_ICONS = {
  success: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
  warning: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
  error: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>'
};

function notify(message, type = 'info', duration = 2500, action = null) {
  const toast = document.createElement('div');
  toast.className = `notify-toast notify-${type}`;
  toast.innerHTML = `${NOTIFY_ICONS[type] || NOTIFY_ICONS.info}<span>${escape_html(message)}</span>`;
  
  if (action) {
    const btn = document.createElement('button');
    btn.className = 'notify-action-btn';
    btn.textContent = action.text;
    btn.onclick = (e) => {
      e.stopPropagation();
      action.onClick();
      // Instantly remove toast after action
      toast.classList.add('notify-out');
      toast.addEventListener('animationend', () => toast.remove());
    };
    toast.appendChild(btn);
  }
  
  notifyContainer.appendChild(toast);

  let timeoutId = setTimeout(() => {
    toast.classList.add('notify-out');
    toast.addEventListener('animationend', () => toast.remove());
  }, duration);
  
  // Pause timeout on hover if it has an action
  if (action) {
    toast.addEventListener('mouseenter', () => clearTimeout(timeoutId));
    toast.addEventListener('mouseleave', () => {
      timeoutId = setTimeout(() => {
        toast.classList.add('notify-out');
        toast.addEventListener('animationend', () => toast.remove());
      }, duration);
    });
  }

  // Right-click to dismiss
  toast.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    clearTimeout(timeoutId);
    toast.classList.add('notify-out');
    toast.addEventListener('animationend', () => toast.remove());
  });
}

// Ctrl+R refresh with notification
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key === 'r') {
    e.preventDefault();
    sessionStorage.setItem('sydex-refreshed', '1');
    location.reload();
  }
});

// Show refresh notification after reload
if (sessionStorage.getItem('sydex-refreshed')) {
  sessionStorage.removeItem('sydex-refreshed');
  setTimeout(() => notify(window.i18n.t('notify.refreshed'), 'success', 2500), 300);
}

// --- AUTH UI CAROUSEL LOGIC ---
const carouselSlides = document.querySelectorAll('.carousel-slide');
let currentSlide = 0;

if (carouselSlides.length > 0) {
  setInterval(() => {
    carouselSlides[currentSlide].classList.remove('active');
    currentSlide = (currentSlide + 1) % carouselSlides.length;
    carouselSlides[currentSlide].classList.add('active');
  }, 12000);
}

// --- AUTH UI LOGIC ---

const authTabsContainer = document.querySelector('.auth-tabs-container');
const registerUsernameInput = document.getElementById('register-username');
const usernameLiveError = document.getElementById('username-live-error');
const registerEmailInput = document.getElementById('register-email');
const emailLiveError = document.getElementById('email-live-error');
const registerPasswordInput = document.getElementById('register-password');
const passwordLiveError = document.getElementById('password-live-error');

// Password toggle functionality
const togglePasswordVisibility = (btn) => {
  const input = btn.previousElementSibling.previousElementSibling; // The input is before the label, which is before the button
  const eyeOpen = btn.querySelector('.eye-open');
  const eyeClosed = btn.querySelector('.eye-closed');
  
  if (input.type === 'password') {
    input.type = 'text';
    eyeOpen.classList.add('hidden');
    eyeClosed.classList.remove('hidden');
  } else {
    input.type = 'password';
    eyeOpen.classList.remove('hidden');
    eyeClosed.classList.add('hidden');
  }
};

document.querySelectorAll('.password-toggle-btn').forEach(btn => {
  btn.addEventListener('click', () => togglePasswordVisibility(btn));
});

const validateInput = (input, errorEl, regex) => {
  const value = input.value;
  if (value === '' || regex.test(value)) {
    errorEl.classList.add('hidden');
    input.parentElement.classList.remove('has-error');
    return true;
  } else {
    errorEl.classList.remove('hidden');
    input.parentElement.classList.add('has-error');
    return false;
  }
};

if (registerUsernameInput) {
  registerUsernameInput.addEventListener('input', () => {
    validateInput(registerUsernameInput, usernameLiveError, /^[a-zA-Z0-9]{8,}$/);
  });
}

if (registerEmailInput) {
  registerEmailInput.addEventListener('input', () => {
    validateInput(registerEmailInput, emailLiveError, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  });
}

if (registerPasswordInput) {
  registerPasswordInput.addEventListener('input', () => {
    validateInput(registerPasswordInput, passwordLiveError, /^(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()_+={}\[\]:;"'<>,.?/\\|~`\-]).{8,}$/);
  });
}

const form_reset = document.getElementById('form-reset');
const reset_email_input = document.getElementById('reset-email');
const login_email_input = document.getElementById('login-email');
const login_password_input = document.getElementById('login-password');

const auth_password_reset = create_password_reset({
  elements: {
    status: document.getElementById('auth-reset-status'),
    request_step: document.getElementById('auth-reset-request'),
    confirm_step: document.getElementById('auth-reset-confirm'),
    send_btn: document.getElementById('auth-reset-send'),
    resend_btn: document.getElementById('auth-reset-resend'),
    code_input: document.getElementById('reset-code'),
    password_input: document.getElementById('reset-password'),
    password_error: document.getElementById('reset-password-error'),
    submit_btn: document.getElementById('auth-reset-submit')
  },
  text_keys: { intro: 'reset.authIntro', sent: 'reset.authSent' },
  get_email: () => reset_email_input.value,
  on_success: (email) => {
    tabLogin.onclick();
    login_email_input.value = email;
    login_password_input.value = '';
    login_password_input.focus();
    notify(window.i18n.t('reset.doneSignIn'), 'success', 5000);
  }
});

function close_reset_form() {
  form_reset.classList.add('auth-hidden');
  auth_password_reset.reset();
}

function open_reset_form() {
  auth_password_reset.reset();
  reset_email_input.value = login_email_input.value;
  formLogin.classList.add('auth-hidden');
  form_reset.classList.remove('auth-hidden');
  reset_email_input.focus();
}

document.getElementById('btn-forgot-password').onclick = open_reset_form;
document.getElementById('btn-back-to-login').onclick = () => tabLogin.onclick();
reset_email_input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') auth_password_reset.request_code();
});

function submit_on_enter(inputs, button) {
  inputs.forEach(input => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') button.click();
    });
  });
}

submit_on_enter([login_email_input, login_password_input], btnLogin);
submit_on_enter([registerUsernameInput, registerEmailInput, registerPasswordInput], btnRegister);

tabLogin.onclick = () => {
  close_reset_form();
  if (authTabsContainer) authTabsContainer.classList.remove('register-active');
  tabLogin.classList.add('active');
  tabRegister.classList.remove('active');
  formLogin.classList.remove('auth-hidden');
  formRegister.classList.add('auth-hidden');
};

tabRegister.onclick = () => {
  close_reset_form();
  if (authTabsContainer) authTabsContainer.classList.add('register-active');
  tabRegister.classList.add('active');
  tabLogin.classList.remove('active');
  formRegister.classList.remove('auth-hidden');
  formLogin.classList.add('auth-hidden');
};

btnLogin.onclick = async () => {
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  if (!email || !password) return notify(window.i18n.t('notify.fillAllFields'), 'warning');

  if (btnLogin.disabled) return;
  btnLogin.disabled = true;
  btnLogin.textContent = window.i18n.t('auth.signingIn');
  try {
    await window.api.login(email, password);
    authScreen.style.opacity = '0';
    setTimeout(() => {
      authScreen.classList.add('hidden');
      authScreen.style.opacity = '1';
    }, 500);
    await store.load();
    window.api.connectSocket();
    renderBoards();
    renderActiveBoard();
    updateSidebarProfile();
    updateHomeGreeting(true);
    notify(window.i18n.t('notify.loggedIn'), 'success');
    loadPermissions();
  } catch (err) {
    notify(get_error_text(err, 'serverError.Server error'), 'error');
  } finally {
    btnLogin.textContent = window.i18n.t('auth.signIn');
    btnLogin.disabled = false;
  }
};

btnRegister.onclick = async () => {
  const username = document.getElementById('register-username').value;
  const email = document.getElementById('register-email').value;
  const password = document.getElementById('register-password').value;
  if (!username || !email || !password) return notify(window.i18n.t('notify.fillAllFields'), 'warning');

  const isUsernameValid = /^[a-zA-Z0-9]{8,}$/.test(username);
  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const isPasswordValid = /^(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()_+={}\[\]:;"'<>,.?/\\|~`\-]).{8,}$/.test(password);

  if (!isUsernameValid || !isEmailValid || !isPasswordValid) {
    return notify(window.i18n.t('notify.fixFormErrors'), 'error');
  }

  // Check if user already exists before proceeding to setup
  btnRegister.textContent = window.i18n.t('auth.checking');
  btnRegister.disabled = true;
  try {
    await window.api.checkUser(username, email);
    // User is available, show setup screen
    showSetupScreen({ username, email, password });
    authScreen.classList.add('hidden');
  } catch (err) {
    notify(get_error_text(err, 'serverError.Server error'), 'error');
  } finally {
    btnRegister.textContent = window.i18n.t('auth.createAccount');
    btnRegister.disabled = false;
  }
};

// --- Setup Screen Logic ---
function showSetupScreen(pendingCredentials) {
  const setupScreen = document.getElementById('setup-screen');
  if (!setupScreen) return;
  setupScreen.classList.remove('hidden');

  let selectedLang = window.i18n ? window.i18n.getLanguage() : 'en';
  let selectedTheme = window.theme_manager.get_theme();

  const step1 = document.getElementById('setup-step-1');
  const step2 = document.getElementById('setup-step-2');
  const step3 = document.getElementById('setup-step-3');
  const stepDots = setupScreen.querySelectorAll('.setup-step-dot');
  const stepLines = setupScreen.querySelectorAll('.setup-step-line');

  // Reset to step 1
  step1.classList.remove('hidden');
  step2.classList.add('hidden');
  step3.classList.add('hidden');
  stepDots.forEach(d => { d.classList.remove('active', 'done'); });
  stepLines.forEach(l => { l.classList.remove('done'); });
  stepDots[0].classList.add('active');

  // Reset language selection
  const langCards = setupScreen.querySelectorAll('.setup-lang-card');
  langCards.forEach(c => {
    c.classList.remove('selected');
    c.querySelector('.setup-lang-check').classList.add('hidden');
  });
  const activeLangCard = setupScreen.querySelector(`[data-lang="${selectedLang}"]`) || setupScreen.querySelector(`[data-lang="en"]`);
  if (activeLangCard) {
    activeLangCard.classList.add('selected');
    activeLangCard.querySelector('.setup-lang-check').classList.remove('hidden');
  }

  // Reset theme selection
  const themeCards = setupScreen.querySelectorAll('.setup-theme-card');
  themeCards.forEach(c => c.classList.remove('selected'));
  setupScreen.querySelector(`[data-theme="${selectedTheme}"]`).classList.add('selected');

  // Reset checkboxes
  const permEmailsCb = document.getElementById('setup-perm-emails');
  const permTelemetryCb = document.getElementById('setup-perm-telemetry');
  const tosCb = document.getElementById('setup-perm-tos');
  if (permEmailsCb) permEmailsCb.checked = false;
  if (permTelemetryCb) permTelemetryCb.checked = false;
  if (tosCb) tosCb.checked = false;

  // Reset continue button
  const continueBtn = document.getElementById('setup-continue-btn');
  if (continueBtn) {
    continueBtn.disabled = true;
    continueBtn.textContent = window.i18n ? window.i18n.t('setup.getStarted') : 'Get Started';
  }
  const tosWarning = document.getElementById('setup-tos-warning');
  if (tosWarning) tosWarning.classList.add('hidden');

  // --- Step 1: Language Selection ---
  langCards.forEach(card => {
    card.addEventListener('click', () => {
      langCards.forEach(c => {
        c.classList.remove('selected');
        c.querySelector('.setup-lang-check').classList.add('hidden');
      });
      card.classList.add('selected');
      card.querySelector('.setup-lang-check').classList.remove('hidden');
      selectedLang = card.dataset.lang;
      
      // Update i18n live
      if (window.i18n) {
        window.i18n.setLanguage(selectedLang);
      }
    });
  });

  const nextBtnLang = document.getElementById('setup-next-btn-lang');
  if (nextBtnLang) {
    nextBtnLang.onclick = () => {
      // Transition to step 2
      step1.classList.add('hidden');
      step2.classList.remove('hidden');
      stepDots[0].classList.remove('active');
      stepDots[0].classList.add('done');
      stepLines[0].classList.add('done');
      stepDots[1].classList.add('active');
    };
  }

  // --- Step 2: Theme Selection ---
  themeCards.forEach(card => {
    card.addEventListener('click', () => {
      themeCards.forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      selectedTheme = card.dataset.theme;
      window.theme_manager.set_theme(selectedTheme);
    });
  });

  const nextBtn = document.getElementById('setup-next-btn');
  if (nextBtn) {
    nextBtn.onclick = () => {
      localStorage.setItem('sydex-theme', selectedTheme);

      // Sync the settings dropdown

      const themeSelectedEl = document.getElementById('theme-selected');
      const themeOptionsEl = document.getElementById('theme-options');
      if (themeSelectedEl && themeOptionsEl) {
        const selected_option = themeOptionsEl.querySelector(`[data-value="${selectedTheme}"]`);
        set_dropdown_label(themeSelectedEl.querySelector('span'), selected_option);
        const opts = themeOptionsEl.querySelectorAll('.dropdown-option');
        opts.forEach(o => {
          o.classList.remove('active');
          if (o.dataset.value === selectedTheme) o.classList.add('active');
        });
      }

      // Transition to step 3
      step2.classList.add('hidden');
      step3.classList.remove('hidden');
      stepDots[1].classList.remove('active');
      stepDots[1].classList.add('done');
      stepLines[1].classList.add('done');
      stepDots[2].classList.add('active');
    };
  }

  // --- Step 3: Permissions ---
  const backBtn = document.getElementById('setup-back-btn');
  const tosCheckbox = tosCb;

  if (backBtn) {
    backBtn.onclick = () => {
      step3.classList.add('hidden');
      step2.classList.remove('hidden');
      stepDots[2].classList.remove('active');
      stepLines[1].classList.remove('done');
      stepDots[1].classList.remove('done');
      stepDots[1].classList.add('active');
    };
  }

  if (tosCheckbox && continueBtn) {
    tosCheckbox.addEventListener('change', () => {
      continueBtn.disabled = !tosCheckbox.checked;
      if (tosCheckbox.checked) {
        tosWarning.classList.add('hidden');
      }
    });

    continueBtn.onclick = async () => {
      if (!tosCheckbox.checked) {
        tosWarning.classList.remove('hidden');
        notify(window.i18n ? window.i18n.t('setup.tosWarning') : 'You must accept the Terms of Service to continue', 'error');
        return;
      }

      // Save permissions to localStorage
      const permEmailsVal = document.getElementById('setup-perm-emails').checked ? 1 : 0;
      const permTelemetryVal = document.getElementById('setup-perm-telemetry').checked ? 1 : 0;

      localStorage.setItem('sydex-theme', selectedTheme);
      localStorage.setItem('sydex-perm-emails', permEmailsVal);
      localStorage.setItem('sydex-perm-telemetry', permTelemetryVal);
      localStorage.setItem('sydex-perm-tos', true);

      // Now save to Electron settings as well
      if (window.electronAPI && window.electronAPI.saveSettings) {
        window.electronAPI.getSettings().then(settings => {
          window.electronAPI.saveSettings({ ...settings, language: selectedLang });
        }).catch(err => console.error('Failed to save setup settings:', err));
      }

      // Now create the account with preferences
      continueBtn.disabled = true;
      continueBtn.textContent = window.i18n.t('auth.creatingAccount');
      try {
        await window.api.register(pendingCredentials.username, pendingCredentials.email, pendingCredentials.password, {
          theme: selectedTheme,
          permEmails: permEmailsVal,
          permTelemetry: permTelemetryVal
        });

        // Fade out setup screen and enter main app
        setupScreen.style.opacity = '0';
        setTimeout(async () => {
          setupScreen.classList.add('hidden');
          setupScreen.style.opacity = '1';
          
          await store.load();
          window.api.connectSocket();
          renderBoards();
          renderActiveBoard();
          updateSidebarProfile();
          updateHomeGreeting(true);
          notify(window.i18n ? window.i18n.t('notify.accountCreated') : 'Account created successfully', 'success');
        }, 500);
      } catch (err) {
        notify(get_error_text(err, 'serverError.Server error'), 'error');
        continueBtn.disabled = false;
        continueBtn.textContent = window.i18n ? window.i18n.t('setup.getStarted') : 'Get Started';
      }
    };
  }
}

// Relaunch App Logic
const relaunchBtn = document.getElementById('relaunch-btn');
if (relaunchBtn) {
  relaunchBtn.onclick = () => {
    location.reload();
  };
}

// Logout Logic
const logoutBtn = profilePopup.querySelector('.context-menu-danger');
if (logoutBtn) {
  logoutBtn.onclick = () => {
    window.api.setToken(null);
    window.api.disconnectSocket();
    store.reset();
    settings_password_reset.reset();
    close_reset_form();
    renderBoards();
    renderActiveBoard();

    // Reset auth form
    const inputs = authScreen.querySelectorAll('.auth-input');
    inputs.forEach(i => { i.value = ''; });
    const liveErrors = authScreen.querySelectorAll('.live-error-msg');
    liveErrors.forEach(e => e.classList.add('hidden'));
    const inputGroups = authScreen.querySelectorAll('.input-group');
    inputGroups.forEach(g => g.classList.remove('has-error', 'valid'));

    // Switch to Login tab
    if (tabLogin && tabRegister && formLogin && formRegister) {
      tabLogin.classList.add('active');
      tabRegister.classList.remove('active');
      formLogin.classList.remove('auth-hidden');
      formRegister.classList.add('auth-hidden');
      if (authTabsContainer) authTabsContainer.classList.remove('register-active');
    }

    authScreen.classList.remove('hidden');
    notify(window.i18n.t('notify.loggedOut'), 'info');
  };
}

window.addEventListener('connection_restored', () => window.api.refresh_boards());

const due_reminders_toggle = document.getElementById('settings-due-reminders');
due_reminders_toggle.checked = window.due_dates.are_reminders_enabled();
due_reminders_toggle.addEventListener('change', () => {
  window.due_dates.set_reminders_enabled(due_reminders_toggle.checked);
  notify(window.i18n.t(due_reminders_toggle.checked ? 'notify.remindersEnabled' : 'notify.remindersDisabled'), 'success');
});

window.addEventListener('session_ended', () => {
  store.reset();
  settings_password_reset.reset();
  close_reset_form();
  renderBoards();
  renderActiveBoard();
});

// Init
init();

// --- CONTEXT MENU ---
const contextMenu = document.getElementById('context-menu');
const moveOutItem = contextMenu.querySelector('[data-action="move-out"]');
const deleteItem = contextMenu.querySelector('[data-action="delete"]');
const originalDeleteHTML = deleteItem.innerHTML;
let ctxDeleteConfirmState = false;
let ctxDeleteTimer = null;
let contextBoardId = null;

const LEAVE_ITEM_HTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg> <span data-i18n="context.leaveBoard"></span>';

function reset_delete_item(is_shared) {
  ctxDeleteConfirmState = false;
  deleteItem.innerHTML = is_shared ? LEAVE_ITEM_HTML : originalDeleteHTML;
  deleteItem.style.color = '';
  deleteItem.style.background = '';
  window.i18n.updateDOM(deleteItem);
}

function showContextMenu(x, y, board) {
  contextBoardId = board.id;

  const renameItem = contextMenu.querySelector('[data-action="rename"]');
  const duplicateItem = contextMenu.querySelector('[data-action="duplicate"]');
  const addCategoryItem = contextMenu.querySelector('[data-action="add-category"]');
  const addCollaboratorItem = contextMenu.querySelector('[data-action="add-collaborator"]');

  if (board.isShared) {
    if (renameItem) renameItem.style.display = 'none';
    if (duplicateItem) duplicateItem.style.display = 'none';
    if (addCategoryItem) addCategoryItem.style.display = 'none';
    if (addCollaboratorItem) addCollaboratorItem.style.display = 'none';
  } else {
    if (renameItem) renameItem.style.display = 'flex';
    if (duplicateItem) duplicateItem.style.display = 'flex';
    if (addCategoryItem) addCategoryItem.style.display = 'flex';
    if (addCollaboratorItem) addCollaboratorItem.style.display = 'flex';
  }

  // Show/hide "Remove from Folder" based on whether board is in a folder
  if (board.folderId) {
    moveOutItem.classList.remove('hidden');
  } else {
    moveOutItem.classList.add('hidden');
  }
  
  // Reset delete button state
  clearTimeout(ctxDeleteTimer);
  reset_delete_item(board.isShared);

  contextMenu.classList.remove('hidden');

  // Position: make sure it doesn't overflow the window
  const menuW = contextMenu.offsetWidth;
  const menuH = contextMenu.offsetHeight;
  if (x + menuW > window.innerWidth) x = window.innerWidth - menuW - 8;
  if (y + menuH > window.innerHeight) y = window.innerHeight - menuH - 8;

  contextMenu.style.left = x + 'px';
  contextMenu.style.top = y + 'px';
}

function hideContextMenu() {
  contextMenu.classList.add('hidden');
  contextBoardId = null;
}

document.addEventListener('click', hideContextMenu);
document.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('.board-item')) hideContextMenu();
});

contextMenu.querySelectorAll('.context-menu-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.stopPropagation();
    const action = item.dataset.action;
    if (!contextBoardId) return;

    const board = store.getBoards().find(b => b.id === contextBoardId);
    if (!board) return;

    switch (action) {
      case 'rename':
        store.setActiveBoard(board.id);
        renderBoards();
        renderActiveBoard();
        setTimeout(() => editBoardTitleBtn.onclick(), 50);
        break;
      case 'duplicate':
        store.duplicateBoard(board.id);
        renderBoards();
        renderActiveBoard();
        break;
      case 'add-category':
        store.setActiveBoard(board.id);
        renderBoards();
        renderActiveBoard();
        setTimeout(() => createInlineColumn(), 50);
        break;
      case 'view-stats':
        store.setActiveBoard(board.id);
        renderBoards();
        renderActiveBoard();
        setTimeout(() => {
          if (statsBtn && !statsBtn.classList.contains('active')) {
            statsBtn.click();
          }
        }, 50);
        break;
      case 'add-collaborator':
        if (!board.isShared) {
          window.openInviteModal(board.id);
        }
        break;
      case 'move-out':
        store.moveBoardToFolder(board.id, null);
        renderBoards();
        break;
      case 'delete':
        if (!ctxDeleteConfirmState) {
          ctxDeleteConfirmState = true;
          item.innerHTML = `<span style="font-size:13px; font-weight:600;">${window.i18n ? window.i18n.t('context.areYouSure') : 'Are you sure?'}</span>`;
          item.style.color = '#fff';
          item.style.background = 'var(--danger-color)';
          
          ctxDeleteTimer = setTimeout(() => {
            reset_delete_item(board.isShared);
          }, 3000);
          return; // Skip hiding the menu so user can click again
        } else {
          clearTimeout(ctxDeleteTimer);
          const snap = store.createSnapshot();
          
          const boardEl = document.querySelector(`.board-item[data-board-id="${board.id}"]`);
          if (boardEl) {
            boardEl.style.transition = 'all 0.2s ease-in';
            boardEl.style.opacity = '0';
            boardEl.style.transform = 'scale(0.9) translateX(-10px)';
          }
          
          setTimeout(() => {
            if (board.isShared) {
              window.api.leaveBoard(board.id).then(() => {
                // Remove from local store explicitly
                store.data.boards = store.data.boards.filter(b => b.id !== board.id);
                if (store.data.activeBoardId === board.id) store.data.activeBoardId = null;
                renderBoards();
                renderActiveBoard();
                notify(window.i18n.t('notify.leftBoard'), 'success');
              }).catch(err => {
                notify(window.i18n.t('notify.leaveFailed'), 'error');
                if (boardEl) {
                  boardEl.style.opacity = '1';
                  boardEl.style.transform = '';
                }
              });
            } else {
              store.deleteBoard(board.id);
              renderBoards();
              renderActiveBoard();
              notify(window.i18n.t('notify.boardDeleted'), 'warning', 5000, { 
              text: window.i18n.t('notify.undo'), 
              onClick: () => { 
                store.restoreSnapshot(snap); 
                renderBoards();
                
                const restoredEl = document.querySelector(`.board-item[data-board-id="${board.id}"]`);
                if (restoredEl) {
                  restoredEl.style.opacity = '0';
                  restoredEl.style.transform = 'scale(0.9) translateX(-10px)';
                  restoredEl.style.transition = 'none';
                  requestAnimationFrame(() => {
                    restoredEl.style.transition = 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)';
                    restoredEl.style.opacity = '1';
                    restoredEl.style.transform = 'scale(1) translateX(0)';
                    setTimeout(() => {
                      restoredEl.style.transition = '';
                      restoredEl.style.transform = '';
                    }, 300);
                  });
                }
                
                renderActiveBoard(true); 
              } 
            });
            } // Close the else block
          }, boardEl ? 200 : 0);
        }
        break;
    }
    hideContextMenu();
  });
});

// Sidebar Vertical Resizer Logic
const verticalResizer = document.getElementById('sidebar-vertical-resizer');
const topBoardList = document.getElementById('board-list');

if (verticalResizer && topBoardList) {
  let isVertResizing = false;
  let startY = 0;
  let startHeight = 0;

  verticalResizer.addEventListener('mousedown', (e) => {
    isVertResizing = true;
    startY = e.clientY;
    startHeight = topBoardList.getBoundingClientRect().height;
    verticalResizer.classList.add('resizing');
    document.body.style.cursor = 'ns-resize';
    e.preventDefault(); // Prevent text selection
  });

  document.addEventListener('mousemove', (e) => {
    if (!isVertResizing) return;
    const dy = e.clientY - startY;
    // Set min height to 50px, max height based on container
    const newHeight = Math.max(50, startHeight + dy); 
    topBoardList.style.flex = `0 0 ${newHeight}px`;
  });

  document.addEventListener('mouseup', () => {
    if (isVertResizing) {
      isVertResizing = false;
      verticalResizer.classList.remove('resizing');
      document.body.style.cursor = '';
      localStorage.setItem('sydex-top-list-height', topBoardList.style.flexBasis);
    }
  });

  // Restore saved height on load
  const savedHeight = localStorage.getItem('sydex-top-list-height');
  if (savedHeight) {
    topBoardList.style.flex = `0 0 ${savedHeight}`;
  }
}

// Collaborators Button Click Handler — opens Manage Collaborators modal
if (collaboratorsBtn) {
  collaboratorsBtn.addEventListener('click', () => {
    const activeBoard = store.getActiveBoard();
    if (activeBoard && !activeBoard.isShared) {
      window.openManageCollaboratorsModal(activeBoard.id);
    }
  });
}

// Manage Collaborators Modal Logic
window.openManageCollaboratorsModal = async (boardId) => {
  const collabOverlay = document.getElementById('collab-overlay');
  const collabList = document.getElementById('collab-list');
  const bannedSection = document.getElementById('banned-section');
  const bannedList = document.getElementById('banned-list');
  if (!collabOverlay || !collabList) return;

  collabList.innerHTML = '<div style="text-align:center; padding:20px;"><div class="spinner" style="width:24px; height:24px; border:3px solid var(--primary-color); border-top-color:transparent; border-radius:50%; animation:spin 1s linear infinite; margin:0 auto;"></div></div>';
  if (bannedSection) bannedSection.classList.add('hidden');
  collabOverlay.classList.remove('hidden');

  // --- Helper: create a user row ---
  function createUserRow(user, actions) {
    const item = document.createElement('div');
    item.style.cssText = 'display:flex; align-items:center; gap:12px; padding:10px 12px; border-radius:8px; background:rgba(var(--overlay-rgb), 0.03); border:1px solid rgba(var(--overlay-rgb), 0.06);';

    const avatarEl = document.createElement('div');
    avatarEl.style.cssText = 'width:36px; height:36px; border-radius:8px; background:rgba(var(--overlay-rgb), 0.08); display:flex; align-items:center; justify-content:center; font-weight:600; font-size:14px; color:var(--text-muted); flex-shrink:0; background-size:cover; background-position:center;';
    if (user.avatar) {
      avatarEl.style.backgroundImage = `url(${user.avatar})`;
    } else {
      avatarEl.textContent = user.username.charAt(0).toUpperCase();
    }

    const infoEl = document.createElement('div');
    infoEl.style.cssText = 'flex:1; min-width:0;';
    infoEl.innerHTML = `
      <div style="font-weight:600; font-size:13px; color:var(--text-main); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escape_html(user.username)}</div>
      <div style="font-size:11px; color:var(--text-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escape_html(user.email)}</div>
    `;

    const actionsEl = document.createElement('div');
    actionsEl.style.cssText = 'display:flex; gap:4px; flex-shrink:0;';
    actions.forEach(a => actionsEl.appendChild(a));

    item.appendChild(avatarEl);
    item.appendChild(infoEl);
    item.appendChild(actionsEl);
    return item;
  }

  // --- Helper: animate remove ---
  function animateRemove(item, callback) {
    item.style.transition = 'opacity 0.2s ease, max-height 0.2s ease, padding 0.2s ease, margin 0.2s ease, border 0.2s ease';
    item.style.opacity = '0';
    item.style.maxHeight = '0px';
    item.style.padding = '0 12px';
    item.style.marginTop = '-4px';
    item.style.borderColor = 'transparent';
    setTimeout(() => {
      item.remove();
      if (callback) callback();
    }, 220);
  }

  // --- Helper: create icon button ---
  function createIconBtn(svgHTML, color, tooltip) {
    const btn = document.createElement('button');
    btn.className = 'icon-btn tooltip-btn tooltip-top';
    btn.dataset.tooltip = tooltip;
    btn.style.cssText = `flex-shrink:0; color:${color}; opacity:0.5; transition:opacity 0.15s; padding:4px;`;
    btn.innerHTML = svgHTML;
    btn.addEventListener('mouseenter', () => btn.style.opacity = '1');
    btn.addEventListener('mouseleave', () => btn.style.opacity = '0.5');
    return btn;
  }

  const kickSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  const banSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>';
  const unbanSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>';
  const spinnerHTML = (color) => `<div style="width:14px; height:14px; border:2px solid ${color}; border-top-color:transparent; border-radius:50%; animation:spin 1s linear infinite;"></div>`;

  // --- Load Banned Users ---
  async function loadBannedUsers() {
    if (!bannedSection || !bannedList) return;
    try {
      const data = await window.api.getBannedUsers(boardId);
      if (!data.bannedUsers || data.bannedUsers.length === 0) {
        bannedSection.classList.add('hidden');
        return;
      }
      bannedSection.classList.remove('hidden');
      bannedList.innerHTML = '';

      data.bannedUsers.forEach(user => {
        const unbanBtn = createIconBtn(unbanSvg, 'var(--primary-color)', window.i18n.t('collab.unban'));
        unbanBtn.addEventListener('click', async () => {
          unbanBtn.disabled = true;
          unbanBtn.innerHTML = spinnerHTML('var(--primary-color)');
          try {
            await window.api.unbanUser(boardId, user.userId);
            const item = unbanBtn.closest('div');
            animateRemove(item.parentElement, () => {
              if (bannedList.children.length === 0) {
                bannedSection.classList.add('hidden');
              }
            });
            notify(window.i18n.t('collab.unbanned', { name: user.username }), 'success');
          } catch (err) {
            notify(get_error_text(err, 'serverError.Server error'), 'error');
            unbanBtn.disabled = false;
            unbanBtn.innerHTML = unbanSvg;
          }
        });

        const row = createUserRow(user, [unbanBtn]);
        row.style.maxHeight = '80px';
        bannedList.appendChild(row);
      });
    } catch (err) {
      console.error('Failed to load banned users:', err);
    }
  }

  // --- Load Collaborators ---
  try {
    const data = await window.api.getCollaborators(boardId);
    const guests = (data.collaborators || []).filter(collab => !collab.isOwner);
    collabList.innerHTML = '';

    if (guests.length === 0) {
      collabList.innerHTML = `<p style="text-align:center; color:var(--text-muted); font-size:13px; padding:15px 0;">${window.i18n.t('collab.empty')}</p>`;
    } else {
      guests.forEach(collab => {
        // Kick button
        const kickBtn = createIconBtn(kickSvg, 'var(--danger-color)', window.i18n.t('collab.remove'));
        kickBtn.addEventListener('click', async () => {
          kickBtn.disabled = true;
          kickBtn.innerHTML = spinnerHTML('var(--danger-color)');
          try {
            await window.api.kickCollaborator(boardId, collab.userId);
            const row = kickBtn.closest('div').parentElement;
            animateRemove(row, () => {
              if (collabList.querySelectorAll('div').length === 0) {
                collabList.innerHTML = `<p style="text-align:center; color:var(--text-muted); font-size:13px; padding:15px 0;">${window.i18n.t('collab.empty')}</p>`;
                store.load().then(() => { renderBoards(); renderActiveBoard(); });
              }
            });
            notify(window.i18n.t('collab.removed', { name: collab.username }), 'success');
          } catch (err) {
            notify(get_error_text(err, 'serverError.Server error'), 'error');
            kickBtn.disabled = false;
            kickBtn.innerHTML = kickSvg;
          }
        });

        // Ban button
        const banBtn = createIconBtn(banSvg, 'var(--warning-color)', window.i18n.t('collab.ban'));
        banBtn.addEventListener('click', async () => {
          banBtn.disabled = true;
          banBtn.innerHTML = spinnerHTML('var(--warning-color)');
          try {
            await window.api.banCollaborator(boardId, collab.userId);
            const row = banBtn.closest('div').parentElement;
            animateRemove(row, () => {
              if (collabList.querySelectorAll('div').length === 0) {
                collabList.innerHTML = `<p style="text-align:center; color:var(--text-muted); font-size:13px; padding:15px 0;">${window.i18n.t('collab.empty')}</p>`;
                store.load().then(() => { renderBoards(); renderActiveBoard(); });
              }
              // Reload banned section
              loadBannedUsers();
            });
            notify(window.i18n.t('collab.banned', { name: collab.username }), 'success');
          } catch (err) {
            notify(get_error_text(err, 'serverError.Server error'), 'error');
            banBtn.disabled = false;
            banBtn.innerHTML = banSvg;
          }
        });

        const row = createUserRow(collab, [kickBtn, banBtn]);
        row.style.maxHeight = '80px';
        collabList.appendChild(row);
      });
    }

    // Load banned users section
    await loadBannedUsers();
  } catch (err) {
    collabList.innerHTML = `<p style="text-align:center; color:var(--danger-color); font-size:13px; padding:15px 0;">${window.i18n.t('collab.loadFailed')}</p>`;
    console.error(err);
  }
};

// Collab modal close
const collabOverlay = document.getElementById('collab-overlay');
const collabCloseBtn = document.getElementById('collab-close-btn');
if (collabCloseBtn && collabOverlay) {
  collabCloseBtn.addEventListener('click', () => collabOverlay.classList.add('hidden'));
  collabOverlay.addEventListener('click', (e) => {
    if (e.target === collabOverlay) collabOverlay.classList.add('hidden');
  });
}

// Collaboration Modals Logic
const inviteOverlay = document.getElementById('invite-overlay');
const inviteCloseBtn = document.getElementById('invite-close-btn');
const inviteCopyBtn = document.getElementById('invite-copy-btn');
const inviteNewBtn = document.getElementById('invite-new-btn');
const inviteTimerDisplay = document.getElementById('invite-timer');
const joinBoardBtn = document.getElementById('join-board-btn');

let inviteTimerInterval;
let currentInviteBoardId = null;

if (inviteCloseBtn && inviteOverlay) {
  inviteCloseBtn.addEventListener('click', () => {
    inviteOverlay.classList.add('hidden');
    clearInterval(inviteTimerInterval);
  });
}

window.openInviteModal = (boardId, forceNew = false) => {
  currentInviteBoardId = boardId;
  clearInterval(inviteTimerInterval);
  
  const inviteCodeDisplay = document.getElementById('invite-code-display');
  if (inviteCodeDisplay) inviteCodeDisplay.innerHTML = '<div class="spinner" style="width:24px; height:24px; border:3px solid var(--primary-color); border-top-color:transparent; border-radius:50%; animation:spin 1s linear infinite;"></div>';
  if (inviteTimerDisplay) inviteTimerDisplay.textContent = '--:--';
  if (inviteNewBtn) inviteNewBtn.disabled = true;
  
  if (inviteOverlay) inviteOverlay.classList.remove('hidden');

  window.api.generateInvite(boardId, forceNew).then(res => {
    if (inviteCodeDisplay) inviteCodeDisplay.textContent = res.code;
    if (inviteNewBtn) inviteNewBtn.disabled = false;
    
    if (res.expiresAt) {
      const expires = new Date(res.expiresAt).getTime();
      
      const updateTimer = () => {
        const now = new Date().getTime();
        const distance = expires - now;
        
        if (distance < 0) {
          clearInterval(inviteTimerInterval);
          if (inviteTimerDisplay) inviteTimerDisplay.textContent = window.i18n.t('invite.expired');
          if (inviteCodeDisplay) inviteCodeDisplay.style.opacity = '0.5';
          return;
        }
        
        if (inviteCodeDisplay) inviteCodeDisplay.style.opacity = '1';
        
        const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((distance % (1000 * 60)) / 1000);
        
        if (inviteTimerDisplay) {
          inviteTimerDisplay.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }
      };
      
      updateTimer();
      inviteTimerInterval = setInterval(updateTimer, 1000);
    }
  }).catch(err => {
    notify(get_error_text(err, 'serverError.Server error'), 'error');
    if (inviteOverlay) inviteOverlay.classList.add('hidden');
  });
};

if (inviteNewBtn) {
  inviteNewBtn.addEventListener('click', () => {
    if (currentInviteBoardId) {
      window.openInviteModal(currentInviteBoardId, true);
    }
  });
}

if (inviteCopyBtn) {
  inviteCopyBtn.addEventListener('click', () => {
    const codeDisplay = document.getElementById('invite-code-display');
    if (codeDisplay && codeDisplay.textContent !== '------') {
      const textToCopy = codeDisplay.textContent;
      const originalHTML = inviteCopyBtn.innerHTML;
      
      const setSuccessState = () => {
        inviteCopyBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--success-color)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        notify(window.i18n.t('invite.copied'), 'success');
        setTimeout(() => {
          inviteCopyBtn.innerHTML = originalHTML;
        }, 2000);
      };

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(textToCopy).then(setSuccessState).catch(err => {
          fallbackCopyTextToClipboard(textToCopy, setSuccessState);
        });
      } else {
        fallbackCopyTextToClipboard(textToCopy, setSuccessState);
      }
    }
  });
}

function fallbackCopyTextToClipboard(text, successCallback) {
  const textArea = document.createElement("textarea");
  textArea.value = text;
  
  // Avoid scrolling to bottom
  textArea.style.top = "0";
  textArea.style.left = "0";
  textArea.style.position = "fixed";

  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();

  try {
    const successful = document.execCommand('copy');
    if (successful) {
      successCallback();
    } else {
      notify(window.i18n.t('invite.copyFailed'), 'error');
    }
  } catch (err) {
    notify(window.i18n.t('invite.copyFailed'), 'error');
  }

  document.body.removeChild(textArea);
}

if (joinBoardBtn) {
  joinBoardBtn.addEventListener('click', () => {
    createInlineJoinBoard();
  });
}

// --- ABOUT MODAL ---
const aboutBtn = document.getElementById('about-btn');
const aboutOverlay = document.getElementById('about-overlay');
const aboutCloseBtn = document.getElementById('about-close-btn');

if (aboutBtn && aboutOverlay && aboutCloseBtn) {
  const read_about_file = async () => {
    try {
      const response = await fetch('src/assets/about.txt');
      if (!response.ok) throw new Error('Failed to load about.txt');
      const lines = (await response.text()).split('\n').filter(line => line.includes('='));
      return Object.fromEntries(lines.map(line => {
        const separator_index = line.indexOf('=');
        return [line.slice(0, separator_index).trim(), line.slice(separator_index + 1).trim()];
      }));
    } catch (err) {
      console.error('Error fetching about info:', err);
      return {};
    }
  };

  const get_app_version = async () => {
    try {
      return await window.electronAPI.getVersion();
    } catch (err) {
      console.warn('Failed to fetch version from main process:', err);
      return null;
    }
  };

  const render_about_details = async () => {
    const [about_file, app_version] = await Promise.all([read_about_file(), get_app_version()]);
    document.getElementById('about-app-version').textContent = app_version || about_file.app_version || '-';
    document.getElementById('about-app-name').textContent = about_file.app_version_name || '-';
    document.getElementById('about-app-developer').textContent = about_file.app_developer || '-';
  };

  aboutBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    profilePopup.classList.add('hidden');
    aboutOverlay.classList.remove('hidden');
    render_about_details();
  });

  aboutCloseBtn.addEventListener('click', () => {
    aboutOverlay.classList.add('hidden');
  });

  aboutOverlay.addEventListener('click', (e) => {
    if (e.target === aboutOverlay) {
      aboutOverlay.classList.add('hidden');
    }
  });
}

const legal_overlay = document.getElementById('legal-overlay');
const legal_title = document.getElementById('legal-title');
const legal_body = document.getElementById('legal-body');
const legal_close_btn = document.getElementById('legal-close-btn');
let legal_opener = null;

function open_legal_document(document_name, opener) {
  legal_opener = opener;
  legal_title.dataset.i18n = `legal.${document_name}.title`;
  legal_body.dataset.i18n = `legal.${document_name}.body`;
  window.i18n.updateDOM(legal_overlay);
  legal_overlay.classList.remove('hidden');
  legal_body.scrollTop = 0;
  legal_body.focus();
}

function close_legal_document() {
  legal_overlay.classList.add('hidden');
  if (legal_opener) legal_opener.focus();
  legal_opener = null;
}

document.addEventListener('click', (e) => {
  const opener = e.target.closest('[data-legal]');
  if (!opener) return;
  e.preventDefault();
  open_legal_document(opener.dataset.legal, opener);
});

legal_close_btn.addEventListener('click', close_legal_document);
legal_overlay.addEventListener('click', (e) => {
  if (e.target === legal_overlay) close_legal_document();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !legal_overlay.classList.contains('hidden')) close_legal_document();
});

// --- CHECK FOR UPDATES BUTTON ---
const updateBtn = document.getElementById('update-btn');

let active_update_toast = null;

function show_update_progress_toast() {
  if (active_update_toast && document.body.contains(active_update_toast)) {
    return active_update_toast;
  }

  const toast = document.createElement('div');
  toast.className = 'notify-toast notify-info notify-progress-toast';

  const toast_header = document.createElement('div');
  toast_header.className = 'notify-progress-header';

  const title_wrapper = document.createElement('div');
  title_wrapper.className = 'notify-progress-title';
  title_wrapper.innerHTML = `${NOTIFY_ICONS.info || ''}<span class="notify-progress-label">${window.i18n.t('update.downloading')}</span>`;

  const percent_badge = document.createElement('span');
  percent_badge.className = 'notify-progress-percent';
  percent_badge.textContent = '0%';

  toast_header.appendChild(title_wrapper);
  toast_header.appendChild(percent_badge);

  const progress_track = document.createElement('div');
  progress_track.className = 'notify-progress-track';

  const progress_fill = document.createElement('div');
  progress_fill.className = 'notify-progress-bar';
  progress_track.appendChild(progress_fill);

  toast.appendChild(toast_header);
  toast.appendChild(progress_track);

  toast.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    toast.classList.add('notify-out');
    toast.addEventListener('animationend', () => toast.remove());
    if (active_update_toast === toast) {
      active_update_toast = null;
    }
  });

  notifyContainer.appendChild(toast);
  active_update_toast = toast;

  return toast;
}

function update_download_progress(percent) {
  if (!active_update_toast || !document.body.contains(active_update_toast)) {
    return;
  }
  const rounded_percent = Math.min(100, Math.max(0, Math.round(percent)));
  const bar = active_update_toast.querySelector('.notify-progress-bar');
  const label = active_update_toast.querySelector('.notify-progress-percent');
  const text_el = active_update_toast.querySelector('.notify-progress-label');
  if (bar) bar.style.width = `${rounded_percent}%`;
  if (label) label.textContent = `${rounded_percent}%`;
  if (text_el) text_el.textContent = window.i18n.t('update.downloading');
}

function finish_download_toast() {
  if (!active_update_toast || !document.body.contains(active_update_toast)) {
    return;
  }
  active_update_toast.classList.remove('notify-info');
  active_update_toast.classList.add('notify-success');
  const bar = active_update_toast.querySelector('.notify-progress-bar');
  const label = active_update_toast.querySelector('.notify-progress-percent');
  const text_el = active_update_toast.querySelector('.notify-progress-label');
  if (bar) bar.style.width = '100%';
  if (label) label.textContent = '100%';
  if (text_el) text_el.textContent = window.i18n.t('update.downloaded');

  const toast_to_remove = active_update_toast;
  active_update_toast = null;
  setTimeout(() => {
    if (toast_to_remove && document.body.contains(toast_to_remove)) {
      toast_to_remove.classList.add('notify-out');
      toast_to_remove.addEventListener('animationend', () => toast_to_remove.remove());
    }
  }, 4000);
}

function fail_download_toast(err_msg) {
  if (!active_update_toast || !document.body.contains(active_update_toast)) {
    return;
  }
  active_update_toast.classList.remove('notify-info');
  active_update_toast.classList.add('notify-error');
  const label = active_update_toast.querySelector('.notify-progress-percent');
  const text_el = active_update_toast.querySelector('.notify-progress-label');
  if (label) label.textContent = window.i18n.t('update.failed');
  if (text_el) text_el.textContent = `${window.i18n.t('update.downloadFailed')} ${err_msg || ''}`;

  const toast_to_remove = active_update_toast;
  active_update_toast = null;
  setTimeout(() => {
    if (toast_to_remove && document.body.contains(toast_to_remove)) {
      toast_to_remove.classList.add('notify-out');
      toast_to_remove.addEventListener('animationend', () => toast_to_remove.remove());
    }
  }, 5000);
}

// Global updater listeners
if (window.electronAPI) {
  const progress_listener = window.electronAPI.on_update_progress || window.electronAPI.onUpdateProgress;
  if (progress_listener) {
    progress_listener((percent) => {
      update_download_progress(percent);
    });
  }

  const downloaded_listener = window.electronAPI.on_update_downloaded || window.electronAPI.onUpdateDownloaded;
  if (downloaded_listener) {
    downloaded_listener(() => {
      finish_download_toast();
      openConfirmModal(
        window.i18n.t('update.readyTitle'),
        window.i18n.t('update.readyMessage'),
        () => { window.electronAPI.installUpdate(); },
        null, null,
        window.i18n.t('confirm.restartNow'),
        window.i18n.t('confirm.later')
      );
    });
  }

  const error_listener = window.electronAPI.on_update_error || window.electronAPI.onUpdateError;
  if (error_listener) {
    error_listener((err_msg) => {
      if (active_update_toast && document.body.contains(active_update_toast)) {
        fail_download_toast(err_msg);
      } else {
        notify(`${window.i18n.t('update.downloadFailed')} ${err_msg || ''}`, 'error');
      }
    });
  }
}

if (updateBtn) {
  updateBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (typeof profilePopup !== 'undefined' && profilePopup) {
      profilePopup.classList.add('hidden');
    }
    
    if (window.electronAPI && window.electronAPI.checkForUpdates) {
      notify(window.i18n.t('update.checking'), 'info');
      try {
        const result = await window.electronAPI.checkForUpdates();
        if (result.available) {
          show_update_progress_toast();
          window.electronAPI.downloadUpdate();
        } else if (result.error && result.error !== 'App is not packaged') {
          notify(`${window.i18n.t('update.checkFailed')} ${result.error}`, 'error');
        } else if (result.error === 'App is not packaged') {
          notify(window.i18n.t('update.disabledInDevelopment'), 'info');
        } else {
          notify(window.i18n.t('update.latest'), 'info');
        }
      } catch (err) {
        console.error('Update check error:', err);
        notify(window.i18n.t('update.checkFailed'), 'error');
      }
    } else {
      notify(window.i18n.t('update.checkFailed'), 'error');
    }
  });
}

window.addEventListener('languageChanged', () => {
  if (!window.api.token) return;
  updateHomeGreeting();
  renderSearchFilters();
  render_synced_view();
});

// Board Search Logic
if (boardSearchInput) {
  boardSearchInput.addEventListener('input', () => {
    applyBoardSearchAndFilter();
  });
}

// Board Filter Popover Toggle
const boardFilterBtn = document.getElementById('board-filter-btn');
const boardFilterPopup = document.getElementById('board-filter-popup');

if (boardFilterBtn && boardFilterPopup) {
  boardFilterBtn.onclick = (e) => {
    e.stopPropagation();
    
    // Close other popups (like profile)
    document.querySelectorAll('.profile-popup').forEach(p => {
      if (p !== boardFilterPopup) p.classList.add('hidden');
    });

    boardFilterPopup.classList.toggle('hidden');
  };

  document.addEventListener('click', (e) => {
    if (!boardFilterPopup.contains(e.target) && e.target !== boardFilterBtn && !boardFilterBtn.contains(e.target)) {
      boardFilterPopup.classList.add('hidden');
    }
  });
}
