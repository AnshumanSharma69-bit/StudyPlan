/* ═══════════════════════════════════════════════════════════════════
   StudyOS — app.js  (v2 — Enhanced)
   Improvements over v1:
   ▸ Modular namespace pattern: Storage | State | UI | TaskManager | Pomodoro
   ▸ Undo / restore deleted tasks (5s window)
   ▸ Sort tasks by manual / deadline / priority / subject / recent
   ▸ Animated stat counters
   ▸ Nav badges for pending task counts
   ▸ Per-task color tags
   ▸ Better drag-and-drop with drop-zone highlighting
   ▸ Form validation with shake animation + inline error messages
   ▸ Debounced search
   ▸ Richer empty states with contextual messaging
   ▸ Enhanced calendar cell task counts
   ▸ Number key shortcuts (1-5) for view switching
   ▸ Page title updates with Pomodoro timer
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

/* ═══════════════════════════════════════════════════════════════════
   MODULE: Storage — pure localStorage helpers
   ═══════════════════════════════════════════════════════════════════ */
const Storage = {
  get(key, fallback = null) {
    try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { console.warn('localStorage write failed', key); }
  },
};

/* ═══════════════════════════════════════════════════════════════════
   MODULE: State — single source of truth
   ═══════════════════════════════════════════════════════════════════ */
const State = {
  tasks:            Storage.get('studyos_tasks', []),
  settings:         Storage.get('studyos_settings', {}),
  currentView:      'dashboard',
  filter:           'all',
  sort:             'manual',
  searchQuery:      '',
  editingId:        null,
  selectedPriority: 'medium',
  selectedColor:    'cyan',
  calDate:          new Date(),
  calSelected:      null,
  weekOffset:       0,
  deletedStack:     [],
  pomo: {
    running: false, mode: 'focus',
    session: 1, remaining: 25 * 60, total: 25 * 60, timer: null,
  },
  save() {
    Storage.set('studyos_tasks',    this.tasks);
    Storage.set('studyos_settings', this.settings);
  },
};

/* ═══════════════════════════════════════════════════════════════════
   MODULE: Utils — pure helper functions
   ═══════════════════════════════════════════════════════════════════ */
