/* FYNDADZ Workspace — pure helpers (no DOM, no network). Browser: window.FW · Node: require() */
(function (root) {
  const TZ = 'Asia/Kolkata';
  const STATUSES = ['todo', 'in_progress', 'review', 'completed'];

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const initials = name => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return parts.length ? parts.slice(0, 2).map(p => p[0]).join('').toUpperCase() : 'F';
  };

  const dayKey = d => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });

  const istHour = d => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: TZ }).format(new Date(d)));

  const greeting = (d = new Date()) => {
    const h = istHour(d);
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  };

  // Next code after the highest one, keeping its letters (FBG027 -> FBG028). FBG when there are none.
  const nextEmployeeCode = employees => {
    let best = { n: 0, prefix: 'FBG' };
    for (const e of employees || []) {
      const m = String(e?.employee_code || '').trim().match(/^([A-Za-z]*)\D*(\d+)$/);
      if (m && Number(m[2]) > best.n) best = { n: Number(m[2]), prefix: (m[1] || 'FBG').toUpperCase() };
    }
    return best.prefix + String(best.n + 1).padStart(3, '0');
  };

  const isOverdue = (task, now = new Date()) =>
    !!task && task.status !== 'completed' && !!task.due_at && new Date(task.due_at) < new Date(now);

  const duration = ms => {
    const mins = Math.max(0, Math.floor((ms || 0) / 60000));
    const h = Math.floor(mins / 60), m = mins % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
  };

  const filterTasks = (tasks, { status = 'all', q = '', employees = [] } = {}) => {
    const needle = String(q || '').trim().toLowerCase();
    return (tasks || []).filter(t => {
      if (status && status !== 'all' && t.status !== status) return false;
      if (!needle) return true;
      const who = employees.find(e => e.id === t.assigned_to)?.full_name || '';
      return [t.title, t.description, who].join(' ').toLowerCase().includes(needle);
    });
  };

  const countBy = tasks => {
    const out = Object.fromEntries(STATUSES.map(s => [s, 0]));
    (tasks || []).forEach(t => { if (t.status in out) out[t.status]++; });
    return out;
  };

  const ago = (d, now = new Date()) => {
    const s = Math.round((new Date(now) - new Date(d)) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    if (s < 7 * 86400) return Math.floor(s / 86400) + 'd ago';
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }).format(new Date(d));
  };

  const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
  const sortTasks = (tasks, now = new Date()) => [...(tasks || [])].sort((a, b) =>
    (isOverdue(b, now) - isOverdue(a, now)) ||
    ((PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2)) ||
    ((a.due_at ? new Date(a.due_at) : Infinity) - (b.due_at ? new Date(b.due_at) : Infinity)) ||
    (new Date(b.created_at || 0) - new Date(a.created_at || 0)));

  // Minutes since midnight, India time (9:30 am -> 570).
  const istMinutes = d => {
    const p = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ }).formatToParts(new Date(d));
    return Number(p.find(x => x.type === 'hour').value) * 60 + Number(p.find(x => x.type === 'minute').value);
  };

  // One person's month as Monday-first weeks. Work starts at 9:30 am (later = late); Sunday is the weekly off.
  // status: present | late | absent | off | today (no check-in yet) | future | before (before they joined)
  const monthCalendar = (records, { year, month, todayKey, joinedKey = null, lateAfter = 570, now = new Date() }) => {
    const byDay = {};
    for (const r of records || []) (byDay[dayKey(r.check_in_at)] ||= []).push(r);
    const keyOf = t => new Date(t).toISOString().slice(0, 10);
    const first = Date.UTC(year, month - 1, 1), last = Date.UTC(year, month, 0);
    const start = first - ((new Date(first).getUTCDay() + 6) % 7) * 864e5;
    const end = last + ((7 - new Date(last).getUTCDay()) % 7) * 864e5;
    const summary = { present: 0, late: 0, absent: 0, workedMs: 0, missedOut: 0 };
    const weeks = [];
    for (let t = start; t <= end; t += 864e5) {
      const key = keyOf(t), dow = new Date(t).getUTCDay(), inMonth = t >= first && t <= last;
      const recs = (byDay[key] || []).slice().sort((a, b) => new Date(a.check_in_at) - new Date(b.check_in_at));
      const firstIn = recs[0]?.check_in_at || null;
      const missedOut = key < todayKey && recs.some(r => !r.check_out_at);
      const ms = recs.reduce((sum, r) => sum + (r.check_out_at ? new Date(r.check_out_at) - new Date(r.check_in_at)
        : key === todayKey ? Math.max(0, new Date(now) - new Date(r.check_in_at)) : 0), 0);
      let status;
      if (key > todayKey) status = 'future';
      else if (recs.length) status = dow !== 0 && istMinutes(firstIn) > lateAfter ? 'late' : 'present';
      else if (joinedKey && key < joinedKey) status = 'before';
      else if (dow === 0) status = 'off';
      else status = key === todayKey ? 'today' : 'absent';
      if (inMonth && status !== 'future') {
        if (status === 'present' || status === 'late') summary.present++;
        if (status === 'late') summary.late++;
        if (status === 'absent') summary.absent++;
        if (missedOut) summary.missedOut++;
        summary.workedMs += ms;
      }
      if (!weeks.length || weeks.at(-1).length === 7) weeks.push([]);
      weeks.at(-1).push({ key, day: new Date(t).getUTCDate(), inMonth, status, firstIn, ms, missedOut });
    }
    return { weeks, summary };
  };

  const FW = { TZ, STATUSES, esc, initials, dayKey, greeting, nextEmployeeCode, isOverdue, duration, filterTasks, countBy, ago, sortTasks, istMinutes, monthCalendar };
  if (typeof module !== 'undefined' && module.exports) module.exports = FW;
  else root.FW = FW;
})(typeof window !== 'undefined' ? window : globalThis);
