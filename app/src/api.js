const BASE_URL = 'https://sydex.ardentdev.shop/api';
const WS_URL = 'https://sydex.ardentdev.shop';
const CONNECTION_TIMEOUT_MS = 8000;

class ApiService {
  constructor() {
    this.token = localStorage.getItem('sydex_token');
    this.socket = null;
    this._onBoardUpdatedCallback = null;
    this._on_comments_changed = null;
    this._socket_token = null;
    this._replaced_token = null;
    this._password_change = Promise.resolve();
  }

  connectSocket() {
    if (this.socket) return; // Already connected
    if (!this.token) return;

    this.socket = io(WS_URL, {
      auth: (send_auth) => {
        this._socket_token = this.token;
        send_auth({ token: this.token });
      },
      transports: ['websocket', 'polling']
    });

    this.socket.on('connect', () => {
      console.log('WebSocket connected');
      if (this._onBoardUpdatedCallback) {
        this._onBoardUpdatedCallback({});
      }
      if (this._on_comments_changed) this._on_comments_changed({});
    });

    this.socket.on('comments-changed', (data) => {
      if (this._on_comments_changed) this._on_comments_changed(data);
    });

    this.socket.on('board-updated', (data) => {
      console.log('Board updated by:', data.updatedBy);
      if (this._onBoardUpdatedCallback) {
        this._onBoardUpdatedCallback(data);
      }
    });

    this.socket.on('session-ended', async () => {
      await this._password_change;
      if (this._socket_token === this.token) {
        this._handleSessionExpired();
      } else {
        this._reconnect_socket();
      }
    });

    this.socket.on('disconnect', (reason) => {
      console.log('WebSocket disconnected');
      if (reason !== 'io client disconnect') window.dispatchEvent(new Event('socket_lost'));
    });
  }

  disconnectSocket() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  _reconnect_socket() {
    this.disconnectSocket();
    this.connectSocket();
  }

  onBoardUpdated(callback) {
    this._onBoardUpdatedCallback = callback;
  }

  on_comments_changed(callback) {
    this._on_comments_changed = callback;
  }

  refresh_boards() {
    if (this.token && this._onBoardUpdatedCallback) this._onBoardUpdatedCallback({});
  }

  async is_server_reachable() {
    if (!navigator.onLine) return false;
    try {
      const res = await fetch(`${WS_URL}/`, { cache: 'no-store', signal: AbortSignal.timeout(CONNECTION_TIMEOUT_MS) });
      return res.status < 500;
    } catch (err) {
      return false;
    }
  }

