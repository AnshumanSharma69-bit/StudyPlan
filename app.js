/* ═══════════════════════════════════════════════════════════════════
   StudyOS — app.js
   Full application logic: tasks, calendar, weekly planner, pomodoro,
   drag-and-drop, localStorage, search/filter, notifications, quotes.
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// DATA LAYER
// ─────────────────────────────────────────────────────────────────────────────

/** Load tasks from localStorage */
function loadTasks() {
  try { return JSON.parse(localStorage.getItem('studyos_tasks') || '[]'); }
  catch { return []; }
}

/** Save tasks to localStorage */
function saveTasks() {
  localStorage.setItem('studyos_tasks', JSON.stringify(state.tasks));
}

/** Load settings */
function loadSettings() {
  try { return JSON.parse(localStorage.getItem('studyos_settings') || '{}'); }
  catch { return {}; }
}

/** Save settings */
function saveSettings() {
  localStorage.setItem('studyos_settings', JSON.stringify(state.settings));
}

// ─────────────────────────────────────────────────────────────────────────────
// STATE
// ─────────────────────────────────────────────────────────────────────────────

const state = {
  tasks:       loadTasks(),
  settings:    loadSettings(),
  currentView: 'dashboard',
  filter:      'all',
  searchQuery: '',
  editingId:   null,
  selectedPriority: 'medium',

  // Calendar state
  calDate: new Date(),
  calSelected: null,

  // Weekly planner state
  weekOffset: 0,

  // Pomodoro state
  pomo: {
    running:   false,
    mode:      'focus',   // 'focus' | 'break'
    session:   1,
    remaining: 25 * 60,
    total:     25 * 60,
    timer:     null,
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// MOTIVATIONAL QUOTES
// ─────────────────────────────────────────────────────────────────────────────

const QUOTES = [
  { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
  { text: "It always seems impossible until it's done.", author: "Nelson Mandela" },
  { text: "Don't watch the clock; do what it does — keep going.", author: "Sam Levenson" },
  { text: "Success is the sum of small efforts, repeated day in and day out.", author: "Robert Collier" },
  { text: "The expert in anything was once a beginner.", author: "Helen Hayes" },
  { text: "Study hard what interests you the most in the most undisciplined, irreverent way possible.", author: "Richard Feynman" },
  { text: "An investment in knowledge pays the best interest.", author: "Benjamin Franklin" },
  { text: "Education is not the filling of a pail, but the lighting of a fire.", author: "W.B. Yeats" },
  { text: "Learning never exhausts the mind.", author: "Leonardo da Vinci" },
  { text: "Push yourself, because no one else is going to do it for you.", author: "Unknown" },
  { text: "Great things never came from comfort zones.", author: "Unknown" },
  { text: "Dream it. Believe it. Build it.", author: "Unknown" },
  { text: "It does not matter how slowly you go, as long as you do not stop.", author: "Confucius" },
  { text: "You are braver than you believe, stronger than you seem, and smarter than you think.", author: "A.A. Milne" },
  { text: "Hard work beats talent when talent doesn't work hard.", author: "Tim Notke" },
];

let quoteIndex = Math.floor(Math.random() * QUOTES.length);

function getNextQuote() {
  quoteIndex = (quoteIndex + 1) % QUOTES.length;
  return QUOTES[quoteIndex];
}

// ─────────────────────────────────────────────────────────────────────────────
// UTILS
// ─────────────────────────────────────────────────────────────────────────────

function genId() {
  return '_' + Math.random().toString(36).slice(2, 11) + Date.now().toString(36);
}

function formatDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const taskDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (taskDay - today) / (1000 * 60 * 60 * 24);
  if (diff === 0) return 'Today ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < 0) return `${Math.abs(Math.floor(diff))}d overdue`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function isOverdue(task) {
  if (!task.deadline || task.completed) return false;
  return new Date(task.deadline) < new Date();
}

function prioColor(prio) {
  return { high: 'var(--red)', medium: 'var(--amber)', low: 'var(--green)' }[prio] || 'var(--cyan)';
}

function padZero(n) { return String(n).padStart(2, '0'); }

// ─────────────────────────────────────────────────────────────────────────────
// TOAST NOTIFICATIONS
// ─────────────────────────────────────────────────────────────────────────────

function showToast(message, type = 'info', duration = 3000) {
  const container = document.getElementById('toastContainer');
  const icons = { success: 'fa-circle-check', error: 'fa-circle-xmark', info: 'fa-circle-info' };
  const colors = { success: 'var(--green)', error: 'var(--red)', info: 'var(--cyan)' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${icons[type]}" style="color:${colors[type]}"></i> ${message}`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('out');
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ─────────────────────────────────────────────────────────────────────────────
// THEME
// ─────────────────────────────────────────────────────────────────────────────

const themeToggle = document.getElementById('themeToggle');

function applyTheme() {
  const isLight = state.settings.theme === 'light';
  document.documentElement.setAttribute('data-theme', isLight ? 'light' : 'dark');
  themeToggle.checked = isLight;
}

themeToggle.addEventListener('change', () => {
  state.settings.theme = themeToggle.checked ? 'light' : 'dark';
  saveSettings();
  applyTheme();
});

// ─────────────────────────────────────────────────────────────────────────────
// NAVIGATION
// ─────────────────────────────────────────────────────────────────────────────

function switchView(viewId) {
  state.currentView = viewId;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(`view-${viewId}`)?.classList.add('active');
  document.querySelector(`.nav-item[data-view="${viewId}"]`)?.classList.add('active');
  renderCurrentView();
}

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', e => {
    e.preventDefault();
    const view = item.dataset.view;
    switchView(view);
    // close mobile sidebar
    sidebar.classList.remove('mobile-open');
  });
});

