import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { AppState } from 'react-native';
import { scheduleStepReminders, cancelStepReminders } from '../utils/reminders';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getSession,
  getProfile,
  updateProfile as apiUpdateProfile,
  getADHDProfile,
  updateADHDProfile as apiUpdateADHDProfile,
  getPreferences,
  updatePreferences as apiUpdatePreferences,
  getTasks,
  createTask as apiCreateTask,
  updateTask as apiUpdateTask,
  deleteTask as apiDeleteTask,
  getHabits,
  createHabit as apiCreateHabit,
  updateHabit as apiUpdateHabit,
  deleteHabit as apiDeleteHabit,
  getFocusSessions,
  createFocusSession as apiCreateFocusSession,
  updateFocusSession as apiUpdateFocusSession,
  deleteFocusSession as apiDeleteFocusSession,
  getStatisticsSummary,
  createMoodLog as apiCreateMoodLog,
  getMoodLogs as apiGetMoodLogs,
  getLatestADHDAssessment,
  getLatestEFAssessment,
  rescheduleMissedSteps as apiRescheduleMissedSteps,
  clearAssessmentCache,
} from '../services/api';

const APP_DATA_KEY = 'adhd_app_data_v2';

// Local calendar date (YYYY-MM-DD). toISOString() is UTC, which is the wrong day for the user
// for several hours every night (for example 00:00-05:00 in Pakistan).
const toLocalISO = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const todayISO = () => toLocalISO(new Date());

// Shift a YYYY-MM-DD string by n days (local calendar, DST safe)
const shiftISO = (iso, n) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return toLocalISO(new Date(y, (m || 1) - 1, (d || 1) + n));
};

export { toLocalISO, todayISO, shiftISO };

const HISTORY_DAYS = 45;

// history = { 'YYYY-MM-DD': { done, total } }. A day counts when every slot of the habit was ticked.
const dayComplete = (entry) => Boolean(entry && entry.total > 0 && entry.done >= entry.total);

// Consecutive complete days ending today. Today not being finished yet does not break the streak.
function streakFromHistory(history, today) {
  let cursor = dayComplete(history?.[today]) ? today : shiftISO(today, -1);
  let n = 0;
  while (dayComplete(history?.[cursor]) && n < 400) {
    n += 1;
    cursor = shiftISO(cursor, -1);
  }
  return n;
}

function trimHistory(history) {
  const keys = Object.keys(history || {}).sort();
  const keep = keys.slice(-HISTORY_DAYS);
  const out = {};
  keep.forEach((k) => {
    out[k] = history[k];
  });
  return out;
}

// "07:30" -> 7.5, anything else -> null
const parseClock = (value) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h > 23 || min > 59 ? null : h + min / 60;
};

// A step is "missed" once it should have ended a while ago and is still not done.
// Keep in sync with isMissedStep in backend/services/ai/scheduleCore.js.
const MISSED_GRACE_HOURS = 2;
const isStepMissed = (step, today, nowHour) => {
  if (!step || step.done || !step.scheduledDate) return false;
  if (step.scheduledDate < today) return true;
  if (step.scheduledDate > today) return false;
  const h = Number(step.scheduledHour);
  if (!Number.isFinite(h)) return false;
  return h + (Number(step.durationMins) || 30) / 60 + MISSED_GRACE_HOURS <= nowHour;
};

const THEME_TO_COLOR_IDX = {
  coral: 0,
  sky: 5,
  mint: 3,
  lavender: 9,
  teal: 1,
};

const HABIT_COLOR_TO_IDX = {
  coral: 0,
  blue: 5,
  green: 3,
  purple: 9,
  teal: 1,
};

const SLOT_TO_HOUR = { Morning: 7, Noon: 12, Evening: 18, Night: 21 };
const SLOT_DURATION_MINS = 10; // a habit check-in is short; a habit can set its own durationMins

const TASK_ARCHIVE_DAYS = 10;
const FOCUS_ARCHIVE_DAYS = 30;

const defaultProfile = {
  name: 'Friend',
  email: '',
  username: '',
  avatarEmoji: '🧠',
  avatarUrl: null,
  bio: '',
  dateOfBirth: null,
  gender: null,
  occupation: '',
  country: '',
  city: '',
  timezone: 'UTC',
  onboardingCompleted: false,
  adhdScreening: 'Not completed yet',
  mood: 'Calm',
  adhdProfile: {},
  preferences: {},
};

const defaultHabitStats = {
  streakDays: 0,
  dailyTarget: 0,
  todayDone: 0,
  habitCount: 0,
  habitsDone: 0,
  weekDays: [],
  weekRate: 0,
  bestHabitName: null,
};

const AppDataContext = createContext(null);

function safeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function safeDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getDateParts(value) {
  const date = safeDate(value);
  if (!date) return { date: todayISO(), hour: 9, minute: 0 };
  return {
    date: toLocalISO(date),
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

function daysSince(isoString) {
  if (!isoString) return Infinity;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return Infinity;
  return (Date.now() - d.getTime()) / 86400000;
}

function normalizeTask(task) {
  if (!task) return null;

  const startDate = safeDate(task.start_date);
  const dueDate = safeDate(task.due_date);
  const startParts = getDateParts(task.start_date);
  const dueParts = getDateParts(task.due_date);

  const metadata =
    task.metadata && typeof task.metadata === 'object' ? task.metadata : {};

  const subtasks = Array.isArray(task.subtasks)
    ? task.subtasks
    : Array.isArray(metadata.subtasks)
      ? metadata.subtasks
      : [];

  return {
    ...task,
    id: task.id,
    title: task.title || '',
    description: task.description || '',
    notes: task.notes || '',
    status: task.status || 'Pending',
    priority: task.priority || 'Medium',
    difficulty: task.difficulty || 'Medium',
    start_date: task.start_date || null,
    due_date: task.due_date || null,
    completed_at: task.completed_at || null,
    reminder_at: task.reminder_at || null,
    startDate: task.start_date || null,
    dueDate: task.due_date || null,
    completedAt: task.completed_at || null,
    reminderAt: task.reminder_at || null,
    repeatType: task.repeat_type || 'None',
    estimatedMinutes:
      task.estimated_minutes != null ? safeNumber(task.estimated_minutes) : 0,
    actualMinutes:
      task.actual_minutes != null ? safeNumber(task.actual_minutes) : 0,
    progress: task.progress != null ? safeNumber(task.progress) : 0,
    energyRequired: task.energy_required || 'Variable',
    createdByAI: Boolean(task.created_by_ai),
    createdSource: task.created_source || 'User',
    aiReason: task.ai_reason || null,
    metadata,
    startHour: startDate ? startParts.hour : safeNumber(task.startHour, 9),
    startMin: startDate ? startParts.minute : safeNumber(task.startMin, 0),
    endHour: dueDate ? dueParts.hour : safeNumber(task.endHour, 11),
    themeId: metadata.themeId || task.themeId || 'coral',
    category: metadata.category || null,
    subject: metadata.subject || null,
    subtasks,
  };
}

function taskToApiPayload(task) {
  const metadata = { ...(task?.metadata || {}) };

  if (task?.themeId !== undefined) metadata.themeId = task.themeId;
  if (task?.subtasks !== undefined) {
    metadata.subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
  }
  if (task?.category !== undefined) metadata.category = task.category;
  if (task?.subject !== undefined) metadata.subject = task.subject;

  return {
    parent_task_id: task?.parent_task_id ?? task?.parentTaskId ?? null,
    title: task?.title ?? '',
    description: task?.description ?? null,
    notes: task?.notes ?? null,
    status: task?.status ?? 'Pending',
    priority: task?.priority ?? 'Medium',
    difficulty: task?.difficulty ?? 'Medium',
    start_date: task?.start_date ?? task?.startDate ?? null,
    due_date: task?.due_date ?? task?.dueDate ?? null,
    completed_at: task?.completed_at ?? task?.completedAt ?? null,
    reminder_at: task?.reminder_at ?? task?.reminderAt ?? null,
    repeat_type: task?.repeat_type ?? task?.repeatType ?? 'None',
    estimated_minutes:
      task?.estimated_minutes ?? task?.estimatedMinutes ?? null,
    actual_minutes: task?.actual_minutes ?? task?.actualMinutes ?? 0,
    progress: task?.progress ?? 0,
    energy_required: task?.energy_required ?? task?.energyRequired ?? 'Variable',
    created_by_ai: task?.created_by_ai ?? task?.createdByAI ?? false,
    created_source: task?.created_source ?? task?.createdSource ?? 'User',
    ai_reason: task?.ai_reason ?? task?.aiReason ?? null,
    metadata,
  };
}

function normalizeHabit(habit) {
  if (!habit) return null;
  const metadata =
    habit.metadata && typeof habit.metadata === 'object' ? habit.metadata : {};
  const timeSlots = Array.isArray(metadata.timeSlots)
    ? metadata.timeSlots
    : Array.isArray(habit.timeSlots)
      ? habit.timeSlots
      : ['Morning'];
  const completions = Array.isArray(metadata.completions)
    ? metadata.completions
    : Array.isArray(habit.completions)
      ? habit.completions
      : [];
  const gradient = Array.isArray(metadata.gradient)
    ? metadata.gradient
    : Array.isArray(habit.gradient)
      ? habit.gradient
      : [];

  // New day: archive yesterday's ticks into history and start with a clean row
  const today = todayISO();
  const stamp =
    metadata.completionsDate ||
    (habit.updated_at && safeDate(habit.updated_at) ? toLocalISO(safeDate(habit.updated_at)) : today);
  const history = { ...(metadata.history && typeof metadata.history === 'object' ? metadata.history : {}) };
  let todaysCompletions = completions;
  if (stamp !== today) {
    if (!history[stamp] && timeSlots.length) {
      history[stamp] = { done: completions.filter(Boolean).length, total: timeSlots.length };
    }
    todaysCompletions = [];
  }
  history[today] = { done: todaysCompletions.filter(Boolean).length, total: timeSlots.length };
  const trimmed = trimHistory(history);
  const legacyOk =
    !Object.keys(metadata.history || {}).length &&
    metadata.lastCompletionDate &&
    metadata.lastCompletionDate >= shiftISO(today, -1);
  const derivedStreak = streakFromHistory(trimmed, today);
  const streak = derivedStreak || (legacyOk ? Number(metadata.streak) || 0 : 0);

  return {
    ...habit,
    id: habit.id,
    title: habit.title || habit.name || '',
    name: habit.name || habit.title || '',
    description: habit.description || '',
    frequency: habit.frequency || 'Daily',
    goal_value: habit.goal_value ?? habit.goalValue ?? 1,
    goalValue: habit.goal_value ?? habit.goalValue ?? 1,
    unit: habit.unit || 'times',
    reminder_time: habit.reminder_time ?? habit.reminderTime ?? null,
    reminderTime: habit.reminder_time ?? habit.reminderTime ?? null,
    active: habit.active !== undefined ? Boolean(habit.active) : true,
    color: habit.color || 'blue',
    icon: habit.icon || '✓',
    createdByAI: Boolean(habit.created_by_ai ?? habit.createdByAI),
    metadata: { ...metadata, completions: todaysCompletions, completionsDate: today, history: trimmed },
    timeSlots,
    completions: todaysCompletions,
    gradient,
    targetDays: metadata.targetDays ?? null,
    streak,
    history: trimmed,
    // optional exact time per slot ({ Morning: '07:30' }) and minutes per check-in
    slotTimes:
      metadata.slotTimes && typeof metadata.slotTimes === 'object' ? metadata.slotTimes : {},
    durationMins: Number(metadata.durationMins) > 0 ? Number(metadata.durationMins) : null,
  };
}

function habitToApiPayload(habit) {
  const metadata = { ...(habit?.metadata || {}) };
  if (habit?.timeSlots !== undefined) {
    metadata.timeSlots = Array.isArray(habit.timeSlots) ? habit.timeSlots : [];
  }
  if (habit?.completions !== undefined) {
    metadata.completions = Array.isArray(habit.completions)
      ? habit.completions
      : [];
  }
  if (habit?.gradient !== undefined) {
    metadata.gradient = Array.isArray(habit.gradient) ? habit.gradient : [];
  }
  if (habit?.slotTimes && typeof habit.slotTimes === 'object') {
    metadata.slotTimes = habit.slotTimes;
  }
  if (Number(habit?.durationMins) > 0) {
    metadata.durationMins = Number(habit.durationMins);
  }

  return {
    parent_habit_id: habit?.parent_habit_id ?? habit?.parentHabitId ?? null,
    title: habit?.title ?? habit?.name ?? '',
    description: habit?.description ?? null,
    frequency: habit?.frequency ?? 'Daily',
    goal_value: habit?.goal_value ?? habit?.goalValue ?? 1,
    unit: habit?.unit ?? 'times',
    reminder_time: habit?.reminder_time ?? habit?.reminderTime ?? null,
    active: habit?.active !== undefined ? Boolean(habit.active) : true,
    color: habit?.color ?? 'blue',
    icon: habit?.icon ?? '✓',
    created_by_ai: habit?.created_by_ai ?? habit?.createdByAI ?? false,
    metadata,
  };
}

function normalizeFocusSession(session) {
  if (!session) return null;
  const metadata =
    session.metadata && typeof session.metadata === 'object'
      ? session.metadata
      : {};
  const startedAt = safeDate(session.started_at);
  const startParts = getDateParts(session.started_at);
  const plannedMinutes =
    session.planned_minutes != null
      ? safeNumber(session.planned_minutes, 25)
      : 25;
  const actualMinutes =
    session.actual_minutes != null ? safeNumber(session.actual_minutes, 0) : 0;

  return {
    ...session,
    id: session.id,
    taskId: session.task_id ?? null,
    taskTitle: metadata.taskTitle || session.session_name || 'Focus Session',
    sessionName: session.session_name || 'Focus Session',
    sessionType: session.session_type || 'Focus',
    plannedMinutes,
    actualMinutes,
    startedAt: session.started_at || null,
    endedAt: session.ended_at || null,
    status: session.status || 'Pending',
    completed: Boolean(session.completed),
    quality: session.quality ?? null,
    distractionCount: safeNumber(session.distraction_count, 0),
    pauseCount: safeNumber(session.pause_count, 0),
    resumeCount: safeNumber(session.resume_count, 0),
    aiInterventionCount: safeNumber(session.ai_intervention_count, 0),
    moodBefore: session.mood_before ?? null,
    moodAfter: session.mood_after ?? null,
    energyBefore: session.energy_before ?? null,
    energyAfter: session.energy_after ?? null,
    userRating: session.user_rating ?? null,
    notes: session.notes || '',
    metadata,
    isoKey: startedAt ? toLocalISO(startedAt) : todayISO(),
    startHour: startedAt ? startParts.hour : 9,
    startMin: startedAt ? startParts.minute : 0,
    durationMins: actualMinutes > 0 ? actualMinutes : plannedMinutes,
  };
}

function focusSessionToApiPayload(session) {
  const metadata = { ...(session?.metadata || {}) };
  if (session?.taskTitle) metadata.taskTitle = session.taskTitle;

  return {
    task_id: session?.task_id ?? session?.taskId ?? null,
    session_name:
      session?.session_name ?? session?.sessionName ?? 'Focus Session',
    session_type: session?.session_type ?? session?.sessionType ?? 'Focus',
    planned_minutes: session?.planned_minutes ?? session?.plannedMinutes ?? 25,
    actual_minutes: session?.actual_minutes ?? session?.actualMinutes ?? 0,
    started_at: session?.started_at ?? session?.startedAt ?? null,
    ended_at: session?.ended_at ?? session?.endedAt ?? null,
    status: session?.status ?? 'Pending',
    quality: session?.quality ?? null,
    distraction_count:
      session?.distraction_count ?? session?.distractionCount ?? 0,
    pause_count: session?.pause_count ?? session?.pauseCount ?? 0,
    resume_count: session?.resume_count ?? session?.resumeCount ?? 0,
    ai_intervention_count:
      session?.ai_intervention_count ?? session?.aiInterventionCount ?? 0,
    completed: session?.completed ?? false,
    mood_before: session?.mood_before ?? session?.moodBefore ?? null,
    mood_after: session?.mood_after ?? session?.moodAfter ?? null,
    energy_before: session?.energy_before ?? session?.energyBefore ?? null,
    energy_after: session?.energy_after ?? session?.energyAfter ?? null,
    user_rating: session?.user_rating ?? session?.userRating ?? null,
    notes: session?.notes ?? null,
    metadata,
  };
}

export function AppDataProvider({ children }) {
  const [tasks, setTasks] = useState([]);
  const [habits, setHabits] = useState([]);
  const [focusSessions, setFocusSessions] = useState([]);
  const [moodLogs, setMoodLogs] = useState([]);
  const [adhdAssessment, setAdhdAssessment] = useState(null);
  const [efAssessment, setEfAssessment] = useState(null);
  const [profile, setProfile] = useState(defaultProfile);
  const [statistics, setStatistics] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const autoRescheduleRanRef = useRef(false);

  // Latest lists for callbacks, so a tap never works from a stale closure
  const tasksRef = useRef([]);
  const habitsRef = useRef([]);
  tasksRef.current = tasks;
  habitsRef.current = habits;
  // Per item counter: when the user taps twice quickly only the newest result is applied
  const opSeq = useRef({});
  const bumpSeq = (key) => {
    opSeq.current[key] = (opSeq.current[key] || 0) + 1;
    return opSeq.current[key];
  };

  // Keep a phone reminder for every planned step. Only tasks whose steps actually changed are touched.
  const stepSigRef = useRef({});
  useEffect(() => {
    const timer = setTimeout(() => {
      tasks.forEach((task) => {
        const open = task.status !== 'Completed' && task.status !== 'Cancelled';
        const steps = open
          ? (task.subtasks || []).filter((x) => !x.done && x.scheduledDate).map((x) => [x.id, x.scheduledDate, x.scheduledHour])
          : [];
        const sig = JSON.stringify(steps);
        if (stepSigRef.current[task.id] === sig) return;
        stepSigRef.current[task.id] = sig;
        if (steps.length === 0) cancelStepReminders(task.id).catch(() => {});
        else scheduleStepReminders(task).catch(() => {});
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [tasks]);

  // Local day key. When the day changes (midnight, or the app comes back to the front) habits are
  // re-normalized so yesterday's ticks are archived and today starts clean.
  const [dayKey, setDayKey] = useState(todayISO());
  useEffect(() => {
    const check = () => setDayKey((prev) => (prev === todayISO() ? prev : todayISO()));
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    const timer = setInterval(check, 60 * 1000);
    return () => {
      sub?.remove?.();
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    setHabits((prev) => prev.map((h) => normalizeHabit(h)));
  }, [dayKey]);

  const taskHistory = useMemo(() => {
    return tasks
      .filter((t) => t.status === 'Completed')
      .map((t) => ({ ...t, completedAt: t.completed_at || t.completedAt }))
      .filter((t) => daysSince(t.completedAt) <= TASK_ARCHIVE_DAYS)
      .sort(
        (a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0)
      );
  }, [tasks]);

  const loadFromBackend = useCallback(async () => {
    let session = null;
    try {
      session = await getSession();
    } catch (e) {
      console.warn('getSession failed:', e?.message);
    }

    if (!session?.access_token) {
      console.warn('loadFromBackend: no session token');
      setHydrated(true);
      return;
    }

    setLoading(true);
    setSyncError(null);
    setSessionExpired(false);

    // All requests run in parallel; one failure does NOT kill the batch.
    const results = await Promise.allSettled([
      getProfile(),
      getADHDProfile(),
      getPreferences(),
      getTasks(),
      getHabits(),
      getFocusSessions(),
      getStatisticsSummary(),
      apiGetMoodLogs({ days: 60, limit: 300 }).catch(() => ({ data: [] })),
      getLatestADHDAssessment().catch(() => null),
      getLatestEFAssessment().catch(() => null),
    ]);

    const labels = [
      'profile',
      'adhdProfile',
      'preferences',
      'tasks',
      'habits',
      'focusSessions',
      'statistics',
      'moodLogs',
      'adhdAssessment',
      'efAssessment',
    ];

    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        console.warn(
          `loadFromBackend: ${labels[i]} failed:`,
          r.reason?.message || r.reason
        );
      }
    });

    const ok = (i) => results[i]?.status === 'fulfilled';
    const val = (i) => (ok(i) ? results[i].value : null);

    // Auth failure detection — any of the failed requests has auth-shaped error
    const anyAuthFailure = results.some((r) => {
      if (r.status !== 'rejected') return false;
      const m = String(r.reason?.message || '').toLowerCase();
      return (
        m.includes('invalid or expired') ||
        m.includes('missing authorization') ||
        m.includes('not authenticated')
      );
    });

    if (anyAuthFailure) {
      console.warn('loadFromBackend: auth failure; clearing session + data');
      try {
        await AsyncStorage.removeItem(APP_DATA_KEY);
        await AsyncStorage.multiRemove(['aimdb_current_user', 'aimdb_session']);
      } catch {}
      setTasks([]);
      setHabits([]);
      setFocusSessions([]);
      setMoodLogs([]);
    clearAssessmentCache(); // another account must never see this one's saved results
      setProfile(defaultProfile);
      setStatistics(null);
      setAdhdAssessment(null);
      setEfAssessment(null);
      setSyncError('Your session has expired. Please log in again.');
      setSessionExpired(true);
      setLoading(false);
      setHydrated(true);
      return;
    }

    // ---------- Apply successful responses individually ----------

    if (ok(0)) {
      const backendProfile = val(0)?.data || {};
      const backendADHD = ok(1) ? val(1)?.data || {} : {};
      const backendPreferences = ok(2) ? val(2)?.data || {} : {};

      setProfile((prev) => ({
        ...defaultProfile,
        ...prev,
        name: backendProfile.full_name || prev.name || 'Friend',
        email: backendProfile.email || prev.email || '',
        username: backendProfile.username || prev.username || '',
        avatarUrl: backendProfile.avatar_url ?? prev.avatarUrl ?? null,
        bio: backendProfile.bio || prev.bio || '',
        dateOfBirth: backendProfile.date_of_birth ?? prev.dateOfBirth ?? null,
        gender: backendProfile.gender ?? prev.gender ?? null,
        occupation: backendProfile.occupation || prev.occupation || '',
        country: backendProfile.country || prev.country || '',
        city: backendProfile.city || prev.city || '',
        timezone: backendProfile.timezone || prev.timezone || 'UTC',
        onboardingCompleted: Boolean(backendProfile.onboarding_completed),
        adhdProfile: backendADHD,
        preferences: backendPreferences,
      }));
    }

    if (ok(3)) {
      const backendTasks = Array.isArray(val(3)?.data) ? val(3).data : [];
      setTasks(backendTasks.map(normalizeTask).filter(Boolean));
    }

    if (ok(4)) {
      const backendHabits = Array.isArray(val(4)?.data) ? val(4).data : [];
      setHabits(backendHabits.map(normalizeHabit).filter(Boolean));
    }

    if (ok(5)) {
      const backendFocus = Array.isArray(val(5)?.data) ? val(5).data : [];
      setFocusSessions(backendFocus.map(normalizeFocusSession).filter(Boolean));
    }

    if (ok(6)) {
      setStatistics(val(6)?.data || null);
    }

    if (ok(7)) {
      setMoodLogs(Array.isArray(val(7)?.data) ? val(7).data : []);
    }

    if (ok(8)) setAdhdAssessment(val(8) || null);
    if (ok(9)) setEfAssessment(val(9) || null);

    // Partial failure notice
    const failures = results.filter((r) => r.status === 'rejected').length;
    if (failures > 0 && failures < results.length) {
      setSyncError(
        `Some data couldn't load (${failures} of ${results.length} requests failed).`
      );
    } else if (failures === results.length) {
      setSyncError('Could not reach the backend. Check your connection.');
    }

    setLoading(false);
    setHydrated(true);
  }, []);

  useEffect(() => {
    loadFromBackend();
  }, [loadFromBackend]);

  useEffect(() => {
    if (!hydrated) return;
    const snapshot = { tasks, habits, focusSessions, profile, statistics };
    AsyncStorage.setItem(APP_DATA_KEY, JSON.stringify(snapshot)).catch(
      () => undefined
    );

    const bgSnapshot = {
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        dueDate: t.dueDate || t.due_date || null,
      })),
      habits: habits.map((h) => ({
        id: h.id,
        name: h.name || h.title || 'Habit',
        timeSlots: h.timeSlots || [],
        slotTimes: h.slotTimes || {},
        durationMins: h.durationMins || null,
        completions: h.completions || [],
      })),
      updatedAt: Date.now(),
    };
    AsyncStorage.setItem('@bg_snapshot_v1', JSON.stringify(bgSnapshot)).catch(
      () => undefined
    );
  }, [tasks, habits, focusSessions, profile, statistics, hydrated]);

  const addTask = useCallback(async (taskObj) => {
    const payload = taskToApiPayload(taskObj);
    const response = await apiCreateTask(payload);
    const created = normalizeTask(response?.data);
    if (!created) throw new Error('Backend did not return the created task.');
    setTasks((prev) => [created, ...prev]);
    return created;
  }, []);

  const updateTask = useCallback(
    async (taskId, updater) => {
      const current = tasks.find((task) => task.id === taskId);
      if (!current) throw new Error('Task not found.');

      const updated =
        typeof updater === 'function'
          ? updater(current)
          : { ...current, ...updater };

      const response = await apiUpdateTask(taskId, taskToApiPayload(updated));
      const saved = normalizeTask(response?.data);
      if (!saved) throw new Error('Backend did not return the updated task.');

      setTasks((prev) =>
        prev.map((task) => (task.id === taskId ? saved : task))
      );
      return saved;
    },
    [tasks]
  );

  const deleteTask = useCallback(async (taskId) => {
    await apiDeleteTask(taskId);
    setTasks((prev) => prev.filter((task) => task.id !== taskId));
  }, []);

  const completeTask = useCallback(
    async (taskId) => {
      const current = tasks.find((t) => t.id === taskId);
      if (!current) return;
      await updateTask(taskId, {
        ...current,
        status: 'Completed',
        completed_at:
          current.completed_at ||
          current.completedAt ||
          new Date().toISOString(),
        completedRewarded: true,
      });
    },
    [tasks, updateTask]
  );

  // Optimistic: the tick shows at once, the server catches up in the background and the tick is
  // rolled back (and the error thrown) if the save fails.
  const toggleSubtask = useCallback(async (taskId, subtaskId) => {
    const current = tasksRef.current.find((task) => task.id === taskId);
    if (!current) return null;
    const subtasks = Array.isArray(current.subtasks) ? current.subtasks : [];
    const target = subtasks.find((item) => item.id === subtaskId);
    if (!target) return null;

    const updatedSubtasks = subtasks.map((item) =>
      item.id === subtaskId ? { ...item, done: !item.done } : item
    );
    const optimistic = {
      ...current,
      subtasks: updatedSubtasks,
      metadata: { ...(current.metadata || {}), subtasks: updatedSubtasks },
    };
    const seq = bumpSeq(`t:${taskId}`);
    setTasks((prev) => prev.map((task) => (task.id === taskId ? optimistic : task)));

    apiUpdateTask(taskId, taskToApiPayload(optimistic))
      .then((response) => {
        const saved = normalizeTask(response?.data);
        if (saved && opSeq.current[`t:${taskId}`] === seq) {
          setTasks((prev) => prev.map((task) => (task.id === taskId ? saved : task)));
        }
      })
      .catch((err) => {
        console.warn('toggleSubtask save failed:', err?.message);
        if (opSeq.current[`t:${taskId}`] === seq) {
          setTasks((prev) => prev.map((task) => (task.id === taskId ? current : task)));
          setSyncError(err?.message || 'Could not save that step.');
        }
      });
    return { done: !target.done, allDone: updatedSubtasks.every((x) => x.done) };
  }, []);

  const addHabit = useCallback(async (habitObj) => {
    const response = await apiCreateHabit(habitToApiPayload(habitObj));
    const created = normalizeHabit(response?.data);
    if (!created) throw new Error('Backend did not return the created habit.');
    setHabits((prev) => [...prev, created]);
    return created;
  }, []);

  const updateHabit = useCallback(
    async (habitId, updater) => {
      const current = habits.find((habit) => habit.id === habitId);
      if (!current) throw new Error('Habit not found.');

      const updated =
        typeof updater === 'function'
          ? updater(current)
          : { ...current, ...updater };

      let response;
      try {
        response = await apiUpdateHabit(habitId, habitToApiPayload(updated));
      } catch (err) {
        const msg = String(err?.message || '').toLowerCase();
        if (msg.includes('not found') || msg.includes('cannot coerce')) {
          console.warn(
            `updateHabit: habit ${habitId} not found; removing locally.`
          );
          setHabits((prev) => prev.filter((h) => h.id !== habitId));
          throw new Error('This habit no longer exists.');
        }
        throw err;
      }
      const saved = normalizeHabit(response?.data);
      if (!saved) throw new Error('Backend did not return the updated habit.');

      setHabits((prev) =>
        prev.map((habit) => (habit.id === habitId ? saved : habit))
      );
      return saved;
    },
    [habits]
  );

  // Optimistic as well. Also records today's progress in metadata.history, which is where the streak
  // and the week strip come from.
  const toggleHabitSlot = useCallback(async (habitId, slotIndex) => {
    const current = habitsRef.current.find((habit) => habit.id === habitId);
    if (!current) return null;
    const today = todayISO();
    const total = (current.timeSlots || []).length;
    const completions = Array.from({ length: total }, (_, i) => Boolean(current.completions?.[i]));
    completions[slotIndex] = !completions[slotIndex];
    const done = completions.filter(Boolean).length;
    const history = trimHistory({
      ...(current.history || {}),
      [today]: { done, total },
    });
    const metadata = {
      ...(current.metadata || {}),
      completions,
      completionsDate: today,
      history,
    };
    const optimistic = {
      ...current,
      completions,
      history,
      metadata,
      streak: streakFromHistory(history, today),
    };
    const seq = bumpSeq(`h:${habitId}`);
    setHabits((prev) => prev.map((h) => (h.id === habitId ? optimistic : h)));

    apiUpdateHabit(habitId, habitToApiPayload(optimistic))
      .then((response) => {
        const saved = normalizeHabit(response?.data);
        if (saved && opSeq.current[`h:${habitId}`] === seq) {
          setHabits((prev) => prev.map((h) => (h.id === habitId ? saved : h)));
        }
      })
      .catch((err) => {
        console.warn('toggleHabitSlot save failed:', err?.message);
        if (opSeq.current[`h:${habitId}`] === seq) {
          setHabits((prev) => prev.map((h) => (h.id === habitId ? current : h)));
          setSyncError(err?.message || 'Could not save that habit.');
        }
      });

    return { checked: completions[slotIndex], allDone: total > 0 && done >= total, streak: optimistic.streak };
  }, []);

  const deleteHabit = useCallback(async (habitId) => {
    await apiDeleteHabit(habitId);
    setHabits((prev) => prev.filter((habit) => habit.id !== habitId));
  }, []);

  const addFocusSession = useCallback(async (session) => {
    const response = await apiCreateFocusSession(
      focusSessionToApiPayload(session)
    );
    const created = normalizeFocusSession(response?.data);
    if (!created)
      throw new Error('Backend did not return the created focus session.');
    setFocusSessions((prev) => [created, ...prev]);
    return created;
  }, []);

  const updateFocusSession = useCallback(
    async (sessionId, updater) => {
      const current = focusSessions.find((session) => session.id === sessionId);
      if (!current) throw new Error('Focus session not found.');
      const updated =
        typeof updater === 'function'
          ? updater(current)
          : { ...current, ...updater };
      const response = await apiUpdateFocusSession(
        sessionId,
        focusSessionToApiPayload(updated)
      );
      const saved = normalizeFocusSession(response?.data);
      if (!saved)
        throw new Error('Backend did not return the updated focus session.');
      setFocusSessions((prev) =>
        prev.map((session) => (session.id === sessionId ? saved : session))
      );
      return saved;
    },
    [focusSessions]
  );

  const deleteFocusSession = useCallback(async (sessionId) => {
    await apiDeleteFocusSession(sessionId);
    setFocusSessions((prev) =>
      prev.filter((session) => session.id !== sessionId)
    );
  }, []);

  const addMoodLog = useCallback(
    async ({ mood, note, source = 'manual', context = {} }) => {
      const response = await apiCreateMoodLog({ mood, note, source, context });
      const created = response?.data;
      if (!created)
        throw new Error('Backend did not return the created mood log.');
      setMoodLogs((prev) => [created, ...prev]);
      return created;
    },
    []
  );

  const updateProfile = useCallback(
    async (updates) => {
      const { adhdProfile, preferences, name, avatarUrl, ...profileUpdates } =
        updates || {};

      const profilePayload = {};
      if (profileUpdates.full_name !== undefined) profilePayload.full_name = profileUpdates.full_name;
      if (name !== undefined) profilePayload.full_name = name;
      if (profileUpdates.username !== undefined) profilePayload.username = profileUpdates.username;
      if (profileUpdates.email !== undefined) profilePayload.email = profileUpdates.email;
      if (avatarUrl !== undefined) profilePayload.avatar_url = avatarUrl;
      if (profileUpdates.avatar_url !== undefined) profilePayload.avatar_url = profileUpdates.avatar_url;
      if (profileUpdates.bio !== undefined) profilePayload.bio = profileUpdates.bio;
      if (profileUpdates.date_of_birth !== undefined) profilePayload.date_of_birth = profileUpdates.date_of_birth;
      if (profileUpdates.dateOfBirth !== undefined) profilePayload.date_of_birth = profileUpdates.dateOfBirth;
      if (profileUpdates.gender !== undefined) profilePayload.gender = profileUpdates.gender;
      if (profileUpdates.occupation !== undefined) profilePayload.occupation = profileUpdates.occupation;
      if (profileUpdates.country !== undefined) profilePayload.country = profileUpdates.country;
      if (profileUpdates.city !== undefined) profilePayload.city = profileUpdates.city;
      if (profileUpdates.timezone !== undefined) profilePayload.timezone = profileUpdates.timezone;
      if (profileUpdates.onboarding_completed !== undefined) profilePayload.onboarding_completed = profileUpdates.onboarding_completed;
      if (profileUpdates.onboardingCompleted !== undefined) profilePayload.onboarding_completed = profileUpdates.onboardingCompleted;

      let savedProfile = profile;
      if (Object.keys(profilePayload).length > 0) {
        const response = await apiUpdateProfile(profilePayload);
        savedProfile = response?.data || savedProfile;
      }

      let savedADHD = profile.adhdProfile || {};
      if (adhdProfile && typeof adhdProfile === 'object') {
        const response = await apiUpdateADHDProfile(adhdProfile);
        savedADHD = response?.data || savedADHD;
      }

      let savedPreferences = profile.preferences || {};
      if (preferences && typeof preferences === 'object') {
        const response = await apiUpdatePreferences(preferences);
        savedPreferences = response?.data || savedPreferences;
      }

      const nextProfile = {
        ...savedProfile,
        name: savedProfile.full_name ?? savedProfile.name ?? profile.name,
        email: savedProfile.email ?? profile.email,
        username: savedProfile.username ?? profile.username,
        avatarUrl:
          savedProfile.avatar_url ?? savedProfile.avatarUrl ?? profile.avatarUrl,
        bio: savedProfile.bio ?? profile.bio,
        dateOfBirth:
          savedProfile.date_of_birth ??
          savedProfile.dateOfBirth ??
          profile.dateOfBirth,
        gender: savedProfile.gender ?? profile.gender,
        occupation: savedProfile.occupation ?? profile.occupation,
        country: savedProfile.country ?? profile.country,
        city: savedProfile.city ?? profile.city,
        timezone: savedProfile.timezone ?? profile.timezone,
        onboardingCompleted:
          savedProfile.onboarding_completed ??
          savedProfile.onboardingCompleted ??
          profile.onboardingCompleted,
        adhdProfile: savedADHD,
        preferences: savedPreferences,
      };

      setProfile(nextProfile);
      return nextProfile;
    },
    [profile]
  );

  const resetAppData = useCallback(async () => {
    await Promise.all([
      ...tasks.map((task) => apiDeleteTask(task.id).catch(() => undefined)),
      ...habits.map((habit) => apiDeleteHabit(habit.id).catch(() => undefined)),
      ...focusSessions.map((session) =>
        apiDeleteFocusSession(session.id).catch(() => undefined)
      ),
    ]);
    setTasks([]);
    setHabits([]);
    setFocusSessions([]);
    setMoodLogs([]);
    clearAssessmentCache(); // another account must never see this one's saved results
    setStatistics(null);
    await AsyncStorage.removeItem(APP_DATA_KEY);
  }, [tasks, habits, focusSessions]);

  // Steps whose time has passed are re-planned by the server, which knows the user's daily window,
  // their habits and their other tasks. Returns { moved, tasks }.
  const rescheduleMissed = useCallback(async () => {
    const res = await apiRescheduleMissedSteps();
    const result = res?.data || { moved: 0, tasks: [] };
    if (result.moved > 0) {
      const fresh = await getTasks();
      const list = Array.isArray(fresh?.data) ? fresh.data : [];
      setTasks(list.map(normalizeTask).filter(Boolean));
    }
    return result;
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (autoRescheduleRanRef.current) return;
    autoRescheduleRanRef.current = true;

    // Old behaviour, kept as a fallback for when the server cannot be reached
    const moveMissedToTodayLocally = () => {
    const today = todayISO();

    tasks.forEach((task) => {
      if (task.status === 'Completed' || task.status === 'Cancelled') return;
      const subs = Array.isArray(task.subtasks) ? task.subtasks : [];
      if (subs.length === 0) return;

      let changed = false;
      const updated = subs.map((s) => {
        if (s.done) return s;
        if (!s.scheduledDate) return s;
        if (s.scheduledDate >= today) return s;
        changed = true;
        return {
          ...s,
          scheduledDate: today,
          rescheduledAt: new Date().toISOString(),
          rescheduledReason: 'missed',
        };
      });

      if (changed) {
        updateTask(task.id, {
          ...task,
          subtasks: updated,
          metadata: { ...(task.metadata || {}), subtasks: updated },
        }).catch((e) =>
          console.warn('Auto-reschedule update failed:', e?.message)
        );
      }
    });
    };

    rescheduleMissed().catch((e) => {
      console.warn('Server reschedule failed, moving missed steps to today:', e?.message);
      moveMissedToTodayLocally();
    });
  }, [hydrated, tasks, updateTask, rescheduleMissed]);

  const timelineEvents = useMemo(() => {
    const events = [];
    const nowDate = new Date();
    const todayKey = todayISO();
    const nowHour = nowDate.getHours() + nowDate.getMinutes() / 60;
    const clock = (h) => {
      const hh = Math.floor(h + 1e-9);
      return `${String(hh % 24).padStart(2, '0')}:${String(Math.round((h - hh) * 60)).padStart(2, '0')}`;
    };

    // Minutes actually focused per task per day, shown as a badge on that task's timeline card
    const focusByTaskDay = {};
    focusSessions.forEach((fs) => {
      if (!fs.taskId || !(fs.actualMinutes > 0)) return;
      const k = `${fs.taskId}|${fs.isoKey}`;
      focusByTaskDay[k] = (focusByTaskDay[k] || 0) + fs.actualMinutes;
    });

    tasks.forEach((task) => {
      if (task.status === 'Cancelled') return;
      if (task.status === 'Completed') {
        const completedAt = task.completed_at || task.completedAt;
        if (daysSince(completedAt) > TASK_ARCHIVE_DAYS) return;
      }

      const subs = Array.isArray(task.subtasks) ? task.subtasks : [];
      const scheduledSubs = subs
        .map((s, idx) => ({ ...s, originalIndex: idx }))
        .filter((s) => s.scheduledDate);

      if (scheduledSubs.length > 0) {
        const byDate = {};
        scheduledSubs.forEach((sub) => {
          if (!byDate[sub.scheduledDate]) byDate[sub.scheduledDate] = [];
          byDate[sub.scheduledDate].push(sub);
        });

        Object.entries(byDate).forEach(([date, group]) => {
          const remaining = group.filter((g) => !g.done);
          const allDone = remaining.length === 0;

          const sorted = [...group].sort((a, b) => {
            const hA = a.scheduledHour ?? 9;
            const hB = b.scheduledHour ?? 9;
            if (hA !== hB) return hA - hB;
            return a.originalIndex - b.originalIndex;
          });

          const headlineSrc = allDone ? sorted[0] : remaining[0];
          // steps can start on a quarter hour (18.25 = 18:15); the grid needs hour and minute apart
          const rawHour = Number(headlineSrc.scheduledHour);
          const hourValue = Number.isFinite(rawHour) ? rawHour : 9;
          const startHour = Math.floor(hourValue + 1e-9);
          const startMin = Math.round((hourValue - startHour) * 60);
          const missed = remaining.some((s) => isStepMissed(s, todayKey, nowHour));

          const totalMins = allDone
            ? group.reduce((sum, g) => sum + (g.durationMins ?? 30), 0)
            : remaining.reduce((sum, g) => sum + (g.durationMins ?? 30), 0);

          const remainingAfter = Math.max(0, remaining.length - 1);

          events.push({
            id: `task-${task.id}-${date}`,
            title: task.title,
            subtitle: headlineSrc.title,
            remainingCount: remainingAfter,
            totalInGroup: group.length,
            doneCount: group.filter((g) => g.done).length,
            allDone,
            done: allDone,
            type: 'task',
            isoKey: date,
            startHour,
            startMin,
            missed,
            durationMins: Math.max(15, totalMins),
            colorIdx: THEME_TO_COLOR_IDX[task.themeId] ?? 0,
            taskId: task.id,
            focusMins: focusByTaskDay[`${task.id}|${date}`] || 0,
            // "14:00–14:25" for the step shown on the card
            timeLabel: `${clock(hourValue)}–${clock(hourValue + (Number(headlineSrc.durationMins) || 30) / 60)}`,
          });
        });
        return;
      }

      const startDate = safeDate(task.start_date || task.startDate);
      const dueDate = safeDate(task.due_date || task.dueDate);
      const startParts = getDateParts(task.start_date || task.startDate);
      const dueParts = getDateParts(task.due_date || task.dueDate);

      const startHour = startDate
        ? startParts.hour
        : safeNumber(task.startHour, 9);
      const startMin = startDate
        ? startParts.minute
        : safeNumber(task.startMin, 0);
      const endHour = dueDate
        ? dueParts.hour
        : safeNumber(task.endHour, startHour + 1);

      let durationMins = (endHour - startHour) * 60;
      if (dueDate && startDate) {
        durationMins = Math.round(
          (dueDate.getTime() - startDate.getTime()) / 60000
        );
      }

      events.push({
        id: `task-${task.id}`,
        title: task.title,
        subtitle: null,
        remainingCount: 0,
        allDone: task.status === 'Completed',
        done: task.status === 'Completed',
        type: 'task',
        isoKey: dueDate ? toLocalISO(dueDate) : todayISO(),
        startHour,
        startMin,
        durationMins: Math.max(30, durationMins || 30),
        colorIdx: THEME_TO_COLOR_IDX[task.themeId] ?? 0,
        taskId: task.id,
      });
    });

    const today = todayISO();

    habits.forEach((habit) => {
      const gradientFirst = (habit.gradient?.[0] || '').toLowerCase();
      let colorIdx = 1;
      if (gradientFirst.includes('ff9a') || gradientFirst.includes('ff6a'))
        colorIdx = HABIT_COLOR_TO_IDX.coral;
      else if (gradientFirst.includes('5dae') || gradientFirst.includes('3a8d'))
        colorIdx = HABIT_COLOR_TO_IDX.blue;
      else if (gradientFirst.includes('6ee7') || gradientFirst.includes('34d3'))
        colorIdx = HABIT_COLOR_TO_IDX.green;
      else if (gradientFirst.includes('a78b') || gradientFirst.includes('7c3a'))
        colorIdx = HABIT_COLOR_TO_IDX.purple;
      else if (gradientFirst.includes('4fd1') || gradientFirst.includes('2cb1'))
        colorIdx = HABIT_COLOR_TO_IDX.teal;

      (habit.timeSlots || []).forEach((slot, index) => {
        // exact time when the habit has one, otherwise the default hour of the slot
        const slotHour = parseClock(habit.slotTimes?.[slot]) ?? SLOT_TO_HOUR[slot] ?? 8;
        const slotStartHour = Math.floor(slotHour + 1e-9);
        events.push({
          id: `habit-${habit.id}-${index}`,
          title: habit.name || habit.title || 'Habit',
          subtitle: null,
          remainingCount: 0,
          allDone: false,
          done: Boolean(habit.completions?.[index]),
          type: 'habit',
          isoKey: today,
          startHour: slotStartHour,
          startMin: Math.round((slotHour - slotStartHour) * 60),
          durationMins: habit.durationMins || SLOT_DURATION_MINS,
          colorIdx,
          habitId: habit.id,
          slotIndex: index,
        });
      });
    });

    focusSessions.forEach((session) => {
      const sessionDate = session.started_at || session.startedAt;
      if (daysSince(sessionDate) > FOCUS_ARCHIVE_DAYS) return;
      // a timer that was opened and cancelled straight away is not worth a card
      if (session.status === 'Cancelled' && !(session.actualMinutes > 0)) return;

      const finished =
        Boolean(session.completed) || (session.actualMinutes > 0 && session.status !== 'Running');

      events.push({
        id: `focus-${session.id}`,
        title: session.taskTitle ? `Focus: ${session.taskTitle}` : 'Focus Session',
        subtitle: null,
        remainingCount: 0,
        allDone: finished,
        done: finished,
        type: 'focus',
        isoKey: session.isoKey || todayISO(),
        startHour: safeNumber(session.startHour, 9),
        startMin: safeNumber(session.startMin, 0),
        durationMins: Math.max(1, safeNumber(session.durationMins, 25)),
        colorIdx: 2,
        sessionId: session.id,
        taskId: session.taskId || null,
        timeLabel: `${session.actualMinutes || session.plannedMinutes || 25}m`,
      });
    });

    return events;
  }, [tasks, habits, focusSessions]);

  // Everything on the Habits banner and the Home pills is derived from the habits themselves:
  // today's ticks, the best running streak, and a 7 day strip built from each habit's history.
  const habitStats = useMemo(() => {
    const today = todayISO();
    const active = habits.filter((h) => h.active !== false);
    const dailyTarget = active.reduce((n, h) => n + (h.timeSlots?.length || 0), 0);
    const todayDone = active.reduce((n, h) => n + (h.completions?.filter(Boolean).length || 0), 0);
    const habitsDone = active.filter(
      (h) => (h.timeSlots?.length || 0) > 0 && (h.completions?.filter(Boolean).length || 0) >= h.timeSlots.length
    ).length;
    const streakDays = active.reduce((best, h) => Math.max(best, h.streak || 0), 0);
    const bestHabit = active.find((h) => (h.streak || 0) === streakDays && streakDays > 0) || null;

    const weekDays = Array.from({ length: 7 }, (_, i) => {
      const iso = shiftISO(today, i - 6);
      let done = 0;
      let total = 0;
      active.forEach((h) => {
        const e = h.history?.[iso];
        if (e) {
          done += e.done || 0;
          total += e.total || 0;
        }
      });
      const [y, m, d] = iso.split('-').map(Number);
      return {
        iso,
        label: ['S', 'M', 'T', 'W', 'T', 'F', 'S'][new Date(y, m - 1, d).getDay()],
        done,
        total,
        ratio: total > 0 ? done / total : 0,
        isToday: iso === today,
      };
    });
    const weekTotal = weekDays.reduce((n, d) => n + d.total, 0);
    const weekDone = weekDays.reduce((n, d) => n + d.done, 0);

    return {
      ...defaultHabitStats,
      today,
      streakDays,
      bestHabitName: bestHabit?.name || null,
      dailyTarget,
      todayDone,
      habitCount: active.length,
      habitsDone,
      weekDays,
      weekRate: weekTotal > 0 ? Math.round((weekDone / weekTotal) * 100) : 0,
    };
  }, [habits]);

  const value = useMemo(
    () => ({
      tasks,
      habits,
      focusSessions,
      moodLogs,
      taskHistory,
      profile,
      statistics,
      adhdAssessment,
      efAssessment,
      hydrated,
      loading,
      syncError,
      sessionExpired,
      refreshData: loadFromBackend,
      addTask,
      updateTask,
      deleteTask,
      completeTask,
      toggleSubtask,
      addHabit,
      updateHabit,
      toggleHabitSlot,
      deleteHabit,
      addFocusSession,
      updateFocusSession,
      deleteFocusSession,
      addMoodLog,
      updateProfile,
      resetAppData,
      rescheduleMissed,
      timelineEvents,
      habitStats,
    }),
    [
      tasks,
      habits,
      focusSessions,
      moodLogs,
      taskHistory,
      profile,
      statistics,
      adhdAssessment,
      efAssessment,
      hydrated,
      loading,
      syncError,
      sessionExpired,
      loadFromBackend,
      addTask,
      updateTask,
      deleteTask,
      completeTask,
      toggleSubtask,
      addHabit,
      updateHabit,
      toggleHabitSlot,
      deleteHabit,
      addFocusSession,
      updateFocusSession,
      deleteFocusSession,
      addMoodLog,
      updateProfile,
      resetAppData,
      rescheduleMissed,
      timelineEvents,
      habitStats,
    ]
  );

  return (
    <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside <AppDataProvider>');
  return ctx;
}