  setToken(token, user) {
    this.token = token;
    this._replaced_token = null;
    if (token) {
      localStorage.setItem('sydex_token', token);
      if (user) localStorage.setItem('sydex_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('sydex_token');
      localStorage.removeItem('sydex_user');
    }
  }

  _replace_token(new_token) {
    const old_token = this.token;
    this.setToken(new_token);
    this._replaced_token = old_token;
    if (this.socket && !this.socket.connected) this._reconnect_socket();
  }

  getHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }
    if (this.socket && this.socket.id) {
      headers['X-Socket-Id'] = this.socket.id;
    }
    return headers;
  }

  async _fetch(url, options = {}) {
    const res = await fetch(url, options);
    if (res.status === 401) {
      await this._password_change;
      const sent_authorization = options.headers && options.headers.Authorization;
      if (this._replaced_token && sent_authorization === `Bearer ${this._replaced_token}`) {
        return this._fetch(url, { ...options, headers: this.getHeaders() });
      }
      const is_from_old_session = this.token && sent_authorization !== `Bearer ${this.token}`;
      if (!is_from_old_session) this._handleSessionExpired();
      throw new Error('Session expired. Please log in again.');
    }
    return res;
  }

  _handleSessionExpired() {
    if (this._sessionExpiredHandled) return;
    this._sessionExpiredHandled = true;

    this.setToken(null);
    this.disconnectSocket();

    const authScreen = document.getElementById('auth-screen');
    if (authScreen) authScreen.classList.remove('hidden');

    const boardView = document.getElementById('board-view');
    if (boardView) boardView.classList.add('hidden');
    const homeView = document.getElementById('home-view');
    if (homeView) homeView.classList.add('hidden');
    window.dispatchEvent(new Event('session_ended'));

    if (typeof notify === 'function') {
      notify(window.i18n.t('serverError.Session expired. Please log in again.'), 'warning', 6000);
    }

    setTimeout(() => { this._sessionExpiredHandled = false; }, 3000);
  }

  async login(email, password) {
    const res = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) {
      const error = new Error(data.message || 'Login failed');
      error.retry_minutes = data.retry_minutes;
      throw error;
    }
    this.setToken(data.token, data.user);
    return data;
  }

  async checkUser(username, email) {
    const res = await fetch(`${BASE_URL}/auth/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Validation failed');
    return data;
  }

  async register(username, email, password, { theme, permEmails, permTelemetry } = {}) {
    const res = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password, theme, permEmails, permTelemetry })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Registration failed');
    this.setToken(data.token, data.user);
    return data;
  }

  async _post_password_reset(action, body) {
    const res = await fetch(`${BASE_URL}/auth/password-reset/${action}`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(data.message || 'Password reset failed');
      error.error_code = data.error_code || 'server_error';
      throw error;
    }
    return data;
  }

  request_password_reset(email, language) {
    return this._post_password_reset('request', { email, language });
  }

  confirm_password_reset(email, code, new_password) {
    const signed_in_token = this.token;
    const request = this._post_password_reset('confirm', { email, code, new_password }).then(data => {
      if (signed_in_token && data.token && this.token === signed_in_token) this._replace_token(data.token);
      return data;
    });
    this._password_change = request.catch(() => {});
    return request;
  }

  async getPermissions() {
    const res = await this._fetch(`${BASE_URL}/auth/permissions`, {
      headers: this.getHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to fetch permissions');
    return data;
  }

  async updatePermissions(perms) {
    const res = await this._fetch(`${BASE_URL}/auth/permissions`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(perms)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to update permissions');
    return data;
  }

  async getBoardData() {
    const res = await this._fetch(`${BASE_URL}/data`, {
      headers: this.getHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to fetch data');
    return data;
  }

  async saveBoardData(boardData) {
    const res = await this._fetch(`${BASE_URL}/data`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(boardData)
    });
    if (!res.ok) throw new Error('Failed to save data');
    return await res.json();
  }

  async generateInvite(boardId, forceNew = false) {
    const res = await this._fetch(`${BASE_URL}/data/invite`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ boardId, forceNew })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to generate invite');
    return data;
  }

  async joinBoard(code) {
    const res = await this._fetch(`${BASE_URL}/data/join`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ code })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to join board');
    return data;
  }

  async leaveBoard(boardId) {
    const res = await this._fetch(`${BASE_URL}/data/leave`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ boardId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to leave board');
    return data;
  }

  async updateAvatar(base64Image) {
    const res = await this._fetch(`${BASE_URL}/auth/avatar`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify({ avatar: base64Image })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to update avatar');

    // Update local storage user with new avatar
    if (data.user) {
      this.setToken(this.token, data.user);
    }
    return data;
  }

  async getCollaborators(boardId) {
    const res = await this._fetch(`${BASE_URL}/data/collaborators/${boardId}`, {
      headers: this.getHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to fetch collaborators');
    return data;
  }

  async kickCollaborator(boardId, userId) {
    const res = await this._fetch(`${BASE_URL}/data/kick`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ boardId, userId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to remove collaborator');
    return data;
  }

  async banCollaborator(boardId, userId) {
    const res = await this._fetch(`${BASE_URL}/data/ban`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ boardId, userId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to ban collaborator');
    return data;
  }

  async getBannedUsers(boardId) {
    const res = await this._fetch(`${BASE_URL}/data/banned/${boardId}`, {
      headers: this.getHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to fetch banned users');
    return data;
  }

  async unbanUser(boardId, userId) {
    const res = await this._fetch(`${BASE_URL}/data/unban`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ boardId, userId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to unban user');
    return data;
  }

  async _request_comments(path, options = {}) {
    const res = await this._fetch(`${BASE_URL}/comments/${path}`, { ...options, headers: this.getHeaders() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Server error');
    return data;
  }

  get_comment_counts(board_id) {
    return this._request_comments(board_id);
  }

  get_comments(board_id, task_id) {
    return this._request_comments(`${board_id}/${task_id}`);
  }

  get_comment_photo(board_id, task_id, comment_id, photo_index) {
    return this._request_comments(`${board_id}/${task_id}/${comment_id}/photos/${photo_index}`);
  }

  add_comment(board_id, task_id, comment) {
    return this._request_comments(`${board_id}/${task_id}`, { method: 'POST', body: JSON.stringify(comment) });
  }

  delete_comment(board_id, task_id, comment_id) {
    return this._request_comments(`${board_id}/${task_id}/${comment_id}`, { method: 'DELETE' });
  }
}

const api = new ApiService();
window.api = api; // Make it available globally