function renderCurrentView() {
  switch (state.currentView) {
    case 'dashboard': renderDashboard(); break;
    case 'tasks':     renderTaskList(); break;
    case 'calendar':  renderCalendar(); break;
    case 'planner':   renderWeeklyPlanner(); break;
    case 'pomodoro':  renderPomodoro(); break;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SIDEBAR TOGGLE
// ─────────────────────────────────────────────────────────────────────────────

const sidebar  = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebarToggle');
const mobileMenuBtn = document.getElementById('mobileMenuBtn');

sidebarToggle.addEventListener('click', () => {
  sidebar.classList.toggle('collapsed');
  state.settings.sidebarCollapsed = sidebar.classList.contains('collapsed');
  saveSettings();
});

mobileMenuBtn.addEventListener('click', () => {
  sidebar.classList.toggle('mobile-open');
});

// Apply saved sidebar state
if (state.settings.sidebarCollapsed) sidebar.classList.add('collapsed');

// ─────────────────────────────────────────────────────────────────────────────
// TASK CRUD
// ─────────────────────────────────────────────────────────────────────────────

/** Open modal for new task */
document.getElementById('openAddModal').addEventListener('click', openAddModal);

function openAddModal() {
  state.editingId = null;
  document.getElementById('modalTitle').textContent = 'New Task';
  clearModalForm();
  openModal();
}

/** Open modal for editing an existing task */
function openEditModal(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  state.editingId = id;
  document.getElementById('modalTitle').textContent = 'Edit Task';

  document.getElementById('taskSubject').value  = task.subject  || '';
  document.getElementById('taskTopic').value    = task.topic    || '';
  document.getElementById('taskDeadline').value = task.deadline || '';
  document.getElementById('taskNotes').value    = task.notes    || '';
  document.getElementById('taskEstTime').value  = task.estTime  || '';

  // Set priority
  state.selectedPriority = task.priority || 'medium';
  document.querySelectorAll('.prio-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.prio === state.selectedPriority);
  });

  openModal();
}

function clearModalForm() {
  ['taskSubject', 'taskTopic', 'taskNotes', 'taskEstTime'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('taskDeadline').value = '';
  state.selectedPriority = 'medium';
  document.querySelectorAll('.prio-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.prio === 'medium');
  });
}

function openModal() {
  document.getElementById('taskModal').classList.add('open');
  document.getElementById('taskSubject').focus();
}

function closeModal() {
  document.getElementById('taskModal').classList.remove('open');
}

document.getElementById('closeModal').addEventListener('click', closeModal);
document.getElementById('cancelModal').addEventListener('click', closeModal);
document.getElementById('taskModal').addEventListener('click', e => {
  if (e.target === e.currentTarget) closeModal();
});

// Priority button selection
document.querySelectorAll('.prio-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    state.selectedPriority = btn.dataset.prio;
    document.querySelectorAll('.prio-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

/** Save task (add or update) */
document.getElementById('saveTask').addEventListener('click', () => {
  const subject  = document.getElementById('taskSubject').value.trim();
  const topic    = document.getElementById('taskTopic').value.trim();
  const deadline = document.getElementById('taskDeadline').value;
  const notes    = document.getElementById('taskNotes').value.trim();
  const estTime  = parseInt(document.getElementById('taskEstTime').value) || null;

  if (!subject || !topic) {
    showToast('Subject and Topic are required!', 'error');
    return;
  }

  if (state.editingId) {
    // Edit existing
    const idx = state.tasks.findIndex(t => t.id === state.editingId);
    if (idx !== -1) {
      state.tasks[idx] = {
        ...state.tasks[idx],
        subject, topic, deadline, notes, estTime,
        priority: state.selectedPriority,
        updatedAt: new Date().toISOString(),
      };
      showToast('Task updated!', 'success');
    }
  } else {
    // New task
    const task = {
      id:        genId(),
      subject, topic, deadline, notes, estTime,
      priority:  state.selectedPriority,
      completed: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      order:     state.tasks.length,
    };
    state.tasks.push(task);
    showToast('Task added!', 'success');
    scheduleReminder(task);
  }

  saveTasks();
  closeModal();
  renderCurrentView();
  refreshPomodoroSelect();
});

/** Toggle task completion */
function toggleComplete(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  task.completed = !task.completed;
  task.updatedAt = new Date().toISOString();
  if (task.completed) showToast(`"${task.topic}" completed! 🎉`, 'success');
  saveTasks();
  renderCurrentView();
}

/** Delete task */
function deleteTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  state.tasks = state.tasks.filter(t => t.id !== id);
  saveTasks();
  showToast(`Task deleted`, 'info');
  renderCurrentView();
  refreshPomodoroSelect();
}

// ─────────────────────────────────────────────────────────────────────────────
// SEARCH & FILTER
// ─────────────────────────────────────────────────────────────────────────────

document.getElementById('globalSearch').addEventListener('input', e => {
  state.searchQuery = e.target.value.toLowerCase();
  if (state.currentView === 'tasks') renderTaskList();
  else if (state.currentView === 'dashboard') renderDashboard();
});

document.querySelectorAll('.pill').forEach(pill => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
    pill.classList.add('active');
    state.filter = pill.dataset.filter;
    renderCurrentView();
  });
});