const Utils = {
  genId: () => '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36),
  padZero: n => String(n).padStart(2, '0'),

  formatDate(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    const today = new Date(); today.setHours(0,0,0,0);
    const taskDay = new Date(d); taskDay.setHours(0,0,0,0);
    const diff = Math.round((taskDay - today) / 864e5);
    const time = d.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
    if (diff === 0)  return `Today ${time}`;
    if (diff === 1)  return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    if (diff < 0)   return `${Math.abs(diff)}d overdue`;
    return d.toLocaleDateString([], { month:'short', day:'numeric' }) + ' ' + time;
  },

  isOverdue: t => !!(t.deadline && !t.completed && new Date(t.deadline) < new Date()),
  prioColor: p => ({ high:'var(--red)', medium:'var(--amber)', low:'var(--green)' })[p] || 'var(--cyan)',
  tagColor:  c => `var(--${c || 'cyan'})`,

  debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  },

  /* Animate a number counter from its current displayed value to target */
  animateCount(el, target, suffix = '') {
    if (!el) return;
    const from  = parseFloat(el.textContent) || 0;
    if (from === target) return;
    const steps = 18;
    let   i     = 0;
    const tick  = () => {
      i++;
      const val = from + (target - from) * (i / steps);
      el.textContent = Math.round(i < steps ? val : target) + suffix;
      if (i < steps) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
};

/* ═══════════════════════════════════════════════════════════════════
   QUOTES
   ═══════════════════════════════════════════════════════════════════ */
const QUOTES = [
  { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
  { text: "It always seems impossible until it's done.", author: "Nelson Mandela" },
  { text: "Don't watch the clock; do what it does — keep going.", author: "Sam Levenson" },
  { text: "Success is the sum of small efforts, repeated day in and day out.", author: "Robert Collier" },
  { text: "The expert in anything was once a beginner.", author: "Helen Hayes" },
  { text: "Study hard what interests you the most in the most undisciplined way.", author: "Richard Feynman" },
  { text: "An investment in knowledge pays the best interest.", author: "Benjamin Franklin" },
  { text: "Education is not the filling of a pail, but the lighting of a fire.", author: "W.B. Yeats" },
  { text: "Learning never exhausts the mind.", author: "Leonardo da Vinci" },
  { text: "Push yourself, because no one else is going to do it for you.", author: "Unknown" },
  { text: "Great things never came from comfort zones.", author: "Unknown" },
  { text: "It does not matter how slowly you go, as long as you do not stop.", author: "Confucius" },
  { text: "You are braver than you believe, stronger than you seem, and smarter than you think.", author: "A.A. Milne" },
  { text: "Hard work beats talent when talent doesn't work hard.", author: "Tim Notke" },
  { text: "The beautiful thing about learning is that no one can take it away from you.", author: "B.B. King" },
];
let _qIdx = Math.floor(Math.random() * QUOTES.length);
const Quotes = {
  current: () => QUOTES[_qIdx],
  next()   { _qIdx = (_qIdx + 1) % QUOTES.length; return QUOTES[_qIdx]; },
};

/* ═══════════════════════════════════════════════════════════════════
   MODULE: UI — DOM interaction helpers (theme, toasts, undo, nav, sidebar)
   ═══════════════════════════════════════════════════════════════════ */
const UI = {
  /* Toast */
  toast(message, type = 'info', duration = 3000) {
    const icons  = { success:'fa-circle-check', error:'fa-circle-xmark', info:'fa-circle-info' };
    const colors = { success:'var(--green)', error:'var(--red)', info:'var(--cyan)' };
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<i class="fa-solid ${icons[type]}" style="color:${colors[type]}"></i> ${message}`;
    document.getElementById('toastContainer').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, duration);
  },

  /* Undo snackbar */
  _undoTimer: null,
  showUndo(message, onUndo) {
    clearTimeout(this._undoTimer);
    const snack  = document.getElementById('undoSnackbar');
    document.getElementById('undoMessage').textContent = message;

    // Replace button to clear old listeners cleanly
    const oldBtn = document.getElementById('undoBtn');
    const newBtn = oldBtn.cloneNode(true);
    oldBtn.parentNode.replaceChild(newBtn, oldBtn);
    newBtn.onclick = () => { onUndo(); snack.classList.remove('visible'); clearTimeout(this._undoTimer); };

    snack.classList.add('visible');
    this._undoTimer = setTimeout(() => snack.classList.remove('visible'), 5000);
  },

  /* Validation */
  setFieldError(fieldId, message) {
    const group = document.getElementById(fieldId)?.closest('.form-group');
    if (!group) return;
    group.classList.add('has-error');
    group.querySelector('.form-error-msg')?.remove();
    const err = document.createElement('div');
    err.className = 'form-error-msg';
    err.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${message}`;
    group.appendChild(err);
  },

  clearFieldErrors() {
    document.querySelectorAll('.form-group.has-error').forEach(g => {
      g.classList.remove('has-error');
      g.querySelector('.form-error-msg')?.remove();
    });
  },

  /* Nav badges showing pending task counts */
  updateNavBadges() {
    const pending  = State.tasks.filter(t => !t.completed).length;
    const todayStr = new Date().toDateString();
    const todayDue = State.tasks.filter(t =>
      t.deadline && !t.completed && new Date(t.deadline).toDateString() === todayStr
    ).length;
    const badgeTasks    = document.getElementById('navBadgeTasks');
    const badgeCalendar = document.getElementById('navBadgeCalendar');
    if (badgeTasks)    badgeTasks.textContent    = pending  || '';
    if (badgeCalendar) badgeCalendar.textContent = todayDue || '';
  },

  /* Sidebar */
  initSidebar() {
    const sidebar = document.getElementById('sidebar');
    document.getElementById('sidebarToggle').addEventListener('click', () => {
      sidebar.classList.toggle('collapsed');
      State.settings.sidebarCollapsed = sidebar.classList.contains('collapsed');
      State.save();
    });
    document.getElementById('mobileMenuBtn').addEventListener('click', () => {
      sidebar.classList.toggle('mobile-open');
    });
    if (State.settings.sidebarCollapsed) sidebar.classList.add('collapsed');

    // Close sidebar on outside click (mobile)
    document.addEventListener('click', e => {
      if (window.innerWidth <= 900 &&
          !sidebar.contains(e.target) &&
          !document.getElementById('mobileMenuBtn').contains(e.target)) {
        sidebar.classList.remove('mobile-open');
      }
    });
  },

  /* Theme */
  applyTheme() {
    const isLight = State.settings.theme === 'light';
    document.documentElement.setAttribute('data-theme', isLight ? 'light' : 'dark');
    document.getElementById('themeToggle').checked = isLight;
  },
  initTheme() {
    this.applyTheme();
    document.getElementById('themeToggle').addEventListener('change', e => {
      State.settings.theme = e.target.checked ? 'light' : 'dark';
      State.save();
      this.applyTheme();
    });
  },
};

/* ═══════════════════════════════════════════════════════════════════
   MODULE: TaskManager — CRUD, sort, filter
   ═══════════════════════════════════════════════════════════════════ */
const TaskManager = {
  /* Return sorted + filtered tasks */
  getVisible() {
    let tasks = [...State.tasks];

    if (State.searchQuery) {
      const q = State.searchQuery;
      tasks = tasks.filter(t =>
        t.subject.toLowerCase().includes(q) ||
        t.topic.toLowerCase().includes(q)   ||
        (t.notes || '').toLowerCase().includes(q)
      );
    }

    switch (State.filter) {
      case 'high':      tasks = tasks.filter(t => t.priority === 'high'   && !t.completed); break;
      case 'medium':    tasks = tasks.filter(t => t.priority === 'medium' && !t.completed); break;
      case 'low':       tasks = tasks.filter(t => t.priority === 'low'    && !t.completed); break;
      case 'completed': tasks = tasks.filter(t => t.completed); break;
    }

    if (State.sort === 'deadline') {
      tasks.sort((a,b) => {
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline) - new Date(b.deadline);
      });
    } else if (State.sort === 'priority') {
      const order = { high:0, medium:1, low:2 };
      tasks.sort((a,b) => (order[a.priority] ?? 1) - (order[b.priority] ?? 1));
    } else if (State.sort === 'subject') {
      tasks.sort((a,b) => a.subject.localeCompare(b.subject));
    } else if (State.sort === 'created') {
      tasks.sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    return tasks;
  },

  add(data) {
    const task = {
      id:        Utils.genId(),
      ...data,
      completed: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    State.tasks.push(task);
    State.save();
    scheduleReminder(task);
    return task;
  },

  update(id, data) {
    const idx = State.tasks.findIndex(t => t.id === id);
    if (idx === -1) return null;
    State.tasks[idx] = { ...State.tasks[idx], ...data, updatedAt: new Date().toISOString() };
    State.save();
    return State.tasks[idx];
  },

  /* Soft-delete: push to undo stack and show snackbar */
  delete(id) {
    const idx = State.tasks.findIndex(t => t.id === id);
    if (idx === -1) return;
    const [task] = State.tasks.splice(idx, 1);
    State.deletedStack.push({ task, index: idx });
    State.save();
    UI.showUndo(`"${task.topic}" deleted`, () => this.restore());
  },

  restore() {
    const entry = State.deletedStack.pop();
    if (!entry) return;
    State.tasks.splice(Math.min(entry.index, State.tasks.length), 0, entry.task);
    State.save();
    UI.toast(`"${entry.task.topic}" restored!`, 'success');
    renderCurrentView();
    UI.updateNavBadges();
    Renderer.refreshPomodoroSelect();
  },

  toggleComplete(id) {
    const task = State.tasks.find(t => t.id === id);
    if (!task) return;
    task.completed = !task.completed;
    task.updatedAt = new Date().toISOString();
    if (task.completed) UI.toast(`"${task.topic}" completed! 🎉`, 'success');
    State.save();
  },

  reorder(srcId, targetId) {
    const si = State.tasks.findIndex(t => t.id === srcId);
    const ti = State.tasks.findIndex(t => t.id === targetId);
    if (si === -1 || ti === -1 || si === ti) return;
    const [removed] = State.tasks.splice(si, 1);
    State.tasks.splice(ti, 0, removed);
    State.save();
  },
};

/* ═══════════════════════════════════════════════════════════════════
   MODULE: Modal — task add/edit form
   ═══════════════════════════════════════════════════════════════════ */
const Modal = {
  open(mode = 'add', taskId = null) {
    State.editingId = taskId;
    document.getElementById('modalTitle').textContent = mode === 'add' ? 'New Task' : 'Edit Task';
    this._clearForm();

    if (mode === 'edit' && taskId) {
      const t = State.tasks.find(t => t.id === taskId);
      if (!t) return;
      document.getElementById('taskSubject').value  = t.subject  || '';
      document.getElementById('taskTopic').value    = t.topic    || '';
      document.getElementById('taskDeadline').value = t.deadline ? t.deadline.slice(0,16) : '';
      document.getElementById('taskNotes').value    = t.notes    || '';
      document.getElementById('taskEstTime').value  = t.estTime  || '';
      State.selectedPriority = t.priority || 'medium';
      State.selectedColor    = t.color    || 'cyan';
    }

    this._syncControls();
    document.getElementById('taskModal').classList.add('open');
    requestAnimationFrame(() => document.getElementById('taskSubject').focus());
  },

  close() {
    document.getElementById('taskModal').classList.remove('open');
    UI.clearFieldErrors();
    State.editingId = null;
  },

  _clearForm() {
    ['taskSubject','taskTopic','taskNotes','taskEstTime'].forEach(id => { document.getElementById(id).value = ''; });
    document.getElementById('taskDeadline').value = '';
    State.selectedPriority = 'medium';
    State.selectedColor    = 'cyan';
  },

  _syncControls() {
    document.querySelectorAll('.prio-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.prio === State.selectedPriority));
    document.querySelectorAll('.color-swatch').forEach(s =>
      s.classList.toggle('active', s.dataset.color === State.selectedColor));
  },

  save() {
    UI.clearFieldErrors();
    const subject  = document.getElementById('taskSubject').value.trim();
    const topic    = document.getElementById('taskTopic').value.trim();
    const deadline = document.getElementById('taskDeadline').value;
    const notes    = document.getElementById('taskNotes').value.trim();
    const estTime  = parseInt(document.getElementById('taskEstTime').value) || null;

    let valid = true;
    if (!subject) { UI.setFieldError('taskSubject', 'Subject is required'); valid = false; }
    if (!topic)   { UI.setFieldError('taskTopic',   'Topic is required');   valid = false; }
    if (estTime !== null && estTime < 1) { UI.setFieldError('taskEstTime', 'Must be at least 1 minute'); valid = false; }
    if (!valid) return;

    // Warn (non-blocking) if deadline is past
    if (deadline && new Date(deadline) < new Date() && !State.editingId) {
      UI.setFieldError('taskDeadline', 'Deadline is in the past — saved anyway');
    }

    const data = { subject, topic, deadline, notes, estTime, priority: State.selectedPriority, color: State.selectedColor };

    if (State.editingId) {
      TaskManager.update(State.editingId, data);
      UI.toast('Task updated!', 'success');
    } else {
      TaskManager.add(data);
      UI.toast('Task added!', 'success');
    }

    this.close();
    renderCurrentView();
    UI.updateNavBadges();
    Renderer.refreshPomodoroSelect();
  },

  initListeners() {
    document.getElementById('openAddModal').addEventListener('click', () => this.open('add'));
    document.getElementById('closeModal').addEventListener('click',  () => this.close());
    document.getElementById('cancelModal').addEventListener('click', () => this.close());
    document.getElementById('saveTask').addEventListener('click',    () => this.save());
    document.getElementById('emptyStateCta')?.addEventListener('click', () => this.open('add'));

    document.getElementById('taskModal').addEventListener('click', e => {
      if (e.target === e.currentTarget) this.close();
    });

    document.querySelectorAll('.prio-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        State.selectedPriority = btn.dataset.prio;
        this._syncControls();
      });
    });

    document.querySelectorAll('.color-swatch').forEach(sw => {
      sw.addEventListener('click', () => {
        State.selectedColor = sw.dataset.color;
        this._syncControls();
      });
    });

    // Enter key saves (unless in textarea)
    document.getElementById('taskModal').addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); this.save(); }
    });
  },
};

