/* FYNDADZ Workspace — Supabase-backed PWA */
const SUPABASE_URL = 'https://wxbybbpxkjfeklhqxkul.supabase.co';
const SUPABASE_KEY = 'sb_publishable_AQGiQljqIZA-HcxXZxP5lw_BNPIVnsh';
const ADMIN_EMAIL = 'myselfaadhi911@gmail.com';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const { TZ, STATUSES, esc, initials, dayKey, greeting, nextEmployeeCode, isOverdue, duration, filterTasks, countBy, ago, sortTasks, istMinutes, monthCalendar } = window.FW;

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const state = {
  session: null, user: null, profile: null, isAdmin: false, bootedFor: null, loadedAt: null,
  employees: [], tasks: [], attendance: [], updates: [],
  page: 'overview',
  taskView: localStorage.getItem('fw-task-view') === 'list' ? 'list' : 'board',
  taskStatus: 'all', taskQuery: '', taskAssignee: 'all', teamQuery: '', attEmployee: 'all', calEmp: null, calMonth: null, calCache: {},
  timer: null,
};

const STATUS_LABEL = { todo: 'To do', in_progress: 'In progress', review: 'In review', completed: 'Completed' };
const PAGES = {
  overview: { title: 'Overview', sub: 'Your workspace at a glance' },
  attendance: { title: 'Attendance', sub: 'Time & presence' },
  tasks: { title: 'Tasks', sub: 'Work tracker' },
  team: { title: 'Team & ID cards', sub: 'People directory' },
  reports: { title: 'Reports', sub: 'Operations insights' },
};

/* ---------- Formatting ---------- */
const fmt = opts => d => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...opts }).format(new Date(d));
const fmtDate = fmt({ dateStyle: 'medium' });
const fmtDay = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const fmtLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const fmtTime = fmt({ hour: '2-digit', minute: '2-digit' });
const icon = name => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const hue = s => [...String(s || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 5;
const avatar = (name, size = '') => `<span class="avatar ${size} c${hue(name)}">${esc(initials(name))}</span>`;
const statusBadge = s => `<span class="badge s-${esc(s)}"><span class="dot"></span>${esc(STATUS_LABEL[s] || s)}</span>`;
const prio = p => `<span class="prio p-${esc(p)}">${icon('flag')}${esc(p || 'normal')}</span>`;
const due = t => {
  if (!t.due_at) return '';
  const late = isOverdue(t);
  return `<span class="due ${late ? 'late' : ''}">${icon('calendar')}${late ? 'Overdue · ' : ''}${fmtDay(t.due_at)}</span>`;
};
const emptyState = (ic, title, text = '', action = '') => `<div class="empty"><span class="empty-art">${icon(ic)}<span class="spark">${icon('spark')}</span></span><strong>${esc(title)}</strong>${text ? `<span>${esc(text)}</span>` : ''}${action ? `<div class="empty-action">${action}</div>` : ''}</div>`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const COLUMN_EMPTY = { todo: 'Nothing waiting', in_progress: 'Nothing in progress', review: 'Nothing to review', completed: 'Finished work lands here' };
const DAILY_LINES = ['Let’s make it unmissable.', 'Big ideas start with small steps.', 'Create something you’re proud of today.', 'Good work, in sync.', 'Share progress early. It helps the whole team.', 'Bold ideas, clear deadlines.', 'Make today count.'];
const dailyLine = () => DAILY_LINES[Math.floor(new Date(today() + 'T00:00:00Z') / 864e5) % DAILY_LINES.length];
const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'there';

/* ---------- Data helpers ---------- */
const emp = id => state.employees.find(e => e.id === id);
const myTasks = () => state.isAdmin ? state.tasks : state.tasks.filter(t => t.assigned_to === state.profile?.id);
const today = () => dayKey(new Date());
const todayRecords = empId => state.attendance.filter(a => dayKey(a.check_in_at) === today() && (!empId || a.employee_id === empId));
const openShift = () => todayRecords(state.profile?.id).find(a => !a.check_out_at);
const workedMs = (records, now = Date.now()) => records.reduce((sum, a) => sum + Math.max(0, new Date(a.check_out_at || now) - new Date(a.check_in_at)), 0);
const latestProgress = taskId => state.updates.find(u => u.task_id === taskId)?.progress_percent;
const ownOpenTasks = () => sortTasks(state.tasks.filter(t => t.assigned_to === state.profile?.id && t.status !== 'completed'));
const welcomeKey = () => 'fw-welcome-' + (state.user?.id || 'anon');
const seenTasksKey = () => 'fw-seen-tasks-' + (state.user?.id || 'anon');
const remember = (k, v = '1') => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
function attendanceSummary(empId = state.profile.id) {
  const mine = state.attendance.filter(a => a.employee_id === empId);
  const week = workedMs(mine.filter(a => new Date(a.check_in_at) >= Date.now() - 7 * 864e5));
  const days = new Set(mine.filter(a => new Date(a.check_in_at) >= Date.now() - 30 * 864e5).map(a => dayKey(a.check_in_at))).size;
  return { week, days };
}

/* ---------- Theme ---------- */
const THEME_BG = { light: '#f5f6fa', dark: '#090610' };
const currentTheme = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $$('.theme-toggle').forEach(b => {
    b.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
    b.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    b.title = b.getAttribute('aria-label');
  });
  const metas = $$('meta[name="theme-color"]');
  metas.forEach((m, i) => i ? m.remove() : (m.removeAttribute('media'), m.setAttribute('content', THEME_BG[theme])));
}
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('fw-theme', next); } catch (e) { /* private mode */ }
  applyTheme(next);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', e => {
  if (!localStorage.getItem('fw-theme')) applyTheme(e.matches ? 'dark' : 'light');
});
applyTheme(currentTheme());

/* ---------- UI primitives ---------- */
let toastTimer;
function toast(msg, type = '') {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast show ' + type;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}
function setAuthMessage(msg, kind = 'success') {
  const n = $('#authMessage');
  n.textContent = msg; n.className = 'notice ' + kind; n.classList.toggle('hidden', !msg);
}
function showModal(html, { wide = false } = {}) {
  $('#modalContent').innerHTML = html;
  $('.modal-card').classList.toggle('wide', wide);
  $('#modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  setTimeout(() => $('#modalContent [autofocus]')?.focus(), 30);
}
function closeModal() {
  $('#modal').classList.add('hidden');
  $('#modalContent').innerHTML = '';
  document.body.style.overflow = '';
}
const busy = (btn, label) => { if (!btn) return () => {}; const old = btn.innerHTML; btn.disabled = true; btn.textContent = label; return () => { btn.disabled = false; btn.innerHTML = old; }; };

/* ---------- Auth ---------- */
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#loginEmail').value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthMessage('Please enter a valid work email address.', 'error'); $('#loginEmail').focus(); return; }
  const done = busy($('#loginSubmit'), 'Sending your secure link…');
  setAuthMessage('');
  const { error } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname + location.search, shouldCreateUser: true } });
  done();
  if (error) setAuthMessage(error.message, 'error');
  else setAuthMessage(`Check your inbox at ${email}. Your secure sign-in link is on its way — open it on this device.`);
});

async function activateAdmin() {
  if (!state.session) { setAuthMessage('Sign in first using your administrator email.', 'error'); return; }
  const { data, error } = await db.functions.invoke('fyndads-auth-admin', { body: { action: 'claim_admin' } });
  if (error) { toast(error.message, 'error'); return; }
  await db.auth.refreshSession();
  toast(data?.message || 'Admin access enabled');
  state.bootedFor = null;
  await boot();
}
$('#claimAdmin').addEventListener('click', activateAdmin);
$('#activateAdmin').addEventListener('click', activateAdmin);

async function signOut() {
  closeModal();
  await db.auth.signOut();
  Object.assign(state, { session: null, user: null, profile: null, isAdmin: false, bootedFor: null, employees: [], tasks: [], attendance: [], updates: [] });
  showAuth();
}
$('#signOut').addEventListener('click', signOut);

function showAuth() {
  stopTimer();
  $('#appView').classList.add('hidden');
  $('#authView').classList.remove('hidden');
  $('#activateAdmin').classList.add('hidden');
}

/* ---------- Data ---------- */
async function loadData() {
  const lim = state.isAdmin ? 300 : 90;
  const [emps, tasks, att, updates] = await Promise.all([
    db.from('employees').select('*').eq('is_active', true).order('employee_code'),
    db.from('tasks').select('*').order('created_at', { ascending: false }),
    // Row-level security returns only the signed-in employee's own records (admins see everyone).
    db.from('attendance').select('*').order('check_in_at', { ascending: false }).limit(lim),
    db.from('task_updates').select('*').order('created_at', { ascending: false }).limit(state.isAdmin ? 120 : 60),
  ]);
  for (const r of [emps, tasks, att, updates]) if (r.error) throw r.error;
  state.employees = emps.data || [];
  state.tasks = tasks.data || [];
  state.attendance = att.data || [];
  state.calCache = {};
  state.updates = updates.data || [];
  state.profile = state.employees.find(x => x.user_id === state.user.id)
    || state.employees.find(x => (x.email || '').toLowerCase() === (state.user.email || '').toLowerCase());
  state.loadedAt = new Date();
  if (!state.profile) throw new Error('Your email is not linked to an active FYNDADZ employee profile yet. Ask the administrator to add your work email.');
}