function getFilteredTasks() {
  let tasks = [...state.tasks];
  if (state.searchQuery) {
    tasks = tasks.filter(t =>
      t.subject.toLowerCase().includes(state.searchQuery) ||
      t.topic.toLowerCase().includes(state.searchQuery) ||
      (t.notes || '').toLowerCase().includes(state.searchQuery)
    );
  }
  switch (state.filter) {
    case 'high':      return tasks.filter(t => t.priority === 'high' && !t.completed);
    case 'medium':    return tasks.filter(t => t.priority === 'medium' && !t.completed);
    case 'low':       return tasks.filter(t => t.priority === 'low' && !t.completed);
    case 'completed': return tasks.filter(t => t.completed);
    default:          return tasks;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// RENDER: DASHBOARD
// ─────────────────────────────────────────────────────────────────────────────

function renderDashboard() {
  // Date
  document.getElementById('dashDate').textContent =
    new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const all       = state.tasks;
  const completed = all.filter(t => t.completed);
  const overdue   = all.filter(t => isOverdue(t));
  const pct       = all.length ? Math.round((completed.length / all.length) * 100) : 0;

  document.getElementById('statTotal').textContent   = all.length;
  document.getElementById('statDone').textContent    = completed.length;
  document.getElementById('statOverdue').textContent = overdue.length;
  document.getElementById('statPct').textContent     = pct + '%';
  document.getElementById('progressLabel').textContent = `${completed.length} / ${all.length} tasks`;
  document.getElementById('progressFill').style.width = pct + '%';

  // Today's tasks
  const today = new Date();
  const todayStr = today.toDateString();
  const todayTasks = all.filter(t => {
    if (!t.deadline) return false;
    return new Date(t.deadline).toDateString() === todayStr;
  });
  renderMiniList('todayTasksList', todayTasks);

  // High priority
  const highTasks = getFilteredTasks().filter(t => t.priority === 'high' && !t.completed).slice(0, 6);
  const hpEl = document.getElementById('highPriorityList');
  hpEl.innerHTML = '';
  if (highTasks.length === 0) {
    hpEl.innerHTML = '<p style="color:var(--text-muted);font-size:.88rem">No high priority tasks. 🎉</p>';
  } else {
    highTasks.forEach(t => hpEl.appendChild(createTaskCard(t)));
  }

  // Quote
  const q = QUOTES[quoteIndex];
  document.getElementById('quoteText').textContent   = `"${q.text}"`;
  document.getElementById('quoteAuthor').textContent = `— ${q.author}`;
}

document.getElementById('newQuoteBtn').addEventListener('click', () => {
  const q = getNextQuote();
  document.getElementById('quoteText').textContent   = `"${q.text}"`;
  document.getElementById('quoteAuthor').textContent = `— ${q.author}`;
});

function renderMiniList(containerId, tasks) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  if (!tasks.length) {
    el.innerHTML = '<div class="mini-task-empty">No tasks here!</div>';
    return;
  }
  tasks.forEach(t => {
    const item = document.createElement('div');
    item.className = 'mini-task' + (t.completed ? ' completed' : '');
    item.innerHTML = `
      <span class="mini-task-dot" style="background:${prioColor(t.priority)}"></span>
      <div class="mini-task-body">
        <div class="mini-task-subject">${t.subject}</div>
        <div class="mini-task-topic">${t.topic}</div>
      </div>
      ${t.deadline ? `<span style="font-size:.72rem;color:var(--text-muted)">${formatDate(t.deadline)}</span>` : ''}
    `;
    item.addEventListener('click', () => openEditModal(t.id));
    el.appendChild(item);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// RENDER: TASK CARDS
// ─────────────────────────────────────────────────────────────────────────────

function createTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'task-card' + (task.completed ? ' completed' : '');
  card.dataset.id   = task.id;
  card.dataset.prio = task.priority;
  card.draggable    = true;

  const overdue   = isOverdue(task);
  const deadlineHtml = task.deadline
    ? `<span class="tag ${overdue ? 'tag-overdue' : 'tag-deadline'}">
        <i class="fa-solid fa-clock"></i> ${formatDate(task.deadline)}
       </span>`
    : '';

  const estHtml = task.estTime
    ? `<span class="tag" style="background:var(--cyan-dim);color:var(--cyan)">
        <i class="fa-solid fa-stopwatch"></i> ${task.estTime}m
       </span>`
    : '';

  card.innerHTML = `
    <div class="task-card-top">
      <span class="task-subject">${task.subject}</span>
    </div>
    <div class="task-topic">${task.topic}</div>
    <div class="task-meta">
      <span class="tag tag-${task.priority}">${{ high: '🔥', medium: '⚡', low: '💧' }[task.priority]} ${task.priority}</span>
      ${deadlineHtml}
      ${estHtml}
    </div>
    ${task.notes ? `<div class="task-notes">${task.notes}</div>` : ''}
    <div class="task-card-actions">
      <button class="task-action-btn btn-complete" title="${task.completed ? 'Undo' : 'Complete'}">
        <i class="fa-solid ${task.completed ? 'fa-rotate-left' : 'fa-check'}"></i>
        ${task.completed ? 'Undo' : 'Done'}
      </button>
      <button class="task-action-btn btn-edit" title="Edit"><i class="fa-solid fa-pen"></i></button>
      <button class="task-action-btn btn-delete" title="Delete"><i class="fa-solid fa-trash"></i></button>
    </div>
  `;

  card.querySelector('.btn-complete').addEventListener('click', () => toggleComplete(task.id));
  card.querySelector('.btn-edit').addEventListener('click', () => openEditModal(task.id));
  card.querySelector('.btn-delete').addEventListener('click', () => deleteTask(task.id));

  // Drag events
  card.addEventListener('dragstart', onDragStart);
  card.addEventListener('dragend',   onDragEnd);
  card.addEventListener('dragover',  onDragOver);
  card.addEventListener('drop',      onDrop);

  return card;
}

function renderTaskList() {
  const tasks = getFilteredTasks();
  const container = document.getElementById('taskListContainer');
  const empty     = document.getElementById('emptyState');

  container.innerHTML = '';
  if (tasks.length === 0) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  tasks.forEach(t => container.appendChild(createTaskCard(t)));
}

// ─────────────────────────────────────────────────────────────────────────────
// DRAG AND DROP
// ─────────────────────────────────────────────────────────────────────────────

let dragSrcId = null;

function onDragStart(e) {
  dragSrcId = e.currentTarget.dataset.id;
  e.currentTarget.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
}

function onDragEnd(e) {
  e.currentTarget.classList.remove('dragging');
}

function onDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}

function onDrop(e) {
  e.preventDefault();
  const targetId = e.currentTarget.dataset.id;
  if (!dragSrcId || dragSrcId === targetId) return;

  const srcIdx    = state.tasks.findIndex(t => t.id === dragSrcId);
  const targetIdx = state.tasks.findIndex(t => t.id === targetId);
  if (srcIdx === -1 || targetIdx === -1) return;

  // Swap
  const [removed] = state.tasks.splice(srcIdx, 1);
  state.tasks.splice(targetIdx, 0, removed);
  saveTasks();
  renderCurrentView();
}

// ─────────────────────────────────────────────────────────────────────────────
// RENDER: CALENDAR
// ─────────────────────────────────────────────────────────────────────────────

function renderCalendar() {
  const date    = state.calDate;
  const year    = date.getFullYear();
  const month   = date.getMonth();
  const today   = new Date();

  document.getElementById('calMonthLabel').textContent =
    date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const grid = document.getElementById('calGrid');
  grid.innerHTML = '';

  // Day headers
  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach(d => {
    const cell = document.createElement('div');
    cell.className = 'cal-cell day-header';
    cell.textContent = d;
    grid.appendChild(cell);
  });

  const firstDay  = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevDays  = new Date(year, month, 0).getDate();

  // Prev month padding
  for (let i = firstDay - 1; i >= 0; i--) {
    const cell = document.createElement('div');
    cell.className = 'cal-cell other-month';
    cell.textContent = prevDays - i;
    grid.appendChild(cell);
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const cell  = document.createElement('div');
    const thisD = new Date(year, month, d);
    const isToday   = thisD.toDateString() === today.toDateString();
    const isSelected = state.calSelected && thisD.toDateString() === state.calSelected.toDateString();

    cell.className = 'cal-cell' +
      (isToday ? ' today' : '') +
      (isSelected ? ' selected' : '');
    cell.textContent = d;

    // Dots for tasks on this day
    const dayTasks = state.tasks.filter(t => {
      if (!t.deadline) return false;
      return new Date(t.deadline).toDateString() === thisD.toDateString();
    });

    if (dayTasks.length) {
      const dots = document.createElement('div');
      dots.className = 'cal-dots';
      dayTasks.slice(0, 3).forEach(t => {
        const dot = document.createElement('span');
        dot.className = 'cal-dot';
        dot.style.background = prioColor(t.priority);
        dots.appendChild(dot);
      });
      cell.appendChild(dots);
    }

    cell.addEventListener('click', () => {
      state.calSelected = thisD;
      renderCalendar();
      renderCalDayTasks(thisD);
    });

    grid.appendChild(cell);
  }

  // Next month padding
  const remaining = 42 - (firstDay + daysInMonth);
  for (let i = 1; i <= remaining; i++) {
    const cell = document.createElement('div');
    cell.className = 'cal-cell other-month';
    cell.textContent = i;
    grid.appendChild(cell);
  }

  // Render selected day tasks
  if (state.calSelected) renderCalDayTasks(state.calSelected);
}

function renderCalDayTasks(date) {
  const label = document.getElementById('calDayLabel');
  const list  = document.getElementById('calDayList');
  label.innerHTML = `<i class="fa-solid fa-calendar-check"></i> ${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`;
  const tasks = state.tasks.filter(t => {
    if (!t.deadline) return false;
    return new Date(t.deadline).toDateString() === date.toDateString();
  });
  renderMiniList('calDayList', tasks);
}

document.getElementById('calPrev').addEventListener('click', () => {
  state.calDate = new Date(state.calDate.getFullYear(), state.calDate.getMonth() - 1, 1);
  renderCalendar();
});
document.getElementById('calNext').addEventListener('click', () => {
  state.calDate = new Date(state.calDate.getFullYear(), state.calDate.getMonth() + 1, 1);
  renderCalendar();
});

// ─────────────────────────────────────────────────────────────────────────────
// RENDER: WEEKLY PLANNER
// ─────────────────────────────────────────────────────────────────────────────

function renderWeeklyPlanner() {
  const today   = new Date();
  const weekStart = new Date(today);
  // Go to Monday of current week, then add offset
  const day = weekStart.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  weekStart.setDate(weekStart.getDate() + diff + state.weekOffset * 7);

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  document.getElementById('weekLabel').textContent =
    weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' – ' +
    weekEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  const grid = document.getElementById('weekGrid');
  grid.innerHTML = '';
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  for (let i = 0; i < 7; i++) {
    const date = new Date(weekStart);
    date.setDate(date.getDate() + i);
    const isToday = date.toDateString() === today.toDateString();

    const col = document.createElement('div');
    col.className = 'week-col' + (isToday ? ' today-col' : '');

    const dayTasks = state.tasks.filter(t => {
      if (!t.deadline) return false;
      return new Date(t.deadline).toDateString() === date.toDateString();
    });

    col.innerHTML = `
      <div class="week-col-header">
        <div class="week-day-name">${days[i]}</div>
        <div class="week-day-num">${date.getDate()}</div>
      </div>
    `;

    dayTasks.forEach(t => {
      const item = document.createElement('div');
      item.className = 'week-task-item';
      item.dataset.prio = t.priority;
      item.textContent = t.topic;
      item.title = `${t.subject} — ${t.topic}`;
      item.addEventListener('click', () => openEditModal(t.id));
      col.appendChild(item);
    });

    if (!dayTasks.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:var(--text-faint);font-size:.75rem;text-align:center;padding:.5rem';
      empty.textContent = 'Clear';
      col.appendChild(empty);
    }

    grid.appendChild(col);
  }
}

document.getElementById('weekPrev').addEventListener('click', () => { state.weekOffset--; renderWeeklyPlanner(); });
document.getElementById('weekNext').addEventListener('click', () => { state.weekOffset++; renderWeeklyPlanner(); });

// ─────────────────────────────────────────────────────────────────────────────
// POMODORO TIMER
// ─────────────────────────────────────────────────────────────────────────────

function renderPomodoro() {
  refreshPomodoroSelect();
  updatePomodoroDisplay();
}

function getFocusMinutes() {
  return parseInt(document.getElementById('pomoFocusMin').value) || 25;
}
function getBreakMinutes() {
  return parseInt(document.getElementById('pomoBreakMin').value) || 5;
}

function updatePomodoroDisplay() {
  const p = state.pomo;
  const min = Math.floor(p.remaining / 60);
  const sec = p.remaining % 60;
  document.getElementById('pomoDisplay').textContent = `${padZero(min)}:${padZero(sec)}`;
  document.getElementById('pomoMode').textContent = p.mode === 'focus' ? 'FOCUS' : 'BREAK';
  document.getElementById('pomoSession').textContent = `Session ${p.session}`;

  // Update SVG ring
  const circumference = 2 * Math.PI * 95; // 596.9
  const progress = p.remaining / p.total;
  const offset   = circumference * (1 - progress);
  const ring = document.getElementById('pomoProgress');
  if (ring) {
    ring.setAttribute('stroke-dasharray', circumference.toFixed(1));
    ring.setAttribute('stroke-dashoffset', offset.toFixed(1));
    ring.style.stroke = p.mode === 'focus' ? 'url(#pomoGrad)' : 'var(--violet)';
  }

  // Play/pause icon
  const startBtn = document.getElementById('pomoStart');
  if (startBtn) {
    startBtn.innerHTML = p.running
      ? '<i class="fa-solid fa-pause"></i>'
      : '<i class="fa-solid fa-play"></i>';
  }
}

function pomodoroTick() {
  const p = state.pomo;
  if (p.remaining > 0) {
    p.remaining--;
    updatePomodoroDisplay();
  } else {
    // Mode switch
    if (p.mode === 'focus') {
      p.mode = 'break';
      p.remaining = p.total = getBreakMinutes() * 60;
      showToast('🎉 Focus session done! Take a break.', 'success', 5000);
      sendNotification('StudyOS — Break Time!', 'Your focus session is complete. Enjoy a break!');
    } else {
      p.mode = 'focus';
      p.session++;
      p.remaining = p.total = getFocusMinutes() * 60;
      showToast('⚡ Break over! Back to focus.', 'info', 4000);
      sendNotification('StudyOS — Focus Time!', 'Break is over. Time to get back to work!');
    }
    updatePomodoroDisplay();
  }
}

document.getElementById('pomoStart').addEventListener('click', () => {
  const p = state.pomo;
  if (p.running) {
    clearInterval(p.timer);
    p.running = false;
  } else {
    if (p.total === 0 || p.remaining === p.total) {
      p.total     = getFocusMinutes() * 60;
      p.remaining = p.total;
      p.mode      = 'focus';
    }
    p.running = true;
    p.timer   = setInterval(pomodoroTick, 1000);
  }
  updatePomodoroDisplay();
});

document.getElementById('pomoReset').addEventListener('click', () => {
  const p = state.pomo;
  clearInterval(p.timer);
  p.running   = false;
  p.mode      = 'focus';
  p.session   = 1;
  p.total     = getFocusMinutes() * 60;
  p.remaining = p.total;
  updatePomodoroDisplay();
});

document.getElementById('pomoSkip').addEventListener('click', () => {
  const p = state.pomo;
  clearInterval(p.timer);
  p.remaining = 0;
  pomodoroTick();
  if (p.running) {
    p.timer = setInterval(pomodoroTick, 1000);
  }
});

// Inject SVG gradient for Pomodoro ring
function injectPomodoroGradient() {
  const svg = document.querySelector('.pomo-svg');
  if (!svg) return;
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  defs.innerHTML = `
    <linearGradient id="pomoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:var(--cyan);stop-opacity:1" />
      <stop offset="100%" style="stop-color:var(--violet);stop-opacity:1" />
    </linearGradient>
  `;
  svg.prepend(defs);
}

function refreshPomodoroSelect() {
  const sel = document.getElementById('pomoTask');
  if (!sel) return;
  const val = sel.value;
  sel.innerHTML = '<option value="">— select a task —</option>';
  state.tasks.filter(t => !t.completed).forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = `[${t.subject}] ${t.topic}`;
    sel.appendChild(opt);
  });
  sel.value = val;
}

