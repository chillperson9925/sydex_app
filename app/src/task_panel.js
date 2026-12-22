function create_task_panel() {
  const MAX_PHOTO_COUNT = 4;
  const MAX_PHOTO_LENGTH = 1024 * 1024;
  const MAX_PHOTO_SIDE = 1600;
  const PHOTO_QUALITIES = [0.82, 0.65, 0.45];
  const CONFIRM_DURATION_MS = 3000;
  const COMMENT_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>';
  const REMOVE_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  const overlay = document.getElementById('task-overlay');
  const category_label = document.getElementById('task-panel-category');
  const title = document.getElementById('task-panel-title');
  const badges = document.getElementById('task-panel-badges');
  const close_btn = document.getElementById('task-panel-close-btn');
  const comment_list = document.getElementById('comment-list');
  const composer = document.getElementById('comment-composer');
  const text_input = document.getElementById('comment-input');
  const previews = document.getElementById('comment-previews');
  const photo_input = document.getElementById('comment-photo-input');
  const attach_btn = document.getElementById('comment-attach-btn');
  const send_btn = document.getElementById('comment-send-btn');
  const viewer = document.getElementById('photo-viewer');
  const viewer_image = document.getElementById('photo-viewer-image');
  const viewer_close_btn = document.getElementById('photo-viewer-close-btn');
  const main_area = document.querySelector('.app-container');

  let current_task = null;
  let thread = null;
  let has_load_failed = false;
  let load_id = 0;
  let draft_photos = [];
  const saved_drafts = new Map();
  let is_sending = false;
  let photo_cache = new Map();
  let photo_observer = null;
  let comment_counts = { board_id: null, counts: {} };

  const translate = (key, params) => window.i18n.t(key, params);
  const is_open = () => current_task !== null;

  function create_element(tag_name, class_name, text) {
    const element = document.createElement(tag_name);
    if (class_name) element.className = class_name;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function find_task({ board_id, task_id }) {
    const board = store.getActiveBoard();
    if (!board || board.id !== board_id) return null;
    const column = board.columns.find(candidate => candidate.tasks.some(task => task.id === task_id));
    return column ? { column, task: column.tasks.find(task => task.id === task_id) } : null;
  }

  function format_comment_time(value) {
    const date = new Date(value);
    const time = new Intl.DateTimeFormat(window.due_dates.get_locale(), { hour: '2-digit', minute: '2-digit' }).format(date);
    const date_key = window.due_dates.to_date_key(date);
    const day_distance = window.due_dates.get_day_distance(date_key);
    if (day_distance === 0) return translate('comments.todayAt', { time });
    if (day_distance === -1) return translate('comments.yesterdayAt', { time });
    return `${window.due_dates.format_short_date(date_key)} ${time}`;
  }

  function render_badges() {
    const board = store.getActiveBoard();
    document.querySelectorAll('.task-card[data-id]:not(.editing)').forEach(card => {
      const is_current = board && comment_counts.board_id === board.id;
      const count = (is_current && comment_counts.counts[card.dataset.id]) || 0;
      const existing_badge = card.querySelector('.task-comment-badge');
      if (existing_badge) existing_badge.remove();
      let badge_row = card.querySelector('.task-badges');
      if (count > 0) {
        if (!badge_row) {
          badge_row = create_element('div', 'task-badges');
          card.querySelector('.task-text').after(badge_row);
        }
        const badge = create_element('div', 'task-comment-badge');
        badge.innerHTML = COMMENT_ICON;
        badge.title = translate(count === 1 ? 'comments.countOne' : 'comments.countMany', { count });
        badge.appendChild(create_element('span', '', String(count)));
        badge_row.appendChild(badge);
      }
      if (badge_row && badge_row.children.length === 0) badge_row.remove();
    });
  }

  async function load_counts(is_forced = false) {
    const board = store.getActiveBoard();
    if (!board || (!is_forced && comment_counts.board_id === board.id)) return;
    if (comment_counts.board_id !== board.id) comment_counts = { board_id: board.id, counts: {} };
    try {
      await store.wait_for_sync();
      const { counts } = await window.api.get_comment_counts(board.id);
      if (comment_counts.board_id !== board.id) return;
      comment_counts.counts = counts || {};
      render_badges();
    } catch (err) {
      console.error('Failed to load comment counts', err);
    }
  }

  function render_task() {
    const found = find_task(current_task);
    if (!found) return;
    category_label.textContent = found.column.name;
    title.textContent = found.task.text;
    badges.replaceChildren(...create_task_badges(found.task, Boolean(found.column.is_done)));
    badges.classList.toggle('hidden', badges.children.length === 0);
  }

  function get_photo_key(comment_id, photo_index) {
    return `${comment_id}/${photo_index}`;
  }

  function open_viewer(photo) {
    viewer_image.src = photo;
    viewer.showModal();
  }

  function show_photo(button, photo) {
    const image = create_element('img');
    image.src = photo;
    image.alt = translate('comments.photo');
    button.replaceChildren(image);
    button.disabled = false;
    button.onclick = () => open_viewer(photo);
  }

  async function load_photo(button) {
    const { comment_id, photo_index } = button.dataset;
    const task = current_task;
    if (!task) return;
    try {
      const { photo } = await window.api.get_comment_photo(task.board_id, task.task_id, comment_id, photo_index);
      if (current_task !== task) return;
      photo_cache.set(get_photo_key(comment_id, photo_index), photo);
      show_photo(button, photo);
    } catch (err) {
      console.error('Failed to load comment photo', err);
      button.textContent = translate('comments.photoFailed');
      button.disabled = false;
      button.onclick = () => {
        button.textContent = '';
        button.disabled = true;
        load_photo(button);
      };
    }
  }

  function create_photo_grid(comment) {
    const grid = create_element('div', 'comment-photos');
    for (let photo_index = 0; photo_index < comment.photo_count; photo_index += 1) {
      const button = create_element('button', 'comment-photo');
      button.type = 'button';
      button.disabled = true;
      button.dataset.comment_id = comment.id;
      button.dataset.photo_index = photo_index;
      const cached_photo = photo_cache.get(get_photo_key(comment.id, photo_index));
      if (cached_photo) {
        show_photo(button, cached_photo);
      } else {
        photo_observer.observe(button);
      }
      grid.appendChild(button);
    }
    return grid;
  }

  function create_avatar(author) {
    const avatar = create_element('div', 'comment-avatar');
    if (author.avatar) {
      avatar.style.backgroundImage = `url(${author.avatar})`;
    } else {
      avatar.textContent = author.username.charAt(0).toUpperCase();
    }
    return avatar;
  }

  async function delete_comment(comment, button) {
    const { board_id, task_id } = current_task;
    button.disabled = true;
    try {
      await window.api.delete_comment(board_id, task_id, comment.id);
      await Promise.all([load_thread(), load_counts(true)]);
    } catch (err) {
      notify(get_error_text(err, 'comments.deleteFailed'), 'error');
      button.disabled = false;
    }
  }

  function create_delete_button(comment) {
    const button = create_element('button', 'text-btn comment-delete-btn', translate('modal.delete'));
    button.type = 'button';
    let confirm_timer = null;
    button.onclick = () => {
      if (confirm_timer) {
        clearTimeout(confirm_timer);
        delete_comment(comment, button);
        return;
      }
      button.classList.add('is-confirming');
      button.textContent = translate('context.areYouSure');
      confirm_timer = setTimeout(() => {
        confirm_timer = null;
        button.classList.remove('is-confirming');
        button.textContent = translate('modal.delete');
      }, CONFIRM_DURATION_MS);
    };
    return button;
  }

  function create_comment_item(comment) {
    const author = thread.authors[comment.author_id] || { username: translate('comments.unknownAuthor'), avatar: '' };
    const item = create_element('li', 'comment-item');
    const content = create_element('div', 'comment-content');
    const header = create_element('div', 'comment-header');
    header.append(create_element('span', 'comment-author', author.username), create_element('time', 'comment-time', format_comment_time(comment.created_at)));
    if (thread.is_owner || comment.author_id === get_saved_user().id) header.appendChild(create_delete_button(comment));
    content.appendChild(header);
    if (comment.text) content.appendChild(create_element('p', 'comment-text', comment.text));
    if (comment.photo_count > 0) content.appendChild(create_photo_grid(comment));
    item.append(create_avatar(author), content);
    return item;
  }

  function observe_photos() {
    if (photo_observer) photo_observer.disconnect();
    photo_observer = new IntersectionObserver((records) => {
      records.filter(record => record.isIntersecting).forEach(({ target }) => {
        photo_observer.unobserve(target);
        load_photo(target);
      });
    }, { root: comment_list, rootMargin: '200px' });
  }

  function render_thread() {
    if (has_load_failed) {
      const retry_btn = create_element('button', 'secondary-btn', translate('offline.retry'));
      retry_btn.type = 'button';
      retry_btn.onclick = () => load_thread();
      const message = create_element('li', 'comment-status', translate('comments.loadFailed'));
      message.appendChild(retry_btn);
      comment_list.replaceChildren(message);
    } else if (!thread) {
      comment_list.replaceChildren(create_element('li', 'comment-status', translate('comments.loading')));
    } else if (thread.comments.length === 0) {
      comment_list.replaceChildren(create_element('li', 'comment-status', translate('comments.empty')));
    } else {
      observe_photos();
      comment_list.replaceChildren(...thread.comments.map(create_comment_item));
    }
  }

  async function load_thread({ scrolls_to_end = false } = {}) {
    const task = current_task;
    if (!task) return;
    load_id += 1;
    const own_load_id = load_id;
    try {
      await store.wait_for_sync();
      const loaded_thread = await window.api.get_comments(task.board_id, task.task_id);
      if (own_load_id !== load_id) return;
      thread = loaded_thread;
      has_load_failed = false;
    } catch (err) {
      console.error('Failed to load comments', err);
      if (own_load_id !== load_id) return;
      if (thread) return;
      has_load_failed = true;
    }
    render_thread();
    if (scrolls_to_end) comment_list.scrollTop = comment_list.scrollHeight;
  }

  function render_composer() {
    previews.classList.toggle('hidden', draft_photos.length === 0);
    previews.replaceChildren(...draft_photos.map((photo, index) => {
      const preview = create_element('div', 'comment-preview');
      const image = create_element('img');
      image.src = photo;
      image.alt = translate('comments.photo');
      const remove_btn = create_element('button', 'comment-preview-remove');
      remove_btn.type = 'button';
      remove_btn.innerHTML = REMOVE_ICON;
      remove_btn.setAttribute('aria-label', translate('crop.remove'));
      remove_btn.onclick = () => {
        draft_photos.splice(index, 1);
        render_composer();
        text_input.focus();
      };
      preview.append(image, remove_btn);
      return preview;
    }));
    const has_content = text_input.value.trim() !== '' || draft_photos.length > 0;
    send_btn.disabled = is_sending || !has_content;
    attach_btn.disabled = is_sending || draft_photos.length >= MAX_PHOTO_COUNT;
    send_btn.textContent = translate(is_sending ? 'comments.sending' : 'comments.send');
    text_input.readOnly = is_sending;
    text_input.style.height = 'auto';
    text_input.style.height = `${text_input.scrollHeight}px`;
  }

  function read_data_url(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function prepare_photo(file) {
    const image = new Image();
    image.src = await read_data_url(file);
    await image.decode();
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const drawing = canvas.getContext('2d');
    drawing.fillStyle = '#ffffff';
    drawing.fillRect(0, 0, canvas.width, canvas.height);
    drawing.imageSmoothingQuality = 'high';
    drawing.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of PHOTO_QUALITIES) {
      const photo = canvas.toDataURL('image/jpeg', quality);
      if (photo.length <= MAX_PHOTO_LENGTH) return photo;
    }
    throw new Error('Photo is too large');
  }

  async function add_photos(files) {
    if (is_sending) return;
    const task = current_task;
    const accepted_files = [...files].slice(0, MAX_PHOTO_COUNT - draft_photos.length);
    if (accepted_files.length < files.length) notify(translate('comments.photoLimit', { count: MAX_PHOTO_COUNT }), 'warning');
    for (const file of accepted_files) {
      try {
        const photo = await prepare_photo(file);
        if (current_task !== task) return;
        if (draft_photos.length < MAX_PHOTO_COUNT) draft_photos.push(photo);
      } catch (err) {
        console.error('Failed to read photo', err);
        notify(translate('crop.unreadable'), 'error', 4000);
      }
    }
    render_composer();
    text_input.focus();
  }

  async function send_comment() {
    const task = current_task;
    const text = text_input.value.trim();
    if (!task || is_sending || (!text && draft_photos.length === 0)) return;
    const photos = draft_photos;
    is_sending = true;
    render_composer();
    try {
      await store.wait_for_sync();
      const { comment } = await window.api.add_comment(task.board_id, task.task_id, { text, photos });
      load_counts(true);
      if (current_task !== task) return;
      photos.forEach((photo, index) => photo_cache.set(get_photo_key(comment.id, index), photo));
      text_input.value = '';
      draft_photos = [];
      saved_drafts.delete(task.task_id);
      await load_thread({ scrolls_to_end: true });
    } catch (err) {
      notify(get_error_text(err, 'comments.sendFailed'), 'error', 5000);
    } finally {
      if (current_task === task) {
        is_sending = false;
        render_composer();
        text_input.focus();
      }
    }
  }

  function open(task_id) {
    const board = store.getActiveBoard();
    if (!board || !find_task({ board_id: board.id, task_id })) return;
    current_task = { board_id: board.id, task_id };
    thread = null;
    has_load_failed = false;
    is_sending = false;
    const saved_draft = saved_drafts.get(task_id) || { text: '', photos: [] };
    draft_photos = saved_draft.photos;
    text_input.value = saved_draft.text;
    photo_cache = new Map();
    render_task();
    render_thread();
    main_area.inert = true;
    overlay.classList.remove('hidden');
    render_composer();
    text_input.focus();
    load_thread({ scrolls_to_end: true });
  }

  function close() {
    if (!is_open()) return;
    const { task_id } = current_task;
    if (!is_sending) saved_drafts.set(task_id, { text: text_input.value, photos: draft_photos });
    current_task = null;
    load_id += 1;
    if (photo_observer) photo_observer.disconnect();
    if (viewer.open) viewer.close();
    overlay.classList.add('hidden');
    main_area.inert = false;
    const card = document.querySelector(`.task-card[data-id="${CSS.escape(task_id)}"]`);
    if (card) card.focus({ focusVisible: false });
  }

  function sync_with_board() {
    if (is_open()) {
      if (find_task(current_task)) {
        render_task();
      } else {
        close();
      }
    }
    if (!store.getActiveBoard()) comment_counts = { board_id: null, counts: {} };
    render_badges();
    load_counts();
  }

  function handle_remote_change({ board_id, task_id } = {}) {
    const board = store.getActiveBoard();
    if (!board || (board_id && board.id !== board_id)) return;
    load_counts(true);
    if (is_open() && (!task_id || current_task.task_id === task_id)) load_thread();
  }

  const has_files = (e) => e.dataTransfer.types.includes('Files');
  overlay.addEventListener('dragover', (e) => {
    if (!has_files(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    composer.classList.add('is-drop-target');
  });
  overlay.addEventListener('dragleave', (e) => {
    if (!overlay.contains(e.relatedTarget)) composer.classList.remove('is-drop-target');
  });
  overlay.addEventListener('drop', (e) => {
    if (!has_files(e)) return;
    e.preventDefault();
    composer.classList.remove('is-drop-target');
    add_photos(e.dataTransfer.files);
  });
  text_input.addEventListener('paste', (e) => {
    if (!e.clipboardData.files.length) return;
    e.preventDefault();
    add_photos(e.clipboardData.files);
  });
  text_input.addEventListener('input', render_composer);
  text_input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    send_comment();
  });
  attach_btn.addEventListener('click', () => photo_input.click());
  photo_input.addEventListener('change', async () => {
    await add_photos([...photo_input.files]);
    photo_input.value = '';
  });
  send_btn.addEventListener('click', send_comment);
  close_btn.addEventListener('click', close);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close();
  });
  viewer_close_btn.addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', (e) => {
    if (e.target !== viewer_image) viewer.close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) close();
  });
  window.addEventListener('session_ended', () => {
    close();
    saved_drafts.clear();
  });
  return { open, sync_with_board, handle_remote_change };
}

window.task_panel = create_task_panel();