let booting = null;
function boot() { return booting || (booting = doBoot().finally(() => { booting = null; })); }
async function doBoot() {
  const { data: { session } } = await db.auth.getSession();
  state.session = session; state.user = session?.user || null;
  if (!session) { showAuth(); return; }
  state.isAdmin = state.user.app_metadata?.role === 'admin';
  const isAdminEmail = (state.user.email || '').toLowerCase() === ADMIN_EMAIL;
  $('#authView').classList.add('hidden');
  $('#appView').classList.remove('hidden');
  $('#claimAdmin').classList.add('hidden');
  const syncAdminUI = () => {
    $('#activateAdmin').classList.toggle('hidden', !isAdminEmail || state.isAdmin);
    $$('.admin-only').forEach(x => x.classList.toggle('hidden', !state.isAdmin));
  };
  syncAdminUI();
  if (state.bootedFor !== state.user.id) $('#pageContent').innerHTML = loadingState();
  try {
    await loadData();
    state.bootedFor = state.user.id;
    syncAdminUI();
    $('#userName').textContent = state.profile.full_name;
    $('#userRole').textContent = state.isAdmin ? 'Administrator' : state.profile.job_title;
    $('#userInitials').outerHTML = avatar(state.profile.full_name).replace('<span class="avatar', '<span id="userInitials" class="avatar');
    $('#fab').classList.remove('hidden');
    go(state.page);
    const qrEmployee = new URLSearchParams(location.search).get('employee');
    if (qrEmployee) {
      const match = state.employees.find(e => e.employee_code === qrEmployee);
      if (match) showEmployee(match.id);
      history.replaceState(null, '', location.pathname);
    }
  } catch (e) {
    $('#fab').classList.add('hidden');
    $('#userName').textContent = state.user.email || 'Signed in';
    $('#userRole').textContent = state.isAdmin ? 'Administrator' : 'Setup needed';
    $('#pageContent').innerHTML = `<section class="card card-pad">${emptyState('shield', 'Account setup needed', e.message)}
      <div class="modal-actions" style="justify-content:center">${isAdminEmail && !state.isAdmin ? `<button class="btn btn-primary" data-action="activate-admin">${icon('shield')}Activate admin access</button>` : ''}<button class="btn btn-ghost" data-action="refresh">Try again</button><button class="btn btn-ghost" data-action="signout">${icon('logout')}Sign out</button></div></section>`;
  }
}

async function refresh({ quiet = false } = {}) {
  try {
    await loadData();
    const typing = document.activeElement?.matches?.('input, textarea, select');
    if (!(quiet && (typing || !$('#modal').classList.contains('hidden')))) render();
    updateChrome();
    if (!quiet) toast('Workspace updated');
  } catch (e) { if (!quiet) toast(e.message, 'error'); }
}

function loadingState() {
  return `<div class="stats">${'<div class="card stat"><div class="stat-top"><span>Loading…</span></div><div class="stat-value muted">—</div></div>'.repeat(4)}</div>`;
}

