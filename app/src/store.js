const SERVER_MANAGED_BOARD_KEYS = new Set(['hasCollaborators', 'isShared', 'ownerId', 'ownerName']);

function get_board_fingerprint(board) {
  return JSON.stringify(board, (key, value) => (SERVER_MANAGED_BOARD_KEYS.has(key) ? undefined : value));
}

function get_board_ids(boards) {
  return boards.map(board => board.id);
}

function sort_boards_by_ids(boards, ordered_ids) {
  const positions = new Map(ordered_ids.map((id, index) => [id, index]));
  const get_position = (board) => (positions.has(board.id) ? positions.get(board.id) : ordered_ids.length);
  return [...boards].sort((first, second) => get_position(first) - get_position(second));
}

function normalize_board_data(board_data) {
  const folders = board_data.folders || [];
  const folder_ids = new Set(folders.map(folder => folder.id));
  const boards = (board_data.boards || []).map(board => ({
    ...board,
    folderId: folder_ids.has(board.folderId) ? board.folderId : null
  }));
  return { ...board_data, folders, boards: sort_boards_by_ids(boards, board_data.board_order || []) };
}

class Store {
  constructor() {
    this._sync_queue = Promise.resolve();
    this._pending_operations = 0;
    this._has_queued_refresh = false;
    this.reset();
  }

  reset() {
    this.data = { boards: [], folders: [], activeBoardId: null };
    this._deletedBoardIds = [];
    this._is_loaded = false;
    this._mark_synced(this.data);
  }

  _mark_synced(board_data) {
    this._synced_boards = new Map(board_data.boards.map(board => [board.id, get_board_fingerprint(board)]));
    this._mark_synced_layout(board_data);
  }

  _mark_synced_layout(board_data) {
    this._synced_folders = JSON.stringify(board_data.folders);
    this._synced_order = JSON.stringify(get_board_ids(board_data.boards));
    this._synced_active_board_id = board_data.activeBoardId;
  }

  _enqueue(operation) {
    this._pending_operations += 1;
    const result = this._sync_queue.then(operation).finally(() => {
      this._pending_operations -= 1;
    });
    this._sync_queue = result.catch(() => {});
    return result;
  }

  _is_board_changed(board) {
    return this._synced_boards.get(board.id) !== get_board_fingerprint(board);
  }

  _are_folders_changed() {
    return JSON.stringify(this.data.folders) !== this._synced_folders;
  }

  _is_order_changed() {
    return JSON.stringify(get_board_ids(this.data.boards)) !== this._synced_order;
  }

  _has_unsaved_content() {
    return this._deletedBoardIds.length > 0
      || this._are_folders_changed()
      || this._is_order_changed()
      || this.data.boards.some(board => this._is_board_changed(board));
  }

  _merge_folders(remote_folders) {
    if (!this._are_folders_changed()) return remote_folders;
    return this._is_loaded ? this.data.folders : [...remote_folders, ...this.data.folders];
  }

  _merge_boards(remote_boards) {
    const local_boards = new Map(this.data.boards.map(board => [board.id, board]));
    const remote_ids = new Set(get_board_ids(remote_boards));
    const merged_boards = remote_boards
      .filter(board => !this._deletedBoardIds.includes(board.id))
      .map(board => {
        const local_board = local_boards.get(board.id);
        const is_remote_unchanged = this._synced_boards.get(board.id) === get_board_fingerprint(board);
        return local_board && is_remote_unchanged && this._is_board_changed(local_board)
          ? { ...board, ...local_board }
          : board;
      });
    const unsaved_new_boards = this.data.boards.filter(board => !remote_ids.has(board.id) && !this._synced_boards.has(board.id));
    return [...merged_boards, ...unsaved_new_boards];
  }

  _apply_remote(remote_data) {
    const remote = normalize_board_data(remote_data);
    const merged_boards = this._merge_boards(remote.boards);
    const keeps_local_order = this._is_loaded && this._is_order_changed();
    this.data = {
      ...remote,
      folders: this._merge_folders(remote.folders),
      boards: keeps_local_order ? sort_boards_by_ids(merged_boards, get_board_ids(this.data.boards)) : merged_boards,
      activeBoardId: this.data.activeBoardId
    };
    this._mark_synced(remote);
    this._is_loaded = true;
  }

  async _merge_cloud_data() {
    const token = window.api.token;
    if (!token) return false;
    const cloud_data = await window.api.getBoardData();
    if (window.api.token !== token) return false;
    this._apply_remote(cloud_data);
    return true;
  }