/* ═══════════════════════════════════════════════════════════════════
   MODULE: DragDrop — improved with drop-zone visual
   ═══════════════════════════════════════════════════════════════════ */
const DragDrop = {
  srcId: null,
  _dragEl: null,

  init(card, taskId) {
    card.draggable = true;
    card.addEventListener('dragstart', e => {
      this.srcId   = taskId;
      this._dragEl = e.currentTarget;
      e.dataTransfer.effectAllowed = 'move';
      setTimeout(() => this._dragEl?.classList.add('dragging'), 0);
    });
    card.addEventListener('dragend', () => {
      this._dragEl?.classList.remove('dragging');
      document.querySelectorAll('.drag-over').forEach(c => c.classList.remove('drag-over'));
      this.srcId = null; this._dragEl = null;
    });
    card.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (card.dataset.id !== this.srcId) card.classList.add('drag-over');
    });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', e => {
      e.preventDefault();
      document.querySelectorAll('.drag-over').forEach(c => c.classList.remove('drag-over'));
      if (this.srcId && this.srcId !== taskId && State.sort === 'manual') {
        TaskManager.reorder(this.srcId, taskId);
        renderCurrentView();
      }
    });
  },
};

/* ═══════════════════════════════════════════════════════════════════
   MODULE: Renderer — all view rendering
   ═══════════════════════════════════════════════════════════════════ */