/* ---------- Navigation ---------- */
function go(page) {
  if (!PAGES[page] || (page === 'reports' && !state.isAdmin)) page = 'overview';
  state.page = page;
  if (page === 'tasks') remember(seenTasksKey());
  $$('[data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === page && !b.classList.contains('brand')));
  $('#pageTitle').textContent = PAGES[page].title;
  $('#pageSub').textContent = state.isAdmin ? PAGES[page].sub + ' · Admin' : PAGES[page].sub;
  document.title = PAGES[page].title + ' · FYNDADZ Workspace';
  render();
  window.scrollTo({ top: 0 });
}

function render() {
  if (!state.profile) return;
  const views = { overview, attendance: attendancePage, tasks: tasksPage, team: teamPage, reports: reportsPage };
  $('#pageContent').innerHTML = views[state.page]();
  updateChrome();
  startTimer();
}

function updateChrome() {
  const open = myTasks().filter(t => t.status !== 'completed' && (state.isAdmin ? true : t.assigned_to === state.profile?.id)).length;
  $('#navTaskCount').textContent = open || '';
  if (state.loadedAt) $('#syncTime').textContent = 'Updated ' + fmtTime(state.loadedAt);
}

function stopTimer() { clearInterval(state.timer); state.timer = null; }
function startTimer() {
  stopTimer();
  if (!$('[data-live]')) return;
  state.timer = setInterval(() => {
    $$('[data-live="worked"]').forEach(el => { el.textContent = duration(workedMs(todayRecords(state.profile.id))); });
  }, 30000);
}

/* ---------- Shared pieces ---------- */
function stat(label, value, foot, ic, tone = '', small = false) {
  return `<div class="card stat"><div class="stat-top"><span>${label}</span><span class="stat-icon ${tone}">${icon(ic)}</span></div><div class="stat-value ${small ? 'sm' : ''}">${value}</div><div class="stat-foot">${foot}</div></div>`;
}

function updatesCard(limit = 6) {
  const items = state.updates.slice(0, limit);
  const title = state.isAdmin ? 'Latest progress updates' : 'Your recent updates';
  return `<section class="card"><div class="card-head"><h3>${title}</h3><span class="muted">${state.isAdmin ? 'Team activity' : 'Shared with your manager'}</span></div><div class="card-body">${
    items.length ? items.map(u => {
      const e = emp(u.employee_id), t = state.tasks.find(x => x.id === u.task_id);
      return `<div class="row ${t ? 'clickable' : ''}" ${t ? `data-action="task" data-id="${t.id}"` : ''}>${avatar(e?.full_name)}<div class="row-main"><strong>${esc(e?.full_name || 'Team member')} · ${esc(t?.title || 'Task')}</strong><small>${esc(u.message)} · ${ago(u.created_at)}</small></div><span class="badge accent">${u.progress_percent ?? 0}%</span></div>`;
    }).join('') : state.isAdmin ? emptyState('activity', 'No updates yet', 'When the team posts progress on a task, it shows up here.')
      : emptyState('activity', 'No updates yet', 'Share what you finished. Your manager sees it right away.', ownOpenTasks().length ? `<button class="btn btn-soft btn-sm" data-action="quick-update">${icon('activity')}Post your first update</button>` : '')
  }</div></section>`;
}

function taskRow(t) {
  const who = emp(t.assigned_to);
  const meta = [state.isAdmin ? esc(who?.full_name || 'Unassigned') : '', t.due_at ? (isOverdue(t) ? 'Overdue · ' : 'Due ') + fmtDay(t.due_at) : '', esc(t.priority) + ' priority'].filter(Boolean).join(' · ');
  return `<div class="row clickable" data-action="task" data-id="${t.id}">${state.isAdmin ? avatar(who?.full_name) : `<span class="stat-icon ${isOverdue(t) ? 'amber' : ''}">${icon('tasks')}</span>`}<div class="row-main"><strong>${esc(t.title)}</strong><small>${meta}</small></div>${statusBadge(t.status)}</div>`;
}

function punchButton(open, extra = '') {
  return `<button class="btn ${open ? 'btn-ghost' : 'btn-primary'} ${extra}" data-action="punch">${icon('attendance')}${open ? 'Check out' : 'Check in'}</button>`;
}

/* ---------- Overview ---------- */
function heroLine(open, late, present, total) {
  if (state.isAdmin) {
    const n = state.employees.length;
    return `${present} of ${n} ${n === 1 ? 'person' : 'people'} ${present === 1 ? 'is' : 'are'} in today · ${plural(open.length, 'open task')}${late.length ? `, ${late.length} overdue` : ''}.`;
  }
  if (late.length) return `You have ${plural(late.length, 'overdue task')}. Let’s clear ${late.length === 1 ? 'it' : 'them'} first.`;
  if (open.length) return `You have ${plural(open.length, 'task')} on your plate. You’ve got this.`;
  return total ? 'Your list is clear. Nice work!' : 'Welcome aboard! Your tasks will show up here once they’re assigned.';
}

function welcomeCard() {
  if (localStorage.getItem(welcomeKey())) return '';
  const steps = state.isAdmin ? [
    { done: state.employees.length > 1, title: 'Add your team', text: 'Create profiles and send sign-in invites.', attrs: 'data-nav="team"', cta: 'Open team' },
    { done: state.tasks.length > 0, title: 'Create the first task', text: 'Give it a due date and a priority.', attrs: 'data-action="new-task"', cta: 'New task' },
    { done: todayRecords().length > 0, title: 'See who’s in today', text: 'Attendance and hours, live.', attrs: 'data-nav="reports"', cta: 'Open reports' },
  ] : [
    { done: todayRecords(state.profile.id).length > 0, title: 'Check in when you start', text: 'One tap. Location is asked only then.', attrs: 'data-action="punch"', cta: 'Check in' },
    { done: !!localStorage.getItem(seenTasksKey()), title: 'Look at your tasks', text: 'Everything assigned to you, by stage.', attrs: 'data-nav="tasks"', cta: 'Open tasks' },
    { done: state.updates.some(u => u.employee_id === state.profile.id), title: 'Post a progress update', text: 'Tell your manager what you finished.', attrs: 'data-action="quick-update"', cta: 'Post update' },
  ];
  const n = steps.filter(x => x.done).length;
  if (n === steps.length) return ''; // Nothing left to do, so stay out of the way.
  return `<section class="card welcome">
    <div class="welcome-head"><div><h3>Welcome to your workspace 👋</h3><p class="muted">${n} of 3 done · three quick steps to get going</p></div>
      <button class="icon-btn" data-action="dismiss-welcome" aria-label="Hide the welcome steps" title="Hide">${icon('close')}</button></div>
    <ol class="steps">${steps.map((x, i) => `<li class="${x.done ? 'done' : ''}"><span class="step-n">${x.done ? icon('check') : i + 1}</span><div><strong>${x.title}</strong><small>${x.text}</small></div>${x.done ? '<span class="badge green">Done</span>' : `<button class="btn btn-soft btn-sm" ${x.attrs}>${x.cta}</button>`}</li>`).join('')}</ol>
  </section>`;
}

function overview() {
  const mine = myTasks();
  const open = mine.filter(t => t.status !== 'completed');
  const done = mine.length - open.length;
  const late = open.filter(t => isOverdue(t));
  const shift = openShift();
  const mineToday = todayRecords(state.profile.id);
  const presentIds = new Set(todayRecords().map(a => a.employee_id));
  const pct = mine.length ? Math.round(done / mine.length * 100) : 0;
  const top = sortTasks(open).slice(0, 5);
  const { week, days } = attendanceSummary();

  const stats = state.isAdmin
    ? stat('Team members', state.employees.length, 'Active profiles', 'team')
      + stat('Open tasks', open.length, 'Across the team', 'tasks', 'blue')
      + stat('Overdue', late.length, late.length ? 'Need attention' : 'All on track', 'flag', late.length ? 'amber' : 'green')
      + stat('Present today', `${presentIds.size}<span class="muted" style="font-size:.6em"> / ${state.employees.length}</span>`, 'Checked in · India time', 'attendance', 'green')
    : stat('Open tasks', open.length, 'Assigned to you', 'tasks', 'blue')
      + stat('Overdue', late.length, late.length ? 'Need attention' : 'All on track', 'flag', late.length ? 'amber' : 'green')
      + stat('Completed', done, `${pct}% of your tasks`, 'check', 'green')
      + stat('Today', shift ? 'Checked in' : mineToday.length ? 'Day complete' : 'Not started', mineToday.length ? duration(workedMs(mineToday)) + ' worked' : 'Not checked in yet', 'attendance', '', true);

  const presence = state.isAdmin ? `<div class="row"><div class="row-main"><strong>Who’s in</strong><small>${presentIds.size} of ${state.employees.length} checked in today</small></div><div class="faces">${state.employees.filter(e => presentIds.has(e.id)).slice(0, 5).map(e => avatar(e.full_name)).join('') || '<span class="muted" style="font-size:12.5px">No one yet</span>'}</div></div>` : '';
  const updatesToday = state.updates.filter(u => dayKey(u.created_at) === today()).length;
  const second = state.isAdmin ? `<button class="btn btn-glass" data-action="new-task">${icon('plus')}New task</button>`
    : ownOpenTasks().length ? `<button class="btn btn-glass" data-action="quick-update">${icon('activity')}Post update</button>`
    : `<button class="btn btn-glass" data-nav="tasks">${icon('tasks')}My tasks</button>`;
  const emptyTop = state.isAdmin
    ? emptyState('check', 'All clear for now', 'Create a task to get the team moving.', `<button class="btn btn-primary btn-sm" data-action="new-task">${icon('plus')}Create a task</button>`)
    : emptyState('check', 'You’re all caught up 🎉', 'New tasks from your manager will show up here.');

  return `
  <section class="hero">
    <div class="hero-main">
      <span class="hero-date">${icon('calendar')}${fmtLong(new Date())}</span>
      <h2>${greeting()}, ${esc(firstName(state.profile.full_name))}</h2>
      <p class="hero-line">${heroLine(open, late, presentIds.size, mine.length)}</p>
      <p class="hero-quote">${icon('spark')}${esc(dailyLine())}</p>
      <div class="hero-actions"><button class="btn ${shift ? 'btn-glass' : 'btn-light'}" data-action="punch">${icon('attendance')}${shift ? 'Check out' : 'Check in'}</button>${second}</div>
    </div>
    <div class="hero-clock ${shift ? 'on' : ''}"><small><span class="live-dot"></span>${shift ? 'Working since ' + fmtTime(shift.check_in_at) : mineToday.length ? 'Day complete' : 'Not checked in yet'}</small><div class="hero-time" data-live="worked">${duration(workedMs(mineToday))}</div><small>worked today</small></div>
  </section>
  ${welcomeCard()}
  <div class="stats">${stats}</div>
  <div class="grid-2">
    <section class="card"><div class="card-head"><h3>${state.isAdmin ? 'Priority tasks' : 'My priorities'}</h3><button class="btn btn-ghost btn-sm" data-nav="tasks">View all ${icon('arrow')}</button></div>
      <div class="card-body">${top.length ? top.map(taskRow).join('') : emptyTop}</div></section>
    <section class="card card-pad progress-card">
      <div class="progress-top"><div class="ring" style="--p:${pct}" role="img" aria-label="${pct}% complete"><b>${pct}%</b></div>
        <div><h3>${state.isAdmin ? 'Team progress' : 'Your progress'}</h3><p class="muted">${done} of ${plural(mine.length, 'task')} done${pct === 100 && mine.length ? ' · amazing!' : ''}</p></div></div>
      <div class="mini-stats">${state.isAdmin
        ? `<div><small>In today</small><b>${presentIds.size} / ${state.employees.length}</b></div><div><small>Updates today</small><b>${updatesToday}</b></div>`
        : `<div><small>This week</small><b>${duration(week)}</b></div><div><small>Days present</small><b>${days}<span class="muted" style="font-weight:500;font-size:12px"> in 30 days</span></b></div>`}</div>
      ${presence ? `<div style="margin-top:8px">${presence}</div>` : ''}
    </section>
  </div>
  <div style="margin-top:14px">${updatesCard()}</div>`;
}

/* ---------- Attendance ---------- */
function attendancePage() {
  const shift = openShift();
  const mineToday = todayRecords(state.profile.id);
  const { week, days } = attendanceSummary();
  const filter = state.isAdmin ? `<select class="select" data-model="attEmployee" style="width:auto;height:34px"><option value="all">All team members</option>${state.employees.map(e => `<option value="${e.id}" ${state.attEmployee === e.id ? 'selected' : ''}>${esc(e.full_name)}</option>`).join('')}</select>` : '';
  return `
  <div class="page-head"><div><h2>Attendance</h2><p>Record your workday. Location is asked only when you check in or out.</p></div><span class="date-pill">${icon('calendar')}${fmtLong(new Date())}</span></div>
  <section class="card punch ${shift ? 'on' : ''}">
    <div>
      <span class="punch-status"><span class="live-dot"></span>${shift ? 'Checked in · working' : mineToday.length ? 'Checked out for today' : 'Not checked in'}</span>
      <div class="punch-clock" data-live="worked">${duration(workedMs(mineToday))}</div>
      <p>${shift ? 'Started at ' + fmtTime(shift.check_in_at) + ' · keeps counting until you check out' : mineToday.length ? 'Total worked today' : 'Ready when you are'}</p>
    </div>
    <div>${punchButton(shift)}<div class="punch-note">${icon('pin')}GPS is used only at punch time</div></div>
  </section>
  <div class="stats three" style="margin-top:14px">
    ${stat('Today', duration(workedMs(mineToday)), mineToday.length ? mineToday.length + (mineToday.length > 1 ? ' sessions' : ' session') : 'No sessions yet', 'attendance', 'green', true)}
    ${stat('Last 7 days', duration(week), 'Hours worked', 'calendar', 'blue', true)}
    ${stat('Days present', days, 'In the last 30 days', 'check', '', true)}
  </div>
  ${state.isAdmin ? `<section class="card cal-card" id="calArea">${calendarCard()}</section>` : ''}
  <div class="section-title"><h3>${state.isAdmin ? 'Team attendance' : 'Your attendance history'}</h3>${filter}</div>
  <section class="card table-wrap" id="attArea">${attendanceTable()}</section>`;
}

/* ---------- Attendance calendar (admins): one person's month ---------- */
const CAL_LABEL = { present: 'On time', late: 'Late', absent: 'Absent', off: 'Sunday off', today: 'Not checked in yet', future: '', before: 'Before joining' };
const curMonth = () => { const [y, m] = today().split('-').map(Number); return { y, m }; };
const monthName = ({ y, m }) => new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortTime = d => { const t = istMinutes(d); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const dayLabel = key => new Date(key + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

async function loadCalMonth(id, { y, m }) {
  const key = `${id}|${y}-${m}`;
  if (state.calCache[key]) return;
  state.calCache[key] = { loading: true };
  const from = new Date(`${y}-${String(m).padStart(2, '0')}-01T00:00:00+05:30`);
  const to = new Date(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01T00:00:00+05:30`);
  const { data, error } = await db.from('attendance').select('*').eq('employee_id', id)
    .gte('check_in_at', from.toISOString()).lt('check_in_at', to.toISOString()).order('check_in_at', { ascending: true });
  state.calCache[key] = error ? { error: error.message } : { rows: data || [] };
  const area = $('#calArea'); if (area) area.innerHTML = calendarCard();
}

function calendarCard() {
  const id = state.calEmp || state.profile.id, who = emp(id), mon = state.calMonth || curMonth(), now = curMonth();
  const cached = state.calCache[`${id}|${mon.y}-${mon.m}`];
  if (!cached) loadCalMonth(id, mon);
  const isNow = mon.y === now.y && mon.m === now.m;
  const head = `<div class="cal-head">
    <div class="cal-who">${avatar(who?.full_name)}<div><h3>Attendance calendar</h3>
      <select class="select" data-model="calEmp" aria-label="Choose a person">${state.employees.map(e => `<option value="${e.id}" ${e.id === id ? 'selected' : ''}>${esc(e.full_name)} · ${esc(e.employee_code)}</option>`).join('')}</select></div></div>
    <div class="cal-nav"><button class="icon-btn flip" data-action="cal-prev" aria-label="Previous month" title="Previous month">${icon('arrow')}</button><strong>${monthName(mon)}</strong><button class="icon-btn" data-action="cal-next" aria-label="Next month" title="Next month" ${isNow ? 'disabled' : ''}>${icon('arrow')}</button></div>
  </div>`;
  if (!cached || cached.loading) return head + '<div class="cal-wait muted">Loading the month…</div>';
  if (cached.error) return head + `<div class="cal-wait">${esc(cached.error)}</div>`;
  const cal = monthCalendar(cached.rows, { year: mon.y, month: mon.m, todayKey: today(), joinedKey: who?.created_at ? dayKey(who.created_at) : null });
  const sm = cal.summary;
  const sum = `<div class="cal-sum"><span><i class="c-present"></i>Present <b>${sm.present}</b></span><span><i class="c-late"></i>Late <b>${sm.late}</b></span><span><i class="c-absent"></i>Absent <b>${sm.absent}</b></span><span>${icon('attendance')}Worked <b>${duration(sm.workedMs)}</b></span>${sm.missedOut ? `<span>No check-out <b>${sm.missedOut}</b></span>` : ''}</div>`;
  const cell = c => {
    if (!c.inMonth) return `<div class="cal-day out"><b>${c.day}</b></div>`;
    const info = c.firstIn ? `${shortTime(c.firstIn)}${c.ms ? ' · ' + duration(c.ms) : ''}` : CAL_LABEL[c.status];
    const title = `${dayLabel(c.key)} · ${CAL_LABEL[c.status] || 'Upcoming'}${c.firstIn ? ' · in ' + fmtTime(c.firstIn) : ''}${c.ms ? ' · ' + duration(c.ms) : ''}${c.missedOut ? ' · no check-out' : ''}`;
    return `<div class="cal-day c-${c.status} ${c.key === today() ? 'is-today' : ''}" title="${esc(title)}"><b>${c.day}</b>${c.status === 'future' ? '' : `<small>${esc(c.firstIn ? shortTime(c.firstIn) : CAL_LABEL[c.status])}</small>`}${c.missedOut ? '<span class="cal-flag" aria-label="No check-out">!</span>' : ''}</div>`;
  };
  const grid = `<div class="cal-grid">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="cal-dow">${d}</div>`).join('')}${cal.weeks.flat().map(cell).join('')}</div>`;
  const legend = `<div class="cal-legend"><span><i class="c-present"></i>On time (by 9:30 am)</span><span><i class="c-late"></i>Late</span><span><i class="c-absent"></i>Absent</span><span><i class="c-off"></i>Sunday off</span><span><b class="cal-flag">!</b>No check-out</span></div>`;
  return head + sum + grid + legend;
}

function attendanceTable() {
  const rows = state.attendance.filter(a => !state.isAdmin || state.attEmployee === 'all' || a.employee_id === state.attEmployee).slice(0, 40);
  if (!rows.length) return emptyState('attendance', 'No check-ins yet', state.isAdmin ? 'When the team checks in, their days are listed here.' : 'Tap Check in when you start work. Your days will be listed here.');
  const status = a => a.check_out_at ? '<span class="badge green">Complete</span>' : dayKey(a.check_in_at) === today() ? '<span class="badge s-in_progress"><span class="dot"></span>Working</span>' : '<span class="badge amber">No check-out</span>';
  const hours = a => a.check_out_at ? duration(new Date(a.check_out_at) - new Date(a.check_in_at)) : '—';
  const list = `<div class="att-list card-body">${rows.map(a => `<div class="row">${state.isAdmin ? avatar(emp(a.employee_id)?.full_name) : ''}<div class="row-main"><strong>${fmtDay(a.check_in_at)}${state.isAdmin ? ' · ' + esc(emp(a.employee_id)?.full_name || 'Employee') : ''}</strong><small>${fmtTime(a.check_in_at)} – ${a.check_out_at ? fmtTime(a.check_out_at) : '…'} · ${hours(a)}</small></div>${status(a)}</div>`).join('')}</div>`;
  return list + `<table class="data-table"><thead><tr><th>Date</th>${state.isAdmin ? '<th>Employee</th>' : ''}<th>Check in</th><th>Check out</th><th>Hours</th><th>Status</th></tr></thead><tbody>${
    rows.map(a => `<tr><td>${fmtDay(a.check_in_at)}</td>${state.isAdmin ? `<td><span class="person">${avatar(emp(a.employee_id)?.full_name)}${esc(emp(a.employee_id)?.full_name || 'Employee')}</span></td>` : ''}<td>${fmtTime(a.check_in_at)}</td><td>${a.check_out_at ? fmtTime(a.check_out_at) : '—'}</td><td>${hours(a)}</td><td>${status(a)}</td></tr>`).join('')
  }</tbody></table>`;
}

function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This device or browser does not support GPS.'));
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      e => reject(new Error(e.code === 1 ? 'Location permission was denied. Allow location access to record attendance.' : 'Could not get your location. Try again in an open area.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}

async function punchAttendance(btn) {
  const shift = openShift();
  const done = busy(btn, 'Getting location…');
  try {
    const pos = await getPosition();
    if (btn) btn.textContent = 'Saving…';
    const { error } = await db.functions.invoke('fyndads-auth-admin', { body: { action: 'punch_attendance', p_action: shift ? 'check_out' : 'check_in', p_lat: pos.lat, p_lng: pos.lng } });
    if (error) throw error;
    toast(shift ? 'Checked out — see you tomorrow 👋' : 'Checked in — have a great day ✨');
    await loadData();
    render();
    if (!shift) confetti();
  } catch (e) {
    done();
    toast(e.message || 'Attendance could not be saved', 'error');
  }
}

/* ---------- Tasks ---------- */
function visibleTasks(ignoreStatus = false) {
  let list = myTasks();
  if (state.isAdmin && state.taskAssignee !== 'all') list = list.filter(t => t.assigned_to === state.taskAssignee);
  return sortTasks(filterTasks(list, { status: ignoreStatus ? 'all' : state.taskStatus, q: state.taskQuery, employees: state.employees }));
}

function tasksPage() {
  const board = state.taskView === 'board';
  const assignee = state.isAdmin ? `<select class="select" data-model="taskAssignee"><option value="all">Everyone</option>${state.employees.map(e => `<option value="${e.id}" ${state.taskAssignee === e.id ? 'selected' : ''}>${esc(e.full_name)}</option>`).join('')}</select>` : '';
  return `
  <div class="page-head"><div><h2>Tasks</h2><p>${state.isAdmin ? 'Plan, assign and track the team’s work.' : 'Everything assigned to you, in one place.'}</p></div>
    <div class="actions"><div class="segmented" role="tablist" aria-label="View"><button class="${board ? 'on' : ''}" data-action="task-view" data-view="board" aria-pressed="${board}">${icon('board')}Board</button><button class="${board ? '' : 'on'}" data-action="task-view" data-view="list" aria-pressed="${!board}">${icon('list')}List</button></div>
    ${state.isAdmin ? `<button class="btn btn-primary" data-action="new-task">${icon('plus')}New task</button>` : ''}</div></div>
  <div class="toolbar">
    <div class="input-icon">${icon('search')}<input class="input" type="search" placeholder="Search tasks${state.isAdmin ? ' or people' : ''}…" value="${esc(state.taskQuery)}" data-model="taskQuery" aria-label="Search tasks"></div>
    ${assignee}
    <div class="chips" id="taskChips">${board ? '' : statusChips()}</div>
  </div>
  <div id="taskArea">${taskArea()}</div>`;
}

function statusChips() {
  const counts = countBy(visibleTasks(true));
  const all = Object.values(counts).reduce((a, b) => a + b, 0);
  return [['all', 'All', all], ...STATUSES.map(s => [s, STATUS_LABEL[s], counts[s]])]
    .map(([k, label, n]) => `<button class="chip ${state.taskStatus === k ? 'on' : ''}" data-action="task-status" data-status="${k}">${label} <b>${n}</b></button>`).join('');
}

function taskArea() {
  if (!myTasks().length) return `<section class="card">${emptyState('tasks', 'No tasks yet', state.isAdmin ? 'Create the first task and assign it to someone on the team.' : 'When your manager assigns work, it shows up here. Enjoy the calm!', state.isAdmin ? `<button class="btn btn-primary btn-sm" data-action="new-task">${icon('plus')}Create a task</button>` : '')}</section>`;
  if (state.taskView === 'board') {
    const list = visibleTasks(true);
    return `<div class="board">${STATUSES.map(s => {
      const col = list.filter(t => t.status === s);
      return `<section class="column" data-status="${s}"><div class="column-head"><span class="dot"></span>${STATUS_LABEL[s]}<span class="count">${col.length}</span></div>${col.length ? col.map(t => taskCard(t)).join('') : `<div class="column-empty">${state.taskQuery ? 'No matches' : COLUMN_EMPTY[s]}</div>`}</section>`;
    }).join('')}</div>`;
  }
  const list = visibleTasks();
  if (!list.length) return `<section class="card">${emptyState('search', 'No matching tasks', 'Try another word, or clear the search.', '<button class="btn btn-ghost btn-sm" data-action="clear-task-filter">Clear search</button>')}</section>`;
  return `<div class="task-stack">${list.map(t => taskCard(t, true)).join('')}</div><section class="card table-wrap task-list-table"><table class="task-table"><thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Due</th>${state.isAdmin ? '<th>Assignee</th>' : ''}<th>Progress</th></tr></thead><tbody>${list.map(t => {
    const who = emp(t.assigned_to), p = latestProgress(t.id);
    return `<tr data-action="task" data-id="${t.id}"><td><div class="t-title">${esc(t.title)}</div><div class="t-desc">${esc(t.description || 'No description')}</div></td><td>${statusBadge(t.status)}</td><td>${prio(t.priority)}</td><td>${due(t) || '<span class="muted">—</span>'}</td>${state.isAdmin ? `<td><span class="person">${avatar(who?.full_name)}${esc(who?.full_name || '—')}</span></td>` : ''}<td style="min-width:110px">${p != null ? `<div class="progress" title="${p}%"><span style="width:${p}%"></span></div>` : '<span class="muted">—</span>'}</td></tr>`;
  }).join('')}</tbody></table></section>`;
}

// The one thing to do next with a task, as a button on its card.
function nextStep(t) {
  if (t.status === 'completed') return '';
  if (state.isAdmin) {
    const [to, label] = { todo: ['in_progress', 'Start'], in_progress: ['review', 'Send to review'], review: ['completed', 'Mark done'] }[t.status] || [];
    return to ? `<button class="step-btn" data-action="quick-status" data-id="${t.id}" data-status="${to}">${icon(to === 'completed' ? 'check' : 'arrow')}${label}</button>` : '';
  }
  return t.assigned_to === state.profile.id ? `<button class="step-btn" data-action="update-task" data-id="${t.id}">${icon('activity')}Post update</button>` : '';
}

function taskCard(t, withStatus = false) {
  const who = emp(t.assigned_to), by = emp(t.assigned_by), p = latestProgress(t.id);
  const face = state.isAdmin ? who : by;
  const faceTitle = state.isAdmin ? 'Assigned to ' + (who?.full_name || 'nobody') : 'From ' + (by?.full_name || 'your manager');
  return `<article class="task p-${esc(t.priority || 'normal')} ${t.status === 'completed' ? 'is-done' : ''}" role="button" tabindex="0" data-action="task" data-id="${t.id}" aria-label="Open task ${esc(t.title)}">
    <div class="task-top"><h4>${esc(t.title)}</h4>${face ? `<span class="who" title="${esc(faceTitle)}">${avatar(face.full_name)}</span>` : ''}</div>
    ${t.description ? `<p>${esc(t.description)}</p>` : ''}
    ${p != null && t.status !== 'completed' ? `<div class="task-progress"><div class="progress"><span style="width:${p}%"></span></div><b>${p}%</b></div>` : ''}
    <div class="task-foot">${withStatus ? statusBadge(t.status) : ''}${prio(t.priority)}${due(t)}</div>
    ${nextStep(t)}
  </article>`;
}

function showTask(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  const who = emp(t.assigned_to), by = emp(t.assigned_by);
  const history = state.updates.filter(u => u.task_id === id);
  const p = latestProgress(id);
  const mine = t.assigned_to === state.profile.id;
  showModal(`
    <h3 class="modal-title" id="modalTitle">${esc(t.title)}</h3>
    <div class="task-foot" style="margin-top:10px">${statusBadge(t.status)}${prio(t.priority)}${due(t)}</div>
    <div class="detail-meta">
      <div><small>Assigned to</small><span class="person">${avatar(who?.full_name)}${esc(who?.full_name || '—')}</span></div>
      <div><small>Assigned by</small>${esc(by?.full_name || 'Admin')}</div>
      <div><small>Due date</small>${t.due_at ? fmtDate(t.due_at) : 'No due date'}</div>
      <div><small>Latest progress</small>${p != null ? `<div style="display:flex;align-items:center;gap:8px"><div class="progress" style="flex:1"><span style="width:${p}%"></span></div><b>${p}%</b></div>` : 'No updates yet'}</div>
    </div>
    <p class="label">Description</p><p class="detail-desc">${esc(t.description || 'No description')}</p>
    ${state.isAdmin ? `<p class="label" style="margin-top:18px">Move to</p><div class="segmented" style="flex-wrap:wrap">${STATUSES.map(s => `<button class="${t.status === s ? 'on' : ''}" data-action="set-status" data-id="${t.id}" data-status="${s}">${STATUS_LABEL[s]}</button>`).join('')}</div>` : ''}
    <p class="label" style="margin-top:18px">Updates</p>
    <div class="timeline">${history.length ? history.map(u => `<div class="row">${avatar(emp(u.employee_id)?.full_name)}<div class="row-main"><strong>${esc(emp(u.employee_id)?.full_name || 'Team member')}</strong><small style="white-space:normal">${esc(u.message)}</small><small>${ago(u.created_at)}</small></div><span class="badge accent">${u.progress_percent ?? 0}%</span></div>`).join('') : '<p class="muted" style="font-size:13px">No progress updates yet.</p>'}</div>
    <div class="modal-actions" style="margin-top:18px">
      ${state.isAdmin ? `<button class="btn btn-ghost" data-action="edit-task" data-id="${t.id}">${icon('edit')}Edit task</button>` : ''}
      ${mine ? `<button class="btn btn-primary" data-action="update-task" data-id="${t.id}">${icon('activity')}Post progress update</button>` : ''}
    </div>`, { wide: true });
}

async function setTaskStatus(id, status, btn, { reopen = true } = {}) {
  const done = busy(btn, 'Saving…');
  const { error } = await db.from('tasks').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) { done(); toast(error.message, 'error'); return; }
  await loadData(); render(); if (reopen) showTask(id);
  if (status === 'completed') { confetti(); toast('Task done — great work! 🎉'); }
  else toast('Moved to ' + STATUS_LABEL[status]);
}

function taskForm(task) {
  const editing = !!task;
  showModal(`<h3 class="modal-title" id="modalTitle">${editing ? 'Edit task' : 'New task'}</h3><p class="modal-sub">${editing ? 'Changes are visible to the assignee right away.' : 'Assign work to a team member.'}</p>
  <form id="taskForm">
    <div class="field"><label class="label" for="tTitle">Title</label><input class="input" id="tTitle" name="title" required maxlength="160" value="${esc(task?.title || '')}" placeholder="e.g. Edit the client reel" autofocus></div>
    <div class="field"><label class="label" for="tDesc">Description</label><textarea class="textarea" id="tDesc" name="description" placeholder="What needs to be done? Add links or notes.">${esc(task?.description || '')}</textarea></div>
    <div class="field-row">
      <div class="field"><label class="label" for="tWho">Assign to</label><select class="select" id="tWho" name="assigned_to" required>${state.employees.map(e => `<option value="${e.id}" ${task?.assigned_to === e.id ? 'selected' : ''}>${esc(e.full_name)} · ${esc(e.employee_code)}</option>`).join('')}</select></div>
      <div class="field"><label class="label" for="tDue">Due date</label><input class="input" id="tDue" type="date" name="due_at" value="${task?.due_at ? dayKey(task.due_at) : ''}"></div>
      <div class="field"><label class="label" for="tPrio">Priority</label><select class="select" id="tPrio" name="priority">${['low', 'normal', 'high', 'urgent'].map(x => `<option value="${x}" ${(task?.priority || 'normal') === x ? 'selected' : ''}>${x[0].toUpperCase() + x.slice(1)}</option>`).join('')}</select></div>
      <div class="field"><label class="label" for="tStatus">Status</label><select class="select" id="tStatus" name="status">${STATUSES.map(x => `<option value="${x}" ${(task?.status || 'todo') === x ? 'selected' : ''}>${STATUS_LABEL[x]}</option>`).join('')}</select></div>
    </div>
    <div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="close">Cancel</button><button class="btn btn-primary" type="submit">${editing ? 'Save changes' : 'Create task'}</button></div>
  </form>`);
  $('#taskForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const payload = {
      title: f.get('title').trim(), description: f.get('description').trim(), assigned_to: f.get('assigned_to'),
      priority: f.get('priority'), status: f.get('status'),
      due_at: f.get('due_at') ? new Date(f.get('due_at') + 'T23:59:00+05:30').toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    if (!payload.title) { toast('Please add a task title', 'error'); return; }
    const done = busy(ev.submitter, 'Saving…');
    const result = editing ? await db.from('tasks').update(payload).eq('id', task.id) : await db.from('tasks').insert({ ...payload, assigned_by: state.profile.id });
    if (result.error) { done(); toast(result.error.message, 'error'); return; }
    closeModal(); await loadData(); render();
    toast(editing ? 'Task updated' : 'Task created ✨');
  });
}

function updateTask(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  const start = latestProgress(id) ?? (t.status === 'completed' ? 100 : 0);
  showModal(`<h3 class="modal-title" id="modalTitle">Post a progress update</h3><p class="modal-sub">${esc(t.title)}</p>
  <form id="progressForm">
    <div class="field"><label class="label" for="pMsg">What did you get done?</label><textarea class="textarea" id="pMsg" name="message" required placeholder="Finished the first cut. Waiting for client feedback on the music." autofocus></textarea></div>
    <div class="field"><label class="label" for="pPct">Progress · <span id="pctOut">${start}%</span></label><input class="range" id="pPct" type="range" min="0" max="100" step="5" name="progress" value="${start}"></div>
    <div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="close">Cancel</button><button class="btn btn-primary" type="submit">Send update</button></div>
  </form>`);
  $('#pPct').addEventListener('input', e => { $('#pctOut').textContent = e.target.value + '%'; });
  $('#progressForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const message = f.get('message').trim();
    if (!message) { toast('Please write a short update', 'error'); return; }
    const done = busy(ev.submitter, 'Sending…');
    const { error } = await db.from('task_updates').insert({ task_id: id, employee_id: state.profile.id, message, progress_percent: Number(f.get('progress')) });
    if (error) { done(); toast(error.message, 'error'); return; }
    closeModal(); await loadData(); render();
    if (Number(f.get('progress')) === 100) { confetti(); toast('100% done — brilliant work! 🎉'); }
    else toast('Update sent to your manager 🙌');
  });
}

/* ---------- Team ---------- */
function teamPage() {
  return `
  <div class="page-head"><div><h2>Team &amp; ID cards</h2><p>Meet the people behind the work. Open a profile to see its QR employee ID.</p></div>
    ${state.isAdmin ? `<div class="actions"><button class="btn btn-primary" data-action="new-employee">${icon('plus')}Add employee</button></div>` : ''}</div>
  <div class="toolbar"><div class="input-icon">${icon('search')}<input class="input" type="search" placeholder="Search by name, code or role…" value="${esc(state.teamQuery)}" data-model="teamQuery" aria-label="Search team"></div><span class="muted" id="teamCount"></span></div>
  <div id="peopleArea">${peopleArea()}</div>`;
}

function peopleArea() {
  const q = state.teamQuery.trim().toLowerCase();
  const list = state.employees.filter(e => [e.full_name, e.employee_code, e.job_title, e.department].join(' ').toLowerCase().includes(q));
  setTimeout(() => { const c = $('#teamCount'); if (c) c.textContent = `${list.length} ${list.length === 1 ? 'person' : 'people'}`; });
  if (!list.length) return `<section class="card">${emptyState('search', 'No one found', 'Try a different name, code or role.', '<button class="btn btn-ghost btn-sm" data-action="clear-team-filter">Clear search</button>')}</section>`;
  const present = new Set(todayRecords().map(a => a.employee_id));
  return `<div class="people">${list.map(e => `
    <article class="card person-card" role="button" tabindex="0" data-action="person" data-id="${e.id}" aria-label="Open ${esc(e.full_name)}'s ID card">
      <div class="person-top">${avatar(e.full_name, 'lg')}<div><strong>${esc(e.full_name)}${e.id === state.profile.id ? ' <span class="badge accent" style="height:19px;font-size:10.5px">You</span>' : ''}</strong><small>${esc(e.job_title)} · ${esc(e.department)}</small></div></div>
      <div class="person-foot"><span class="code">${esc(e.employee_code)}</span>
        <div class="person-actions">${state.isAdmin && present.has(e.id) ? '<span class="badge green">In today</span>' : ''}${state.isAdmin ? `<button class="btn btn-ghost btn-sm" data-action="edit-employee" data-id="${e.id}" aria-label="Edit ${esc(e.full_name)}">${icon('edit')}Edit</button>` : `<span class="badge outline">${icon('qr')}ID card</span>`}</div></div>
    </article>`).join('')}</div>`;
}

function showEmployee(id) {
  const e = emp(id);
  if (!e) return;
  const canSeeEmail = state.isAdmin || e.id === state.profile.id;
  showModal(`
    <div class="badge-card">
      <div class="badge-band"><span class="pass-slot" aria-hidden="true"></span>
        <div class="pass-row"><span class="brand"><span class="logo-word" role="img" aria-label="FYNDADZ"></span></span><span class="tag">Team pass</span></div></div>
      <div class="badge-body">
        ${avatar(e.full_name, 'xl')}
        <h3 id="modalTitle">${esc(e.full_name)}</h3>
        <p class="muted">${esc(e.job_title)}</p>
        ${e.department ? `<span class="badge accent pass-dept">${esc(e.department)}</span>` : ''}
        <div class="qr-box"><canvas id="qrCanvas" width="328" height="328"></canvas></div>
        <div class="code" style="font-size:14px">${esc(e.employee_code)}</div>
        ${canSeeEmail && e.email ? `<p class="muted" style="font-size:12.5px;margin-top:6px">${esc(e.email)}</p>` : ''}
        <div class="pass-foot"><span>FYNDADZ · Creative digital agency</span>${icon('spark')}</div>
      </div>
    </div>
    <div class="badge-actions" style="width:min(340px,100%);margin:14px auto 0">
      <button class="btn btn-primary" data-action="download-qr" data-code="${esc(e.employee_code)}">${icon('download')}Download QR</button>
      ${state.isAdmin ? `<button class="btn btn-ghost" data-action="edit-employee" data-id="${e.id}">${icon('edit')}Edit profile</button>` : `<button class="btn btn-ghost" data-action="close">Close</button>`}
    </div>
    <p class="modal-note" style="text-align:center">Scan to open this profile in the FYNDADZ Workspace.</p>`);
  const url = location.origin + location.pathname + '?employee=' + encodeURIComponent(e.employee_code);
  if (window.QRCode) QRCode.toCanvas($('#qrCanvas'), url, { width: 328, margin: 1, color: { dark: '#11131f', light: '#ffffff' } });
  else $('.qr-box').innerHTML = '<p class="muted" style="font-size:12.5px;padding:12px">QR code could not load. Check your internet connection and try again.</p>';
}

function downloadQr(code) {
  const c = $('#qrCanvas');
  if (!c) return;
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = code + '-QR.png';
  a.click();
}

async function createEmployee() {
  // Codes are unique across active *and* inactive employees, so ask for all of them.
  const { data: all } = await db.from('employees').select('employee_code');
  const code = nextEmployeeCode(all || state.employees);
  showModal(`<h3 class="modal-title" id="modalTitle">Add team member</h3><p class="modal-sub">They’ll get an email invitation to sign in.</p>
  <form id="newEmployeeForm">
    <div class="field-row">
      <div class="field"><label class="label" for="eName">Full name</label><input class="input" id="eName" name="full_name" required autofocus></div>
      <div class="field"><label class="label" for="eCode">Employee code</label><input class="input" id="eCode" name="employee_code" value="${code}" required style="font-family:ui-monospace,Menlo,monospace"></div>
      <div class="field"><label class="label" for="eMail">Work email</label><input class="input" id="eMail" name="email" type="email" required></div>
      <div class="field"><label class="label" for="eTitle">Job title</label><input class="input" id="eTitle" name="job_title" required placeholder="e.g. Video editor"></div>
    </div>
    <div class="field"><label class="label" for="eDept">Department</label><input class="input" id="eDept" name="department" value="FYNDADZ" required></div>
    <div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="close">Cancel</button><button class="btn btn-primary" type="submit">${icon('mail')}Create &amp; send invite</button></div>
  </form>`);
  $('#newEmployeeForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const payload = { employee_code: f.get('employee_code').trim().toUpperCase(), full_name: f.get('full_name').trim(), email: f.get('email').trim().toLowerCase(), job_title: f.get('job_title').trim(), department: f.get('department').trim(), is_active: true };
    const done = busy(ev.submitter, 'Creating…');
    const { data: employee, error } = await db.from('employees').insert(payload).select().single();
    if (error) { done(); toast(error.message.includes('duplicate') ? 'That employee code or email is already in use.' : error.message, 'error'); return; }
    const { data, error: inviteError } = await db.functions.invoke('fyndads-auth-admin', { body: { action: 'invite_employee', employee_id: employee.id, email: payload.email } });
    closeModal(); await loadData(); render();
    toast(inviteError ? 'Employee created, but the invite failed: ' + inviteError.message : (data?.message || 'Employee created and invited'), inviteError ? 'error' : '');
  });
}

function editEmployee(id) {
  const e = emp(id);
  if (!e) return;
  showModal(`<h3 class="modal-title" id="modalTitle">Edit profile</h3><p class="modal-sub">${esc(e.employee_code)}</p>
  <form id="employeeForm">
    <div class="field"><label class="label" for="eName">Full name</label><input class="input" id="eName" name="full_name" required value="${esc(e.full_name)}"></div>
    <div class="field-row">
      <div class="field"><label class="label" for="eMail">Work email</label><input class="input" id="eMail" name="email" type="email" value="${esc(e.email || '')}" required></div>
      <div class="field"><label class="label" for="eTitle">Job title</label><input class="input" id="eTitle" name="job_title" value="${esc(e.job_title)}" required></div>
    </div>
    <div class="field"><label class="label" for="eDept">Department</label><input class="input" id="eDept" name="department" value="${esc(e.department)}"></div>
    <div class="modal-actions" style="justify-content:space-between"><button type="button" id="inviteEmployee" class="btn btn-soft">${icon('mail')}Send sign-in invite</button><span style="display:flex;gap:8px"><button type="button" class="btn btn-ghost" data-action="close">Cancel</button><button class="btn btn-primary" type="submit">Save profile</button></span></div>
    <p class="modal-note">The invitation goes only to the email saved on this profile.</p>
  </form>`);
  const saveEmail = async () => {
    const nextEmail = new FormData($('#employeeForm')).get('email').trim().toLowerCase();
    // Changing the email unlinks the old sign-in account so the new address can claim this profile.
    return { nextEmail, user_id: nextEmail === (e.email || '').toLowerCase() ? e.user_id : null };
  };
  $('#employeeForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const { nextEmail, user_id } = await saveEmail();
    const done = busy(ev.submitter, 'Saving…');
    const { error } = await db.from('employees').update({ full_name: f.get('full_name').trim(), email: nextEmail, user_id, job_title: f.get('job_title').trim(), department: f.get('department').trim(), updated_at: new Date().toISOString() }).eq('id', id);
    if (error) { done(); toast(error.message, 'error'); return; }
    closeModal(); await loadData(); render();
    toast('Profile saved');
  });
  $('#inviteEmployee').addEventListener('click', async ev => {
    const { nextEmail, user_id } = await saveEmail();
    const done = busy(ev.currentTarget, 'Sending…');
    const { error: saveError } = await db.from('employees').update({ email: nextEmail, user_id }).eq('id', id);
    if (saveError) { done(); toast(saveError.message, 'error'); return; }
    const { data, error } = await db.functions.invoke('fyndads-auth-admin', { body: { action: 'invite_employee', employee_id: id, email: nextEmail } });
    done();
    if (error) { toast(error.message, 'error'); return; }
    toast(data?.message || 'Invitation sent');
  });
}

/* ---------- Reports ---------- */
function reportsPage() {
  const counts = countBy(state.tasks);
  const total = state.tasks.length;
  const rate = total ? Math.round(counts.completed / total * 100) : 0;
  const todays = todayRecords();
  const present = new Set(todays.map(a => a.employee_id));
  const late = state.tasks.filter(t => isOverdue(t)).length;
  const tone = { todo: 'grey', in_progress: 'blue', review: 'amber', completed: 'green' };
  const people = state.employees.map(e => {
    const ts = state.tasks.filter(t => t.assigned_to === e.id);
    return { e, open: ts.filter(t => t.status !== 'completed').length, done: ts.filter(t => t.status === 'completed').length, late: ts.filter(t => isOverdue(t)).length, total: ts.length };
  }).sort((a, b) => b.open - a.open);
  return `
  <div class="page-head"><div><h2>Reports</h2><p>A live snapshot of the team’s workload and attendance.</p></div><span class="date-pill">${icon('activity')}Updated ${state.loadedAt ? fmtTime(state.loadedAt) : 'now'}</span></div>
  <div class="stats">
    ${stat('Active employees', state.employees.length, 'In the directory', 'team')}
    ${stat('Total tasks', total, `${late} overdue`, 'tasks', 'blue')}
    ${stat('Completion rate', rate + '%', `${counts.completed} of ${total} completed`, 'check', 'green')}
    ${stat('Present today', present.size, `of ${state.employees.length} team members`, 'attendance', 'amber')}
  </div>
  <div class="grid-2">
    <section class="card"><div class="card-head"><h3>Task status</h3><span class="muted">${total} tasks</span></div><div class="card-body"><div class="bars">${STATUSES.map(s =>
      `<div class="bar-row"><span>${STATUS_LABEL[s]}</span><div class="progress ${tone[s]}"><span style="width:${total ? counts[s] / total * 100 : 0}%"></span></div><b>${counts[s]}</b></div>`).join('')}</div></div></section>
    <section class="card"><div class="card-head"><h3>Attendance today</h3><span class="muted">${present.size} / ${state.employees.length} present</span></div><div class="card-body">${state.employees.map(e => {
      const r = todays.filter(a => a.employee_id === e.id).sort((a, b) => new Date(a.check_in_at) - new Date(b.check_in_at));
      const open = r.find(a => !a.check_out_at);
      const last = r[r.length - 1];
      const badge = !r.length ? '<span class="badge">Not in</span>' : open ? `<span class="badge green">In · ${fmtTime(r[0].check_in_at)}</span>` : `<span class="badge">${fmtTime(r[0].check_in_at)}–${fmtTime(last.check_out_at)}</span>`;
      return `<div class="row">${avatar(e.full_name)}<div class="row-main"><strong>${esc(e.full_name)}</strong><small>${esc(e.job_title)}${r.length ? ' · ' + duration(workedMs(r)) : ''}</small></div>${badge}</div>`;
    }).join('') || emptyState('attendance', 'No team members yet')}</div></section>
  </div>
  <section class="card" style="margin-top:14px"><div class="card-head"><h3>Workload by person</h3><span class="muted">Open · overdue · done</span></div><div class="card-body">${people.map(({ e, open, done, late: l, total: n }) =>
    `<div class="row">${avatar(e.full_name)}<div class="row-main"><strong>${esc(e.full_name)}</strong><div class="progress green" style="margin-top:6px;max-width:320px"><span style="width:${n ? done / n * 100 : 0}%"></span></div></div><span class="badge s-in_progress">${open} open</span>${l ? `<span class="badge red">${l} overdue</span>` : ''}<span class="badge green">${done} done</span></div>`).join('') || emptyState('team', 'No team members yet')}</div></section>
  <div style="margin-top:14px">${updatesCard(8)}</div>`;
}

/* ---------- Quick actions ---------- */
function quickSheet() {
  if (!state.profile) return;
  const shift = openShift();
  const tiles = [];
  if (state.isAdmin) tiles.push(['new-task', 'plus', 'New task', 'Assign work to someone'], ['new-employee', 'team', 'Add employee', 'Invite a new team member']);
  if (!state.isAdmin || ownOpenTasks().length) tiles.push(['quick-update', 'activity', 'Post an update', 'Tell your manager how it’s going']);
  tiles.push(['punch', 'attendance', shift ? 'Check out' : 'Check in', shift ? 'Finish your workday' : 'Start your workday']);
  tiles.push(['person', 'qr', 'My ID card', 'Show your QR team pass', state.profile.id]);
  showModal(`<h3 class="modal-title" id="modalTitle">What would you like to do?</h3><p class="modal-sub">Quick actions, one tap away.</p>
    <div class="quick-grid">${tiles.map(([a, ic, t, sub, id]) => `<button class="quick-tile" data-action="${a}"${id ? ` data-id="${id}"` : ''}><span class="stat-icon">${icon(ic)}</span><strong>${t}</strong><small>${sub}</small></button>`).join('')}</div>`);
}

function pickTaskForUpdate() {
  const open = ownOpenTasks();
  if (!open.length) {
    showModal(`<h3 class="modal-title" id="modalTitle">Post an update</h3>${emptyState('check', 'No open tasks right now', 'When your manager assigns work, you can post updates on it here.')}<div class="modal-actions" style="justify-content:center"><button class="btn btn-ghost" data-action="close">Close</button></div>`);
    return;
  }
  if (open.length === 1) { updateTask(open[0].id); return; }
  showModal(`<h3 class="modal-title" id="modalTitle">Which task did you work on?</h3><p class="modal-sub">Pick one to post your update.</p>
    <div class="pick-list">${open.map(t => `<button class="pick p-${esc(t.priority || 'normal')}" data-action="update-task" data-id="${t.id}"><span class="pick-edge"></span><span class="row-main"><strong>${esc(t.title)}</strong><small>${STATUS_LABEL[t.status]}${t.due_at ? ' · ' + (isOverdue(t) ? 'Overdue · ' : 'Due ') + fmtDay(t.due_at) : ''}</small></span>${icon('arrow')}</button>`).join('')}</div>`);
}

// A short burst of brand-coloured confetti. Skipped when the device asks for less motion.
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.className = 'confetti'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c);
  const dpr = Math.min(window.devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
  c.width = W * dpr; c.height = H * dpr;
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const colors = ['#8a2be2', '#a85dff', '#d3b1ff', '#f59e0b', '#10b981', '#3b82f6', '#ec4899'];
  const bits = Array.from({ length: 150 }, () => ({
    x: W / 2 + (Math.random() - .5) * W * .3, y: H * .38 + (Math.random() - .5) * 40,
    vx: (Math.random() - .5) * 15, vy: -Math.random() * 14 - 5, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3,
    w: 6 + Math.random() * 6, h: 5 + Math.random() * 5, c: colors[Math.random() * colors.length | 0],
  }));
  const start = performance.now(), life = 2600;
  (function frame(now) {
    const age = now - start;
    g.clearRect(0, 0, W, H);
    for (const b of bits) {
      b.vy += .36; b.vx *= .99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.globalAlpha = Math.max(0, 1 - age / life); g.fillStyle = b.c; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); g.restore();
    }
    if (age < life) requestAnimationFrame(frame); else c.remove();
  })(start);
}

