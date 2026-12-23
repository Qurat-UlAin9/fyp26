// src/utils/insights.js
//
// Pure functions that turn the app's own data (tasks, habits, focus sessions, mood logs and screening
// results) into the numbers shown on the My Insights screen. No React, no network, easy to test.

const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shift = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return isoOf(new Date(y, m - 1, d + n));
};
const localDay = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? isoOf(d) : null;
};
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (v, p = 0) => (v === null || v === undefined ? null : Math.round(v * 10 ** p) / 10 ** p);

// 1 (very low) .. 5 (great)
export const MOOD_SCORE = {
  Happy: 5, Excited: 5, Calm: 4, Neutral: 3, Anxious: 2, Sad: 2, Frustrated: 2, Overwhelmed: 1, Angry: 1,
};
export const moodWord = (v) => {
  if (v === null || v === undefined) return '–';
  if (v >= 4.5) return 'Great';
  if (v >= 3.5) return 'Good';
  if (v >= 2.5) return 'Okay';
  if (v >= 1.5) return 'Low';
  return 'Very low';
};

export function windowDays(days, today) {
  return Array.from({ length: days }, (_, i) => shift(today, i - (days - 1)));
}

function taskStats(tasks, days) {
  const set = new Set(days);
  const first = days[0];
  // a task belongs to the window by its due date (or, without one, the day it was created)
  const inWindow = tasks.filter((t) => {
    if (t.status === 'Cancelled') return false;
    const day = localDay(t.dueDate || t.due_date) || localDay(t.created_at) || localDay(t.completedAt);
    return day && set.has(day);
  });
  const completed = inWindow.filter((t) => t.status === 'Completed');
  const onTime = completed.filter((t) => {
    const due = t.dueDate || t.due_date;
    const done = t.completedAt || t.completed_at;
    return !due || !done || new Date(done) <= new Date(due);
  });
  const perDay = days.map((iso) => ({
    iso,
    value: tasks.filter((t) => t.status === 'Completed' && localDay(t.completedAt || t.completed_at) === iso).length,
  }));
  return {
    total: inWindow.length,
    completed: completed.length,
    rate: inWindow.length ? Math.round((completed.length / inWindow.length) * 100) : null,
    onTimeRate: completed.length ? Math.round((onTime.length / completed.length) * 100) : null,
    perDay,
    firstDay: first,
  };
}

function focusStats(sessions, days) {
  const set = new Set(days);
  const mine = sessions.filter((s) => set.has(s.isoKey));
  const minutesOf = (s) => s.actualMinutes || (s.completed ? s.plannedMinutes : 0) || 0;
  const perDay = days.map((iso) => ({
    iso,
    value: mine.filter((s) => s.isoKey === iso).reduce((n, s) => n + minutesOf(s), 0),
  }));
  const total = perDay.reduce((n, d) => n + d.value, 0);
  const real = mine.filter((s) => minutesOf(s) > 0);
  const moods = mine.filter((s) => Number.isFinite(Number(s.moodBefore)) && Number.isFinite(Number(s.moodAfter)));
  return {
    minutes: total,
    sessions: real.length,
    avgMinutes: real.length ? Math.round(total / real.length) : null,
    perDay,
    moodShift: moods.length >= 3 ? round(avg(moods.map((s) => Number(s.moodAfter) - Number(s.moodBefore))), 1) : null,
  };
}

function habitStats(habits, days) {
  const active = habits.filter((h) => h.active !== false);
  const perHabit = active.map((h) => {
    let done = 0;
    let total = 0;
    days.forEach((iso) => {
      const e = h.history?.[iso];
      if (e) {
        done += e.done || 0;
        total += e.total || 0;
      }
    });
    return { id: h.id, name: h.name || h.title, done, total, rate: total ? Math.round((done / total) * 100) : null, streak: h.streak || 0 };
  });
  const perDay = days.map((iso) => {
    let done = 0;
    let total = 0;
    active.forEach((h) => {
      const e = h.history?.[iso];
      if (e) {
        done += e.done || 0;
        total += e.total || 0;
      }
    });
    return { iso, value: total ? Math.round((done / total) * 100) : null };
  });
  const done = perHabit.reduce((n, h) => n + h.done, 0);
  const total = perHabit.reduce((n, h) => n + h.total, 0);
  return {
    rate: total ? Math.round((done / total) * 100) : null,
    perHabit: perHabit.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1)),
    perDay,
    bestStreak: active.reduce((m, h) => Math.max(m, h.streak || 0), 0),
    // history only starts when the app began recording it, so say how many days it really covers
    daysTracked: perDay.filter((d) => d.value !== null).length,
  };
}