const Renderer = {

  dashboard() {
    document.getElementById('dashDate').textContent =
      new Date().toLocaleDateString('en-US', { weekday:'long', year:'numeric', month:'long', day:'numeric' });

    const all       = State.tasks;
    const completed = all.filter(t => t.completed);
    const overdue   = all.filter(t => Utils.isOverdue(t));
    const pct       = all.length ? Math.round((completed.length / all.length) * 100) : 0;

    Utils.animateCount(document.getElementById('statTotal'),   all.length);
    Utils.animateCount(document.getElementById('statDone'),    completed.length);
    Utils.animateCount(document.getElementById('statOverdue'), overdue.length);
    document.getElementById('statPct').textContent     = pct + '%';
    document.getElementById('progressLabel').textContent = `${completed.length} / ${all.length} tasks`;
    document.getElementById('progressFill').style.width  = pct + '%';

    // Today's tasks
    const todayStr  = new Date().toDateString();
    const todayTasks = all.filter(t => t.deadline && new Date(t.deadline).toDateString() === todayStr);
    this.miniList('todayTasksList', todayTasks);

    // High priority cards
    const highTasks = all.filter(t => t.priority === 'high' && !t.completed).slice(0, 6);
    const hpEl = document.getElementById('highPriorityList');
    hpEl.innerHTML = '';
    if (!highTasks.length) {
      hpEl.innerHTML = '<p style="color:var(--text-muted);font-size:.88rem;padding:.5rem 0">No high-priority tasks. You\'re crushing it! 🎉</p>';
    } else {
      highTasks.forEach((t, i) => {
        const card = this.taskCard(t);
        card.style.animationDelay = `${i * 55}ms`;
        hpEl.appendChild(card);
      });
    }

    const q = Quotes.current();
    document.getElementById('quoteText').textContent   = `"${q.text}"`;
    document.getElementById('quoteAuthor').textContent = `— ${q.author}`;
  },

  miniList(containerId, tasks) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = '';
    if (!tasks.length) {
      el.innerHTML = '<div class="mini-task-empty">Nothing scheduled here.</div>';
      return;
    }
    tasks.forEach(t => {
      const item = document.createElement('div');
      item.className = 'mini-task' + (t.completed ? ' completed' : '');
      item.innerHTML = `
        <span class="mini-task-dot" style="background:${Utils.tagColor(t.color || t.priority)}"></span>
        <div class="mini-task-body">
          <div class="mini-task-subject">${t.subject}</div>
          <div class="mini-task-topic">${t.topic}</div>
        </div>
        ${t.deadline ? `<span style="font-size:.7rem;color:var(--text-muted);white-space:nowrap;flex-shrink:0">${Utils.formatDate(t.deadline)}</span>` : ''}
      `;
      item.addEventListener('click', () => Modal.open('edit', t.id));
      el.appendChild(item);
    });
  },

  taskCard(task) {
    const card = document.createElement('div');
    card.className = 'task-card' + (task.completed ? ' completed' : '');
    card.dataset.id   = task.id;
    card.dataset.prio = task.priority;

    const overdue = Utils.isOverdue(task);
    const color   = Utils.tagColor(task.color || 'cyan');

    const deadlineHtml = task.deadline
      ? `<span class="tag ${overdue ? 'tag-overdue' : 'tag-deadline'}">
           <i class="fa-solid fa-clock"></i> ${Utils.formatDate(task.deadline)}
         </span>`
      : '';
    const estHtml = task.estTime
      ? `<span class="task-time-badge"><i class="fa-regular fa-clock"></i> ${task.estTime}m</span>`
      : '';

    card.innerHTML = `
      <span class="color-stripe" style="background:${color}; box-shadow:0 0 6px ${color}40"></span>
      <div class="task-card-top">
        <span class="task-subject" style="color:${color}">${task.subject}</span>
        ${overdue ? '<span style="font-size:.65rem;color:var(--red);font-family:var(--font-mono);font-weight:700;letter-spacing:.05em">OVERDUE</span>' : ''}
      </div>
      <div class="task-topic">${task.topic}</div>
      <div class="task-meta">
        <span class="tag tag-${task.priority}">${{high:'🔥',medium:'⚡',low:'💧'}[task.priority]} ${task.priority}</span>
        ${deadlineHtml}
      </div>
      ${task.notes ? `<div class="task-notes">${task.notes}</div>` : ''}
      <div class="task-card-footer">
        <div>${estHtml}</div>
        <div class="task-card-actions">
          <button class="task-action-btn btn-complete" title="${task.completed ? 'Undo completion' : 'Mark as complete'}">
            <i class="fa-solid ${task.completed ? 'fa-rotate-left' : 'fa-check'}"></i>
            ${task.completed ? 'Undo' : 'Done'}
          </button>
          <button class="task-action-btn btn-edit" title="Edit">
            <i class="fa-solid fa-pen"></i>
          </button>
          <button class="task-action-btn btn-delete" title="Delete">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      </div>
    `;

    card.querySelector('.btn-complete').addEventListener('click', () => {
      TaskManager.toggleComplete(task.id);
      renderCurrentView();
      UI.updateNavBadges();
    });
    card.querySelector('.btn-edit').addEventListener('click',   () => Modal.open('edit', task.id));
    card.querySelector('.btn-delete').addEventListener('click', () => {
      TaskManager.delete(task.id);
      renderCurrentView();
      UI.updateNavBadges();
      Renderer.refreshPomodoroSelect();
    });

    DragDrop.init(card, task.id);
    return card;
  },

  taskList() {
    const tasks     = TaskManager.getVisible();
    const container = document.getElementById('taskListContainer');
    const empty     = document.getElementById('emptyState');

    container.innerHTML = '';

    if (tasks.length === 0) {
      empty.classList.remove('hidden');
      container.style.display = 'none';

      // Contextual empty state messages
      const iconEl  = empty.querySelector('.empty-state-icon i');
      const title   = document.getElementById('emptyStateTitle');
      const desc    = document.getElementById('emptyStateDesc');

      if (State.searchQuery) {
        iconEl.className  = 'fa-solid fa-magnifying-glass';
        title.textContent = 'No results found';
        desc.textContent  = `No tasks match "${State.searchQuery}". Try a different search term.`;
      } else if (State.filter === 'completed') {
        iconEl.className  = 'fa-solid fa-party-horn';
        title.textContent = 'Nothing completed yet';
        desc.textContent  = 'Complete some tasks and they\'ll appear here.';
      } else if (State.filter !== 'all') {
        iconEl.className  = 'fa-solid fa-filter-circle-xmark';
        title.textContent = 'No tasks in this filter';
        desc.textContent  = 'Switch to "All" to see everything, or add a new task.';
      } else {
        iconEl.className  = 'fa-solid fa-rocket';
        title.textContent = 'Ready to launch?';
        desc.textContent  = 'Add your first study task to start tracking your learning journey.';
      }
      return;
    }

    empty.classList.add('hidden');
    container.style.display = '';

    const pending = tasks.filter(t => !t.completed).length;
    document.getElementById('taskCountLabel').textContent =
      `${tasks.length} task${tasks.length !== 1 ? 's' : ''} · ${pending} pending${State.sort === 'manual' ? ' · Drag to reorder' : ''}`;

    tasks.forEach((t, i) => {
      const card = this.taskCard(t);
      card.style.animationDelay = `${i * 40}ms`;
      container.appendChild(card);
    });
  },

  calendar() {
    const year  = State.calDate.getFullYear();
    const month = State.calDate.getMonth();
    const today = new Date();

    document.getElementById('calMonthLabel').textContent =
      State.calDate.toLocaleDateString('en-US', { month:'long', year:'numeric' });

    const grid = document.getElementById('calGrid');
    grid.innerHTML = '';

    ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(d => {
      const cell = document.createElement('div');
      cell.className = 'cal-cell day-header';
      cell.textContent = d;
      grid.appendChild(cell);
    });

    const firstDay    = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevDays    = new Date(year, month, 0).getDate();

    for (let i = firstDay - 1; i >= 0; i--) {
      const c = document.createElement('div');
      c.className = 'cal-cell other-month';
      c.textContent = prevDays - i;
      grid.appendChild(c);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const thisD      = new Date(year, month, d);
      const isToday    = thisD.toDateString() === today.toDateString();
      const isSelected = State.calSelected?.toDateString() === thisD.toDateString();
      const dayTasks   = State.tasks.filter(t => t.deadline && new Date(t.deadline).toDateString() === thisD.toDateString());

      const cell = document.createElement('div');
      cell.className = 'cal-cell' + (isToday ? ' today' : '') + (isSelected ? ' selected' : '');

      cell.innerHTML = `<span>${d}</span>`;

      if (dayTasks.length) {
        const badge = document.createElement('span');
        badge.className = 'cal-task-count';
        badge.textContent = dayTasks.length;
        cell.appendChild(badge);

        const dots = document.createElement('div');
        dots.className = 'cal-dots';
        dayTasks.slice(0, 3).forEach(t => {
          const dot = document.createElement('span');
          dot.className = 'cal-dot';
          dot.style.background = Utils.tagColor(t.color || t.priority);
          dots.appendChild(dot);
        });
        cell.appendChild(dots);
      }

      cell.addEventListener('click', () => {
        State.calSelected = thisD;
        this.calendar();
        this._calDay(thisD);
      });
      grid.appendChild(cell);
    }

    const remaining = 42 - (firstDay + daysInMonth);
    for (let i = 1; i <= remaining; i++) {
      const c = document.createElement('div');
      c.className = 'cal-cell other-month';
      c.textContent = i;
      grid.appendChild(c);
    }

    if (State.calSelected) this._calDay(State.calSelected);
  },

  _calDay(date) {
    document.getElementById('calDayLabel').innerHTML =
      `<i class="fa-solid fa-calendar-check"></i> ${date.toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric' })}`;
    const tasks = State.tasks.filter(t => t.deadline && new Date(t.deadline).toDateString() === date.toDateString());
    this.miniList('calDayList', tasks);
  },

  weeklyPlanner() {
    const today     = new Date();
    const weekStart = new Date(today);
    const day       = weekStart.getDay();
    weekStart.setDate(weekStart.getDate() + (day === 0 ? -6 : 1 - day) + State.weekOffset * 7);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);

    document.getElementById('weekLabel').textContent =
      weekStart.toLocaleDateString('en-US', { month:'short', day:'numeric' }) + ' – ' +
      weekEnd.toLocaleDateString('en-US',   { month:'short', day:'numeric', year:'numeric' });

    const grid     = document.getElementById('weekGrid');
    const dayNames = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    grid.innerHTML = '';

    for (let i = 0; i < 7; i++) {
      const date    = new Date(weekStart);
      date.setDate(date.getDate() + i);
      const isToday  = date.toDateString() === today.toDateString();
      const dayTasks = State.tasks.filter(t => t.deadline && new Date(t.deadline).toDateString() === date.toDateString());

      const col = document.createElement('div');
      col.className = 'week-col' + (isToday ? ' today-col' : '');
      col.innerHTML = `
        <div class="week-col-header">
          <div class="week-day-name">${dayNames[i]}</div>
          <div class="week-day-num">${date.getDate()}</div>
          ${dayTasks.length ? `<div class="week-col-task-count">${dayTasks.length} task${dayTasks.length > 1 ? 's' : ''}</div>` : ''}
        </div>
      `;

      if (!dayTasks.length) {
        const empty = document.createElement('div');
        empty.style.cssText = 'color:var(--text-faint);font-size:.72rem;text-align:center;padding:.75rem 0;';
        empty.textContent = '— free —';
        col.appendChild(empty);
      }

      dayTasks.forEach(t => {
        const item = document.createElement('div');
        item.className = 'week-task-item';
        item.dataset.prio = t.priority;
        item.style.borderLeftColor = Utils.tagColor(t.color || t.priority);
        item.innerHTML = `
          <div style="font-weight:700;font-size:.68rem;color:var(--text-muted);margin-bottom:2px;text-transform:uppercase;letter-spacing:.05em">${t.subject}</div>
          <div style="font-size:.8rem;line-height:1.3">${t.topic}</div>
        `;
        item.title = t.notes || t.topic;
        item.addEventListener('click', () => Modal.open('edit', t.id));
        col.appendChild(item);
      });

      grid.appendChild(col);
    }
  },

  refreshPomodoroSelect() {
    const sel = document.getElementById('pomoTask');
    if (!sel) return;
    const val = sel.value;
    sel.innerHTML = '<option value="">— select a task —</option>';
    State.tasks.filter(t => !t.completed).forEach(t => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = `[${t.subject}] ${t.topic}`;
      sel.appendChild(opt);
    });
    sel.value = val;
  },
};