/* ---------- Account sheet ---------- */
function showAccount() {
  const p = state.profile;
  const isAdminEmail = (state.user?.email || '').toLowerCase() === ADMIN_EMAIL;
  showModal(`<div class="account">
    ${avatar(p?.full_name || state.user?.email, 'xl')}
    <h3 id="modalTitle">${esc(p?.full_name || 'Signed in')}</h3>
    <p class="muted">${esc(state.isAdmin ? 'Administrator' : p?.job_title || '')}${p ? ' · ' + esc(p.employee_code) : ''}</p>
    <p class="muted" style="font-size:12.5px">${esc(state.user?.email || '')}</p>
    <div class="account-list">
      <button data-action="theme">${icon(currentTheme() === 'dark' ? 'sun' : 'moon')}Appearance<span>${currentTheme() === 'dark' ? 'Dark' : 'Light'}</span></button>
      ${p ? `<button data-action="person" data-id="${p.id}">${icon('qr')}My ID card</button>` : ''}
      <button data-action="refresh">${icon('activity')}Refresh data<span>${state.loadedAt ? 'Updated ' + fmtTime(state.loadedAt) : ''}</span></button>
      ${isAdminEmail && !state.isAdmin ? `<button data-action="activate-admin">${icon('shield')}Activate admin access</button>` : ''}
      <button class="danger" data-action="signout">${icon('logout')}Sign out</button>
    </div></div>`);
}
$('#userChip').addEventListener('click', showAccount);