  async _refresh() {
    this._has_queued_refresh = false;
    try {
      return await this._merge_cloud_data();
    } catch (err) {
      console.error('Failed to refresh cloud data', err);
      return false;
    }
  }

  async sync_remote(pushed_data) {
    let is_synced = false;
    if (pushed_data && this._pending_operations === 0) {
      this._apply_remote(pushed_data);
      is_synced = true;
    } else if (!this._has_queued_refresh) {
      this._has_queued_refresh = true;
      is_synced = await this._enqueue(() => this._refresh());
    }
    if (is_synced && this._has_unsaved_content()) this.save();
    return is_synced;
  }

  load() {
    return this._enqueue(() => this._load_cloud_data());
  }

  save() {
    return this._enqueue(() => this._save_changes());
  }

  is_loaded() {
    return this._is_loaded;
  }

  wait_for_sync() {
    return this._sync_queue;
  }

  _build_payload() {
    const changed_boards = this.data.boards.filter(board => this._is_board_changed(board));
    const is_active_board_changed = this.data.activeBoardId !== this._synced_active_board_id;
    if (!is_active_board_changed && !this._has_unsaved_content()) return null;
    return { ...this.data, boards: changed_boards, board_order: get_board_ids(this.data.boards) };
  }

  async _load_cloud_data() {
    let is_loaded = false;
    if (window.api && window.api.token) {
      try {
        const cloudData = await window.api.getBoardData();
        is_loaded = true;
        // If user is brand new or has no data, it returns default {}
        if (Object.keys(cloudData).length > 0 && cloudData.boards) {
          this.data = cloudData;
        } else {
          this.data = { boards: [], folders: [], activeBoardId: null };
        }
      } catch (err) {
        console.error("Failed to load cloud data", err);
        if (typeof notify === 'function') {
          notify(window.i18n.t('notify.loadFailed'), 'error', 5000);
        }
        this.data = { boards: [], folders: [], activeBoardId: null };
      }
    } else {
      this.data = { boards: [], folders: [], activeBoardId: null };
    }

    this.data = normalize_board_data(this.data);
    this._deletedBoardIds = [];
    this._is_loaded = is_loaded;
    this._mark_synced(this.data);
  }

  async _save_changes() {
    if (window.api && window.api.token) {
      try {
        const token = window.api.token;
        if (!this._is_loaded && !(await this._merge_cloud_data())) return;
        const payload = this._build_payload();
        if (!payload) return;
        const sent_data = { ...this.data, boards: [...this.data.boards] };
        const sent_fingerprints = payload.boards.map(board => [board.id, get_board_fingerprint(board)]);
        const sent_folders = JSON.stringify(this.data.folders);
        const sent_deleted_ids = [...this._deletedBoardIds];
        if (sent_deleted_ids.length > 0) {
          payload._deletedBoardIds = sent_deleted_ids;
        }
        await window.api.saveBoardData(payload);
        if (window.api.token !== token) return;
        sent_deleted_ids.forEach(id => this._synced_boards.delete(id));
        sent_fingerprints.forEach(([id, fingerprint]) => this._synced_boards.set(id, fingerprint));
        this._mark_synced_layout(sent_data);
        this._synced_folders = sent_folders;
        // Clear deleted IDs after successful save
        this._deletedBoardIds = this._deletedBoardIds.filter(id => !sent_deleted_ids.includes(id));
      } catch (err) {
        console.error("Failed to save cloud data", err);
        if (typeof notify === 'function') {
          notify(window.i18n.t('notify.saveFailed'), 'error', 5000);
        }
      }
    }
  }

  getBoards() { return this.data.boards; }
  
  getActiveBoard() { 
    return this.data.boards.find(b => b.id === this.data.activeBoardId) || null; 
  }

  get_board(id) {
    return this.data.boards.find(board => board.id === id) || null;
  }

  addBoard(name, folderId = null) {
    const newBoard = { id: 'b' + Date.now().toString(), name, folderId, columns: [] };
    this.data.boards.push(newBoard);
    this.data.activeBoardId = newBoard.id;
    this.save();
    return newBoard;
  }

  deleteBoard(id) {
    this._deletedBoardIds.push(id);
    this.data.boards = this.data.boards.filter(b => b.id !== id);
    if (this.data.activeBoardId === id) {
      this.data.activeBoardId = this.data.boards.length > 0 ? this.data.boards[0].id : null;
    }
    this.save();
  }