/* ═══════════════════════════════════════════════════════════════════
   MODULE: Pomodoro
   ═══════════════════════════════════════════════════════════════════ */
const Pomodoro = {
  get focusMin() { return parseInt(document.getElementById('pomoFocusMin').value) || 25; },
  get breakMin() { return parseInt(document.getElementById('pomoBreakMin').value) || 5; },

  updateDisplay() {
    const p   = State.pomo;
    const min = Math.floor(p.remaining / 60);
    const sec = p.remaining % 60;
    document.getElementById('pomoDisplay').textContent = `${Utils.padZero(min)}:${Utils.padZero(sec)}`;
    document.getElementById('pomoMode').textContent    = p.mode === 'focus' ? 'FOCUS' : 'BREAK';
    document.getElementById('pomoSession').textContent = `Session ${p.session}`;
    document.title = p.running ? `${Utils.padZero(min)}:${Utils.padZero(sec)} — StudyOS` : 'StudyOS — Study Planner';

    const circ   = 2 * Math.PI * 95;
    const offset = circ * (1 - p.remaining / Math.max(p.total, 1));
    const ring   = document.getElementById('pomoProgress');
    if (ring) {
      ring.setAttribute('stroke-dasharray', circ.toFixed(1));
      ring.setAttribute('stroke-dashoffset', offset.toFixed(1));
      ring.style.stroke = p.mode === 'focus' ? 'url(#pomoGrad)' : 'var(--violet)';
    }

    const startBtn = document.getElementById('pomoStart');
    if (startBtn) startBtn.innerHTML = p.running
      ? '<i class="fa-solid fa-pause"></i>'
      : '<i class="fa-solid fa-play"></i>';
  },

  tick() {
    const p = State.pomo;
    if (p.remaining > 0) { p.remaining--; this.updateDisplay(); return; }

    clearInterval(p.timer);
    if (p.mode === 'focus') {
      p.mode = 'break'; p.remaining = p.total = this.breakMin * 60;
      UI.toast('🎉 Focus session done! Take a break.', 'success', 5000);
      sendNotification('StudyOS', 'Focus session complete. Enjoy your break!');
    } else {
      p.mode = 'focus'; p.session++;
      p.remaining = p.total = this.focusMin * 60;
      UI.toast('⚡ Break over — back to work!', 'info', 4000);
      sendNotification('StudyOS', 'Break over. Time to focus!');
    }
    p.running = true;
    p.timer   = setInterval(() => this.tick(), 1000);
    this.updateDisplay();
  },

  startPause() {
    const p = State.pomo;
    if (p.running) { clearInterval(p.timer); p.running = false; }
    else {
      if (p.remaining === p.total || p.total === 0) {
        p.total = this.focusMin * 60; p.remaining = p.total; p.mode = 'focus';
      }
      p.running = true;
      p.timer   = setInterval(() => this.tick(), 1000);
    }
    this.updateDisplay();
  },

  reset() {
    clearInterval(State.pomo.timer);
    State.pomo = { running:false, mode:'focus', session:1,
      remaining: this.focusMin * 60, total: this.focusMin * 60, timer:null };
    this.updateDisplay();
    document.title = 'StudyOS — Study Planner';
  },

  skip() {
    clearInterval(State.pomo.timer);
    State.pomo.remaining = 0;
    const wasRunning = State.pomo.running;
    State.pomo.running = true; // force tick to restart
    this.tick();
    if (!wasRunning) { clearInterval(State.pomo.timer); State.pomo.running = false; this.updateDisplay(); }
  },

  injectGradient() {
    const svg = document.querySelector('.pomo-svg');
    if (!svg) return;
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = `<linearGradient id="pomoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:var(--cyan);stop-opacity:1"/>
      <stop offset="100%" style="stop-color:var(--violet);stop-opacity:1"/>
    </linearGradient>`;
    svg.prepend(defs);
  },

  initListeners() {
    document.getElementById('pomoStart').addEventListener('click', () => this.startPause());
    document.getElementById('pomoReset').addEventListener('click', () => this.reset());
    document.getElementById('pomoSkip').addEventListener('click',  () => this.skip());
    ['pomoFocusMin','pomoBreakMin'].forEach(id => {
      document.getElementById(id).addEventListener('change', () => {
        if (!State.pomo.running) this.reset();
      });
    });
  },
};