/* ---------- Events (delegated, so re-rendered content keeps working) ---------- */
document.addEventListener('click', e => {
  const nav = e.target.closest('[data-nav]');
  if (nav) { e.preventDefault(); closeModal(); go(nav.dataset.nav); return; }
  if (e.target.closest('.theme-toggle')) { toggleTheme(); return; }
  const a = e.target.closest('[data-action]');
  if (!a) return;
  const { action, id } = a.dataset;
  switch (action) {
    case 'task': showTask(id); break;
    case 'new-task': taskForm(); break;
    case 'edit-task': taskForm(state.tasks.find(t => t.id === id)); break;
    case 'update-task': updateTask(id); break;
    case 'set-status': setTaskStatus(id, a.dataset.status, a); break;
    case 'task-view':
      state.taskView = a.dataset.view; localStorage.setItem('fw-task-view', state.taskView);
      if (state.taskView === 'board') state.taskStatus = 'all';
      render(); break;
    case 'task-status': state.taskStatus = a.dataset.status; $('#taskArea').innerHTML = taskArea(); $('#taskChips').innerHTML = statusChips(); break;
    case 'person': showEmployee(id); break;
    case 'edit-employee': editEmployee(id); break;
    case 'new-employee': createEmployee(); break;
    case 'download-qr': downloadQr(a.dataset.code); break;
    case 'punch':
      if (a.closest('#modal')) { closeModal(); toast('Getting your location…'); punchAttendance(null); }
      else punchAttendance(a);
      break;
    case 'quick': quickSheet(); break;
    case 'cal-prev': case 'cal-next': {
      const c = state.calMonth || curMonth(), step = a.dataset.action === 'cal-next' ? 1 : -1;
      const n = c.m + step; state.calMonth = { y: c.y + (n > 12 ? 1 : n < 1 ? -1 : 0), m: ((n + 11) % 12) + 1 };
      $('#calArea').innerHTML = calendarCard(); break;
    }
    case 'quick-update': pickTaskForUpdate(); break;
    case 'quick-status': setTaskStatus(id, a.dataset.status, a, { reopen: false }); break;
    case 'dismiss-welcome': remember(welcomeKey()); $('.welcome')?.remove(); break;
    case 'clear-task-filter': state.taskQuery = ''; state.taskStatus = 'all'; render(); break;
    case 'clear-team-filter': state.teamQuery = ''; render(); break;
    case 'theme': toggleTheme(); showAccount(); break;
    case 'refresh': closeModal(); state.bootedFor ? refresh() : boot(); break;
    case 'activate-admin': closeModal(); activateAdmin(); break;
    case 'signout': signOut(); break;
    case 'close': closeModal(); break;
  }
});