  addFolder(name) {
    const newFolder = { id: 'f' + Date.now().toString(), name, expanded: true };
    this.data.folders.push(newFolder);
    this.save();
    return newFolder;
  }

  deleteFolder(id, deleteBoards = false) {
    this.data.folders = this.data.folders.filter(f => f.id !== id);
    if (deleteBoards) {
      // Track all boards being deleted with the folder
      this.data.boards.filter(b => b.folderId === id).forEach(b => {
        this._deletedBoardIds.push(b.id);
      });
      this.data.boards = this.data.boards.filter(b => b.folderId !== id);
      if (this.data.activeBoardId && !this.data.boards.find(b => b.id === this.data.activeBoardId)) {
        this.data.activeBoardId = this.data.boards.length > 0 ? this.data.boards[0].id : null;
      }
    } else {
      this.data.boards.forEach(b => {
        if (b.folderId === id) b.folderId = null;
      });
    }
    this.save();
  }

  toggleFolder(id) {
    const folder = this.data.folders.find(f => f.id === id);
    if (folder) {
      folder.expanded = !folder.expanded;
      this.save();
    }
  }

  moveBoardToFolder(boardId, folderId) {
    const board = this.data.boards.find(b => b.id === boardId);
    if (board) {
      board.folderId = folderId || null;
      this.save();
    }
  }

  setActiveBoard(id) {
    this.data.activeBoardId = id;
    this.save();
  }

  updateBoardName(id, newName) {
    const board = this.data.boards.find(b => b.id === id);
    if (board) {
      board.name = newName;
      this.save();
    }
  }

  setBoardBackground(id, background) {
    const board = this.data.boards.find(b => b.id === id);
    if (board) {
      board.background = background;
      this.save();
    }
  }

  reorderBoard(draggedId, targetId, is_after_target = false) {
    const boards = this.data.boards;
    const draggedIdx = boards.findIndex(b => b.id === draggedId);
    const targetIdx = boards.findIndex(b => b.id === targetId);
    if (draggedIdx === -1 || targetIdx === -1 || draggedIdx === targetIdx) return;
    const [dragged] = boards.splice(draggedIdx, 1);
    const newTargetIdx = boards.findIndex(b => b.id === targetId);
    boards.splice(is_after_target ? newTargetIdx + 1 : newTargetIdx, 0, dragged);
    this.save();
  }

  duplicateBoard(id) {
    const board = this.data.boards.find(b => b.id === id);
    if (board) {
      const clone = JSON.parse(JSON.stringify(board));
      clone.id = 'b' + Date.now().toString();
      clone.name = board.name + ' (Copy)';
      SERVER_MANAGED_BOARD_KEYS.forEach(key => delete clone[key]);
      clone.columns.forEach(col => {
        col.id = 'c' + Date.now().toString() + Math.random().toString(36).substr(2, 4);
        col.tasks.forEach(t => t.id = 't' + Date.now().toString() + Math.random().toString(36).substr(2, 4));
      });
      this.data.boards.push(clone);
      this.data.activeBoardId = clone.id;
      this.save();
      return clone;
    }
  }

  addColumn(name, board_id = this.data.activeBoardId) {
    const board = this.get_board(board_id);
    if (board) {
      const newCol = { id: 'c' + Date.now().toString(), name, tasks: [] };
      board.columns.push(newCol);
      this.save();
      return newCol;
    }
  }

  deleteColumn(colId) {
    const board = this.getActiveBoard();
    if (board) {
      board.columns = board.columns.filter(c => c.id !== colId);
      this.save();
    }
  }

  renameColumn(colId, newName, board_id = this.data.activeBoardId) {
    const board = this.get_board(board_id);
    if (board) {
      const col = board.columns.find(c => c.id === colId);
      if (col) {
        col.name = newName;
        this.save();
      }
    }
  }

  reorderColumn(draggedColId, targetColId) {
    const board = this.getActiveBoard();
    if (!board) return;

    const sourceIndex = board.columns.findIndex(c => c.id === draggedColId);
    if (sourceIndex === -1) return;
    
    const [draggedColumn] = board.columns.splice(sourceIndex, 1);
    
    if (!targetColId) {
      // Drop at the end
      board.columns.push(draggedColumn);
    } else {
      const targetIndex = board.columns.findIndex(c => c.id === targetColId);
      board.columns.splice(targetIndex, 0, draggedColumn);
    }
    
    this.save();
  }