/* ═══════════════════════════════════════════════════════════════════
   NOTIFICATIONS
   ═══════════════════════════════════════════════════════════════════ */
function sendNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}

function scheduleReminder(task) {
  if (!task.deadline) return;
  const delay = new Date(task.deadline).getTime() - Date.now() - 30 * 60_000;
  if (delay > 0 && delay < 86_400_000) {
    setTimeout(() => {
      const t = State.tasks.find(x => x.id === task.id);
      if (t && !t.completed) {
        UI.toast(`⏰ "${t.topic}" due in 30 minutes!`, 'info', 6000);
        sendNotification('StudyOS Reminder', `"${t.topic}" is due in 30 minutes.`);
      }
    }, delay);
  }
}

/* ═══════════════════════════════════════════════════════════════════
   NAVIGATION + ROUTING
   ═══════════════════════════════════════════════════════════════════ */
function renderCurrentView() {
  switch (State.currentView) {
    case 'dashboard': Renderer.dashboard(); break;
    case 'tasks':     Renderer.taskList(); break;
    case 'calendar':  Renderer.calendar(); break;
    case 'planner':   Renderer.weeklyPlanner(); break;
    case 'pomodoro':
      Renderer.refreshPomodoroSelect();
      Pomodoro.updateDisplay();
      break;
  }
}