function moodStats(logs, days) {
  const set = new Set(days);
  const rows = logs
    .map((l) => ({ iso: localDay(l.logged_at || l.created_at), mood: l.mood, score: Number(l.mood_score) || MOOD_SCORE[l.mood] }))
    .filter((r) => r.iso && set.has(r.iso) && Number.isFinite(r.score));
  const perDay = days.map((iso) => {
    const v = avg(rows.filter((r) => r.iso === iso).map((r) => r.score));
    return { iso, value: v === null ? null : round(v, 1) };
  });
  const dist = {};
  rows.forEach((r) => {
    dist[r.mood] = (dist[r.mood] || 0) + 1;
  });
  const half = Math.floor(days.length / 2);
  const early = avg(rows.filter((r) => days.indexOf(r.iso) < half).map((r) => r.score));
  const late = avg(rows.filter((r) => days.indexOf(r.iso) >= half).map((r) => r.score));
  return {
    count: rows.length,
    avg: round(avg(rows.map((r) => r.score)), 1),
    perDay,
    distribution: Object.entries(dist).sort((a, b) => b[1] - a[1]),
    trend: early !== null && late !== null && rows.length >= 4 ? round(late - early, 1) : null,
    rows,
  };
}

export function screeningSeries(adhdHistory = [], efHistory = []) {
  const adhd = adhdHistory
    .map((a) => ({ iso: localDay(a.created_at), value: Math.round(Number(a.percentage)) }))
    .filter((p) => p.iso && Number.isFinite(p.value))
    .reverse();
  const ef = efHistory
    .map((e) => {
      const vals = Object.values(e.dimension_scores || {}).map((d) => Number(d?.normalized0to100)).filter(Number.isFinite);
      return { iso: localDay(e.created_at), value: vals.length ? Math.round(avg(vals)) : null };
    })
    .filter((p) => p.iso && p.value !== null)
    .reverse();
  return { adhd, ef };
}

function insightsFrom(r) {
  const out = [];
  if (r.tasks.rate !== null && r.prev.tasksRate !== null) {
    const d = r.tasks.rate - r.prev.tasksRate;
    if (Math.abs(d) >= 5)
      out.push({ tone: d > 0 ? 'positive' : 'attention', text: `Task completion is ${d > 0 ? 'up' : 'down'} ${Math.abs(d)} points compared with the previous period.` });
  }
  if (r.focus.minutes > 0 && r.prev.focusMinutes > 0) {
    const d = Math.round(((r.focus.minutes - r.prev.focusMinutes) / r.prev.focusMinutes) * 100);
    if (Math.abs(d) >= 15)
      out.push({ tone: d > 0 ? 'positive' : 'info', text: `You focused ${Math.abs(d)}% ${d > 0 ? 'more' : 'less'} than in the previous period.` });
  }
  // mood on days with and without a focus session
  const focusDays = new Set(r.focus.perDay.filter((d) => d.value > 0).map((d) => d.iso));
  const withF = r.mood.rows.filter((x) => focusDays.has(x.iso)).map((x) => x.score);
  const withoutF = r.mood.rows.filter((x) => !focusDays.has(x.iso)).map((x) => x.score);
  if (withF.length >= 3 && withoutF.length >= 3) {
    const d = round(avg(withF) - avg(withoutF), 1);
    if (Math.abs(d) >= 0.4)
      out.push({ tone: 'info', text: `Your mood was ${Math.abs(d)} ${d > 0 ? 'higher' : 'lower'} on days you did a focus session. This is a pattern, not proof of cause.` });
  }
  if (r.focus.moodShift !== null && Math.abs(r.focus.moodShift) >= 0.3)
    out.push({ tone: r.focus.moodShift > 0 ? 'positive' : 'attention', text: `On average your mood was ${Math.abs(r.focus.moodShift)} ${r.focus.moodShift > 0 ? 'higher' : 'lower'} after a focus session than before.` });
  if (r.mood.trend !== null && Math.abs(r.mood.trend) >= 0.4)
    out.push({ tone: r.mood.trend > 0 ? 'positive' : 'attention', text: `Your mood has been ${r.mood.trend > 0 ? 'improving' : 'dipping'} over this period.` });
  if (r.habits.bestStreak >= 3) out.push({ tone: 'positive', text: `Your longest running habit streak is ${r.habits.bestStreak} days.` });
  if (r.habits.rate !== null && r.habits.perHabit.length > 1) {
    const worst = r.habits.perHabit.filter((h) => h.rate !== null).slice(-1)[0];
    if (worst && worst.rate < 50) out.push({ tone: 'info', text: `"${worst.name}" is the habit that slips most (${worst.rate}%). Try a smaller version or a different time.` });
  }
  return out.slice(0, 4);
}

export function buildReport({ tasks = [], habits = [], focusSessions = [], moodLogs = [], days = 7, today }) {
  const win = windowDays(days, today);
  const prevWin = windowDays(days, shift(today, -days));
  const tasksR = taskStats(tasks, win);
  const focusR = focusStats(focusSessions, win);
  const habitsR = habitStats(habits, win);
  const moodR = moodStats(moodLogs, win);
  const prev = {
    tasksRate: taskStats(tasks, prevWin).rate,
    focusMinutes: focusStats(focusSessions, prevWin).minutes,
  };
  const report = { days: win, tasks: tasksR, focus: focusR, habits: habitsR, mood: moodR, prev };
  report.insights = insightsFrom(report);
  report.hasData = tasksR.total + focusR.sessions + moodR.count > 0 || habitsR.daysTracked > 0;
  return report;
}
