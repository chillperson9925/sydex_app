function create_connection_monitor() {
  const RETRY_DELAY_MS = 5000;
  const LOST_CONNECTION_DELAY_MS = 2000;
  const RESTORED_DELAY_MS = 700;

  const screen = document.getElementById('offline-screen');
  const title = document.getElementById('offline-title');
  const description = document.getElementById('offline-description');
  const retry_btn = document.getElementById('offline-retry-btn');
  let pending_check = null;
  let retry_timer = null;
  let lost_connection_timer = null;

  function set_text(element, translation_key) {
    element.dataset.i18n = translation_key;
    element.textContent = window.i18n.t(translation_key);
  }

  function show_screen() {
    const reason = navigator.onLine ? 'unreachable' : 'offline';
    set_text(title, `offline.${reason}.title`);
    set_text(description, `offline.${reason}.description`);
    screen.dataset.state = 'waiting';
    if (!screen.open) screen.showModal();
    clearTimeout(retry_timer);
    retry_timer = setTimeout(check, RETRY_DELAY_MS);
  }

  async function hide_screen() {
    clearTimeout(retry_timer);
    if (!screen.open) return;
    set_text(title, 'offline.restored.title');
    screen.dataset.state = 'restored';
    await new Promise(resolve => setTimeout(resolve, RESTORED_DELAY_MS));
    screen.close();
    window.dispatchEvent(new Event('connection_restored'));
  }

  async function run_check() {
    retry_btn.disabled = true;
    set_text(retry_btn, 'offline.checking');
    const is_reachable = await window.api.is_server_reachable();
    retry_btn.disabled = false;
    set_text(retry_btn, 'offline.retry');
    if (is_reachable) {
      await hide_screen();
    } else {
      show_screen();
    }
    return is_reachable;
  }

  function check() {
    if (!pending_check) {
      pending_check = run_check().finally(() => { pending_check = null; });
    }
    return pending_check;
  }

  function check_soon() {
    clearTimeout(lost_connection_timer);
    lost_connection_timer = setTimeout(check, LOST_CONNECTION_DELAY_MS);
  }

  async function wait_until_online() {
    if (await check()) return;
    await new Promise(resolve => window.addEventListener('connection_restored', resolve, { once: true }));
  }

  retry_btn.addEventListener('click', check);
  screen.addEventListener('cancel', (e) => e.preventDefault());
  window.addEventListener('offline', check_soon);
  window.addEventListener('socket_lost', check_soon);
  window.addEventListener('online', () => {
    if (screen.open) check();
  });

  return { wait_until_online };
}

window.connection_monitor = create_connection_monitor();