function switchView(viewId) {
  State.currentView = viewId;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(`view-${viewId}`)?.classList.add('active');
  document.querySelector(`.nav-item[data-view="${viewId}"]`)?.classList.add('active');
  renderCurrentView();
}

/* ═══════════════════════════════════════════════════════════════════
   SEED DATA
   ═══════════════════════════════════════════════════════════════════ */
function seedSampleTasks() {
  const d = (days, hr = 14) => { const dd = new Date(); dd.setDate(dd.getDate() + days); dd.setHours(hr,0,0,0); return dd.toISOString(); };
  const now = new Date().toISOString();
  return [
    { id:Utils.genId(), subject:'Mathematics', topic:'Integration by Parts',           deadline:d(1),  priority:'high',   color:'red',    completed:false, notes:'Focus on LIATE rule. Solve 5 textbook problems.', estTime:90,  createdAt:now, updatedAt:now },
    { id:Utils.genId(), subject:'Physics',     topic:'Quantum Mechanics — Wave Fn.',   deadline:d(3),  priority:'medium', color:'violet', completed:false, notes:'Read Griffiths Ch. 1–2.',                          estTime:120, createdAt:now, updatedAt:now },
    { id:Utils.genId(), subject:'CS',          topic:'Dynamic Programming Patterns',   deadline:d(2),  priority:'high',   color:'cyan',   completed:false, notes:'LeetCode: Coin Change, LCS, Knapsack.',             estTime:60,  createdAt:now, updatedAt:now },
    { id:Utils.genId(), subject:'Chemistry',   topic:'Organic Reaction Mechanisms',    deadline:d(5),  priority:'low',    color:'green',  completed:true,  notes:'SN1 vs SN2 reactions comparison chart.',           estTime:45,  createdAt:now, updatedAt:now },
    { id:Utils.genId(), subject:'History',     topic:'Cold War Timeline 1947–1991',    deadline:d(7),  priority:'medium', color:'amber',  completed:false, notes:'Create a visual timeline with key events.',         estTime:75,  createdAt:now, updatedAt:now },
    { id:Utils.genId(), subject:'Biology',     topic:'Cell Division: Mitosis & Meiosis',deadline:d(4), priority:'medium', color:'green',  completed:false, notes:'Draw diagrams for each phase of division.',         estTime:50,  createdAt:now, updatedAt:now },
  ];
}