  set_done_column(column_id, is_done) {
    const board = this.getActiveBoard();
    const column = board && board.columns.find(candidate => candidate.id === column_id);
    if (!column) return;
    if (is_done) {
      column.is_done = true;
    } else {
      delete column.is_done;
    }
    this.save();
  }

  addTask(colId, text, priority = 'none', assignedTo = 'none', due_date = null) {
    const board = this.getActiveBoard();
    if (board) {
      const col = board.columns.find(c => c.id === colId);
      if (col) {
        const newTask = { id: 't' + Date.now().toString(), text, priority, assignedTo };
        if (due_date) newTask.due_date = due_date;
        if (col.is_done) newTask.completed_at = Date.now();
        col.tasks.unshift(newTask);
        this.save();
        return newTask;
      }
    }
  }

  editTask(colId, taskId, newText, newPriority, newAssignedTo, new_due_date) {
    const board = this.getActiveBoard();
    if (board) {
      const col = board.columns.find(c => c.id === colId);
      if (col) {
        const task = col.tasks.find(t => t.id === taskId);
        if (task) {
          task.text = newText;
          if (newPriority !== undefined) {
            task.priority = newPriority;
          }
          if (newAssignedTo !== undefined) {
            task.assignedTo = newAssignedTo;
          }
          if (new_due_date) {
            task.due_date = new_due_date;
          } else if (new_due_date === null) {
            delete task.due_date;
          }
          this.save();
          return task;
        }
      }
    }
  }

  deleteTask(colId, taskId) {
    const board = this.getActiveBoard();
    if (board) {
      const col = board.columns.find(c => c.id === colId);
      if (col) {
        col.tasks = col.tasks.filter(t => t.id !== taskId);
        this.save();
      }
    }
  }

  clearColumnTasks(colId) {
    const board = this.getActiveBoard();
    if (board) {
      const col = board.columns.find(c => c.id === colId);
      if (col) {
        col.tasks = [];
        this.save();
      }
    }
  }

  moveTask(sourceColId, targetColId, taskId, targetIndex) {
    const board = this.getActiveBoard();
    if (!board) return;

    const sourceCol = board.columns.find(c => c.id === sourceColId);
    const targetCol = board.columns.find(c => c.id === targetColId);

    if (!sourceCol || !targetCol) return;

    const taskIndex = sourceCol.tasks.findIndex(t => t.id === taskId);
    if (taskIndex === -1) return;

    const [task] = sourceCol.tasks.splice(taskIndex, 1);
    if (targetCol.is_done && !sourceCol.is_done) {
      task.completed_at = Date.now();
    } else if (!targetCol.is_done) {
      delete task.completed_at;
    }
    
    if (targetIndex !== undefined && targetIndex !== -1) {
       targetCol.tasks.splice(targetIndex, 0, task);
    } else {
       targetCol.tasks.push(task);
    }
    
    this.save();
  }

  createSnapshot() {
    return JSON.stringify(this.data);
  }

  _merge_snapshot(snapshot, restores_active_board) {
    const current_boards = new Map(this.data.boards.map(board => [board.id, board]));
    const snapshot_board_ids = new Set(get_board_ids(snapshot.boards));
    const snapshot_folder_ids = new Set(snapshot.folders.map(folder => folder.id));
    const restored_boards = snapshot.boards
      .filter(board => current_boards.has(board.id) || !board.isShared)
      .map(board => {
        const current_board = current_boards.get(board.id);
        const is_restored_whole = !current_board || (restores_active_board && board.id === snapshot.activeBoardId);
        return is_restored_whole ? board : { ...current_board, folderId: board.folderId };
      });
    return {
      ...this.data,
      activeBoardId: snapshot.activeBoardId,
      folders: [...snapshot.folders, ...this.data.folders.filter(folder => !snapshot_folder_ids.has(folder.id))],
      boards: [...restored_boards, ...this.data.boards.filter(board => !snapshot_board_ids.has(board.id))]
    };
  }

  restoreSnapshot(snapshotString, restores_active_board = false) {
    try {
      this.data = this._merge_snapshot(JSON.parse(snapshotString), restores_active_board);
      const restored_ids = new Set(get_board_ids(this.data.boards));
      this._deletedBoardIds = this._deletedBoardIds.filter(id => !restored_ids.has(id));
      this.save();
    } catch (e) {
      console.error("Failed to restore snapshot", e);
    }
  }
}

const store = new Store();