document.addEventListener('input', e => {
  const m = e.target.dataset?.model;
  if (m === 'taskQuery') { state.taskQuery = e.target.value; $('#taskArea').innerHTML = taskArea(); if (state.taskView === 'list') $('#taskChips').innerHTML = statusChips(); }
  if (m === 'teamQuery') { state.teamQuery = e.target.value; $('#peopleArea').innerHTML = peopleArea(); }
});
document.addEventListener('change', e => {
  const m = e.target.dataset?.model;
  if (m === 'taskAssignee') { state.taskAssignee = e.target.value; $('#taskArea').innerHTML = taskArea(); if (state.taskView === 'list') $('#taskChips').innerHTML = statusChips(); }
  if (m === 'attEmployee') {
    state.attEmployee = e.target.value; $('#attArea').innerHTML = attendanceTable();
    if (e.target.value !== 'all' && $('#calArea')) { state.calEmp = e.target.value; $('#calArea').innerHTML = calendarCard(); }
  }
  if (m === 'calEmp') { state.calEmp = e.target.value; $('#calArea').innerHTML = calendarCard(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeModal();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-action]')) { e.preventDefault(); e.target.click(); }
});
$('#closeModal').addEventListener('click', closeModal);
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

// Quietly refresh when the app comes back to the foreground after a while.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.bootedFor && state.loadedAt && Date.now() - state.loadedAt > 60000) refresh({ quiet: true });
});

db.auth.onAuthStateChange((event, session) => {
  state.session = session; state.user = session?.user || null;
  if (event === 'SIGNED_OUT') { state.bootedFor = null; showAuth(); return; }
  // Token refreshes keep the current screen; only a new sign-in reloads the workspace.
  if (event === 'SIGNED_IN' && session && session.user.id !== state.bootedFor) setTimeout(boot, 0);
});

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
boot();