/* ═══════════════════════════════════════════════════════════════════
   INIT
   ═══════════════════════════════════════════════════════════════════ */
function init() {
  if (State.tasks.length === 0) { State.tasks = seedSampleTasks(); State.save(); }

  UI.initTheme();
  UI.initSidebar();
  Modal.initListeners();
  Pomodoro.initListeners();
  Pomodoro.injectGradient();

  // Navigation
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', e => {
      e.preventDefault();
      switchView(item.dataset.view);
      document.getElementById('sidebar').classList.remove('mobile-open');
    });
  });

  // Calendar nav
  document.getElementById('calPrev').addEventListener('click', () => {
    State.calDate = new Date(State.calDate.getFullYear(), State.calDate.getMonth() - 1, 1);
    Renderer.calendar();
  });
  document.getElementById('calNext').addEventListener('click', () => {
    State.calDate = new Date(State.calDate.getFullYear(), State.calDate.getMonth() + 1, 1);
    Renderer.calendar();
  });

  // Week nav
  document.getElementById('weekPrev').addEventListener('click', () => { State.weekOffset--; Renderer.weeklyPlanner(); });
  document.getElementById('weekNext').addEventListener('click', () => { State.weekOffset++; Renderer.weeklyPlanner(); });

  // Search (debounced — improves perf on fast typists)
  const debouncedSearch = Utils.debounce(q => {
    State.searchQuery = q.toLowerCase();
    if (['tasks','dashboard'].includes(State.currentView)) renderCurrentView();
  }, 200);
  document.getElementById('globalSearch').addEventListener('input', e => debouncedSearch(e.target.value));

  // Filter pills
  document.querySelectorAll('.pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      State.filter = pill.dataset.filter;
      renderCurrentView();
    });
  });

  // Sort pills
  document.querySelectorAll('.sort-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.sort-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      State.sort = pill.dataset.sort;
      if (State.currentView === 'tasks') Renderer.taskList();
    });
  });

  // Quote
  document.getElementById('newQuoteBtn').addEventListener('click', () => {
    const q = Quotes.next();
    document.getElementById('quoteText').textContent   = `"${q.text}"`;
    document.getElementById('quoteAuthor').textContent = `— ${q.author}`;
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    const tag = document.activeElement.tagName;
    if (e.key === 'Escape') Modal.close();
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') { e.preventDefault(); Modal.open('add'); }
    if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      document.getElementById('globalSearch').focus(); e.preventDefault();
    }
    // Number keys 1–5 to switch views (only when not typing)
    if (!e.ctrlKey && !e.metaKey && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
      const views = ['dashboard','tasks','calendar','planner','pomodoro'];
      const idx   = parseInt(e.key) - 1;
      if (idx >= 0 && idx < views.length) switchView(views[idx]);
    }
  });

  // Schedule notifications
  State.tasks.forEach(scheduleReminder);
  setTimeout(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, 3000);

  // Initial render
  switchView('dashboard');
  UI.updateNavBadges();

  // Overdue check
  const overdueCount = State.tasks.filter(t => Utils.isOverdue(t)).length;
  if (overdueCount > 0) {
    setTimeout(() => UI.toast(`⚠️ ${overdueCount} overdue task${overdueCount > 1 ? 's' : ''}!`, 'error', 5000), 1500);
  }

  // First-visit tip
  if (!State.settings.hintShown) {
    setTimeout(() => {
      UI.toast('💡 Press / to search · Ctrl+N to add · 1-5 to switch views', 'info', 5000);
      State.settings.hintShown = true;
      State.save();
    }, 2500);
  }
}

init();
