function create_theme_manager() {
  const STORAGE_KEY = 'sydex-theme';
  const THEME_NAMES = ['system', 'dark', 'light'];
  const system_light_query = window.matchMedia('(prefers-color-scheme: light)');

  function get_theme() {
    const saved_theme = localStorage.getItem(STORAGE_KEY);
    return THEME_NAMES.includes(saved_theme) ? saved_theme : 'dark';
  }

  function render_theme() {
    const theme = get_theme();
    const is_light = theme === 'light' || (theme === 'system' && system_light_query.matches);
    document.documentElement.dataset.theme = is_light ? 'light' : 'dark';
  }

  async function save_window_theme() {
    if (!window.electronAPI || !window.electronAPI.saveSettings) return;
    const theme = get_theme();
    try {
      const settings = await window.electronAPI.getSettings();
      if (settings.theme !== theme) await window.electronAPI.saveSettings({ theme });
    } catch (err) {
      console.error('Failed to save theme setting:', err);
    }
  }

  function set_theme(theme) {
    if (!THEME_NAMES.includes(theme)) return;
    localStorage.setItem(STORAGE_KEY, theme);
    render_theme();
    save_window_theme();
  }

  system_light_query.addEventListener('change', render_theme);
  render_theme();
  save_window_theme();

  return { get_theme, set_theme };
}

window.theme_manager = create_theme_manager();