// ─────────────────────────────────────────────────────────────────────────────
// BROWSER NOTIFICATIONS / REMINDERS
// ─────────────────────────────────────────────────────────────────────────────

function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

function sendNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body, icon: '' });
  }
}

/** Schedule a reminder 30 min before deadline */
function scheduleReminder(task) {
  if (!task.deadline) return;
  const deadlineMs  = new Date(task.deadline).getTime();
  const reminderMs  = deadlineMs - 30 * 60 * 1000;
  const nowMs       = Date.now();
  const delay       = reminderMs - nowMs;

  if (delay > 0 && delay < 24 * 60 * 60 * 1000) { // only if within 24h
    setTimeout(() => {
      if (!task.completed) {
        showToast(`⏰ "${task.topic}" is due in 30 minutes!`, 'info', 6000);
        sendNotification('StudyOS Reminder', `"${task.topic}" is due in 30 minutes!`);
      }
    }, delay);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// OVERDUE CHECK (runs on load)
// ─────────────────────────────────────────────────────────────────────────────

function checkOverdueTasks() {
  const overdue = state.tasks.filter(t => isOverdue(t));
  if (overdue.length > 0) {
    setTimeout(() => {
      showToast(`⚠️ You have ${overdue.length} overdue task(s)!`, 'error', 5000);
    }, 1500);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// KEYBOARD SHORTCUTS
// ─────────────────────────────────────────────────────────────────────────────

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if (e.key === 'n' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openAddModal(); }
  if (e.key === '/' && document.activeElement.id !== 'globalSearch') {
    document.getElementById('globalSearch').focus();
    e.preventDefault();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────────────────────────────────────

function init() {
  applyTheme();
  requestNotificationPermission();

  // Seed sample tasks on first load
  if (state.tasks.length === 0) {
    const samples = [
      {
        id: genId(), subject: 'Mathematics', topic: 'Integration by Parts',
        deadline: (() => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString(); })(),
        priority: 'high', completed: false, notes: 'Focus on LIATE rule and practice 5 problems.',
        estTime: 90, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      },
      {
        id: genId(), subject: 'Physics', topic: 'Quantum Mechanics — Wave Functions',
        deadline: (() => { const d = new Date(); d.setDate(d.getDate() + 3); return d.toISOString(); })(),
        priority: 'medium', completed: false, notes: 'Read Griffiths Ch. 1–2.',
        estTime: 120, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      },
      {
        id: genId(), subject: 'Computer Science', topic: 'Dynamic Programming Patterns',
        deadline: (() => { const d = new Date(); d.setDate(d.getDate() + 2); return d.toISOString(); })(),
        priority: 'high', completed: false, notes: 'LeetCode: Coin Change, Longest Common Subsequence.',
        estTime: 60, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      },
      {
        id: genId(), subject: 'Chemistry', topic: 'Organic Reaction Mechanisms',
        deadline: (() => { const d = new Date(); d.setDate(d.getDate() + 5); return d.toISOString(); })(),
        priority: 'low', completed: true, notes: 'SN1 vs SN2 reactions comparison.',
        estTime: 45, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      },
      {
        id: genId(), subject: 'History', topic: 'Cold War Timeline',
        deadline: (() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toISOString(); })(),
        priority: 'medium', completed: false, notes: 'Make a visual timeline with key events 1947–1991.',
        estTime: 75, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      },
    ];
    state.tasks = samples;
    saveTasks();
  }

  // Schedule reminders for existing tasks
  state.tasks.forEach(scheduleReminder);

  // Initialize views
  switchView('dashboard');
  injectPomodoroGradient();
  checkOverdueTasks();

  // Update pomodoro state for focus minutes
  state.pomo.total     = getFocusMinutes() * 60;
  state.pomo.remaining = state.pomo.total;

  // Listen for focus/break min changes
  document.getElementById('pomoFocusMin').addEventListener('change', () => {
    if (!state.pomo.running) {
      state.pomo.total     = getFocusMinutes() * 60;
      state.pomo.remaining = state.pomo.total;
      state.pomo.mode      = 'focus';
      updatePomodoroDisplay();
    }
  });
  document.getElementById('pomoBreakMin').addEventListener('change', () => {
    if (!state.pomo.running && state.pomo.mode === 'break') {
      state.pomo.total     = getBreakMinutes() * 60;
      state.pomo.remaining = state.pomo.total;
      updatePomodoroDisplay();
    }
  });
}

// ─ Run ─────────────────────────────────────────────────────────────
init();
