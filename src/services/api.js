import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

/* =========================================================
   CONFIGURATION
========================================================= */

function detectHostIp() {
  const hostUri =
    Constants?.expoConfig?.hostUri ||
    Constants?.manifest2?.extra?.expoClient?.hostUri ||
    Constants?.manifest?.debuggerHost;

  if (!hostUri) {
    return null;
  }

  return hostUri.split(':')[0];
}

function getApiUrl() {
  /*
   * Optional:
   * EXPO_PUBLIC_API_URL=http://192.168.x.x:5000
   */
  const envUrl = process.env.EXPO_PUBLIC_API_URL;

  if (envUrl) {
    return envUrl.replace(/\/$/, '');
  }

  /*
   * Expo development on a physical device.
   * Automatically use the computer's LAN IP.
   */
  const hostIp = detectHostIp();

  if (hostIp) {
    return `http://${hostIp}:5000`;
  }

  /*
   * Android emulator -> host computer
   */
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:5000';
  }

  /*
   * Web / iOS simulator / fallback
   */
  return 'http://127.0.0.1:5000';
}

const API_URL = getApiUrl();

/* =========================================================
   STORAGE KEYS
========================================================= */

const USER_STORAGE_KEY = 'aimdb_current_user';
const SESSION_STORAGE_KEY = 'aimdb_session';

/* =========================================================
   SESSION STORAGE
========================================================= */

async function saveUser(user) {
  if (!user) return;

  await AsyncStorage.setItem(
    USER_STORAGE_KEY,
    JSON.stringify(user)
  );
}

async function saveSession(session) {
  if (!session) return;

  await AsyncStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify(session)
  );
}

async function getStoredSession() {
  const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error('Failed to parse stored session:', error);
    return null;
  }
}

async function getAccessToken() {
  const session = await getStoredSession();

  return session?.access_token || null;
}

async function clearSession() {
  await AsyncStorage.multiRemove([
    USER_STORAGE_KEY,
    SESSION_STORAGE_KEY,
  ]);
}

/* =========================================================
   GENERIC REQUEST
========================================================= */


let refreshPromise = null;

async function refreshAccessToken() {
  // Only one refresh at a time (loadFromBackend fires many requests together)
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const session = await getStoredSession();
      if (!session?.refresh_token) return null;
      const res = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.session) {
        await saveSession(data.session);
        return data.session.access_token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function request(path, options = {}, isRetry = false) {
  const token = await getAccessToken();

  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  /*
   * Protected backend routes use requireAuth.
   */
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    });
  } catch (error) {
    throw new Error(
      `Cannot connect to backend at ${API_URL}. ` +
      `Make sure the backend is running and the device can reach your computer.`
    );
  }

  const contentType =
    response.headers.get('content-type') || '';

  let data;

  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => ({}));
  } else {
    const text = await response.text().catch(() => '');
    data = text ? { message: text } : {};
  }

  if (!response.ok) {
    /*
     * If token expired, remove local authentication.
     */
    if (response.status === 401) {
      const isAuthEndpoint = path.startsWith('/api/auth/login') || path.startsWith('/api/auth/register');
      if (!isRetry && !isAuthEndpoint) {
        const newToken = await refreshAccessToken();
        if (newToken) return request(path, options, true);
      }
      await clearSession();
    }

    throw new Error(
      data?.error ||
      data?.message ||
      `Request failed with status ${response.status}`
    );
  }

  return data;
}

/* =========================================================
   HEALTH
========================================================= */

export async function checkHealth() {
  return request('/health');
}

/* =========================================================
   AUTH
========================================================= */

export async function registerUser(payload) {
  const data = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (data?.user) {
    await saveUser(data.user);
  }

  /*
   * Supabase may return null session when email confirmation
   * is enabled. In that case the user must log in separately.
   */
  if (data?.session) {
    await saveSession(data.session);
  }

  return data;
}

export async function loginUser(payload) {
  const data = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (data?.user) {
    await saveUser(data.user);
  }

  if (data?.session) {
    await saveSession(data.session);
  }

  return data;
}

export async function logoutUser() {
  await clearSession();
}

export async function getCurrentUser() {
  const raw = await AsyncStorage.getItem(USER_STORAGE_KEY);

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error('Failed to parse stored user:', error);
    return null;
  }
}

export async function getSession() {
  return getStoredSession();
}

export async function getMe() {
  return request('/api/auth/me');
}

/* =========================================================
   PROFILE
========================================================= */

export async function getProfile() {
  return request('/api/profile');
}

export async function updateProfile(payload) {
  return request('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/* =========================================================
   ADHD PROFILE
========================================================= */

export async function getADHDProfile() {
  return request('/api/profile/adhd');
}

export async function updateADHDProfile(payload) {
  return request('/api/profile/adhd', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/* =========================================================
   USER PREFERENCES
========================================================= */

export async function getPreferences() {
  return request('/api/profile/preferences');
}

export async function updatePreferences(payload) {
  return request('/api/profile/preferences', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/* =========================================================
   TASKS
========================================================= */

export async function getTasks() {
  return request('/api/tasks');
}

export async function getTask(id) {
  return request(`/api/tasks/${id}`);
}

export async function createTask(payload) {
  return request('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateTask(id, payload) {
  return request(`/api/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteTask(id) {
  return request(`/api/tasks/${id}`, {
    method: 'DELETE',
  });
}

/* =========================================================
   HABITS
========================================================= */

export async function getHabits() {
  return request('/api/habits');
}

export async function getHabit(id) {
  return request(`/api/habits/${id}`);
}

export async function createHabit(payload) {
  return request('/api/habits', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateHabit(id, payload) {
  return request(`/api/habits/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteHabit(id) {
  return request(`/api/habits/${id}`, {
    method: 'DELETE',
  });
}

/* =========================================================
   FOCUS SESSIONS
========================================================= */

export async function getFocusSessions() {
  return request('/api/focus-sessions');
}

export async function getFocusSession(id) {
  return request(`/api/focus-sessions/${id}`);
}

export async function createFocusSession(payload) {
  return request('/api/focus-sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateFocusSession(id, payload) {
  return request(`/api/focus-sessions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteFocusSession(id) {
  return request(`/api/focus-sessions/${id}`, {
    method: 'DELETE',
  });
}

/* =========================================================
   NOTIFICATIONS
========================================================= */

export async function getNotifications() {
  return request('/api/notifications');
}

export async function getNotification(id) {
  return request(`/api/notifications/${id}`);
}

export async function createNotification(payload) {
  return request('/api/notifications', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateNotification(id, payload) {
  return request(`/api/notifications/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteNotification(id) {
  return request(`/api/notifications/${id}`, {
    method: 'DELETE',
  });
}

/* =========================================================
   STATISTICS
========================================================= */

export async function getStatisticsSummary() {
  return request('/api/statistics/summary');
}

export async function getDailyStatistics() {
  return request('/api/statistics/daily');
}

export async function getWeeklyStatistics() {
  return request('/api/statistics/weekly');
}

export async function getMonthlyStatistics() {
  return request('/api/statistics/monthly');
}

/* =========================================================
   EXERCISES
========================================================= */

export async function getExerciseCategories() {
  return request('/api/exercises/categories');
}

export async function getExercises() {
  return request('/api/exercises');
}

/* =========================================================
   MOOD LOGS
========================================================= */

export async function createMoodLog({ mood, note, source, context }) {
  return request('/api/mood-logs', {
    method: 'POST',
    body: JSON.stringify({ mood, note, source, context }),
  });
}

export async function getMoodLogs({ days = 30, limit = 200 } = {}) {
  return request(`/api/mood-logs?days=${days}&limit=${limit}`);
}

export async function getMoodSummary(days = 30) {
  return request(`/api/mood-logs/summary?days=${days}`);
}

export async function deleteMoodLog(id) {
  return request(`/api/mood-logs/${id}`, { method: 'DELETE' });
}

/* =========================================================
   KNOWLEDGE / RAG
========================================================= */

/*
 * IMPORTANT:
 *
 * The frontend does NOT communicate directly with Pinecone.
 *
 * Frontend
 *    ↓
 * Backend
 *    ↓
 * Pinecone / Supabase knowledge layer
 *
 * This endpoint currently represents the backend knowledge
 * search endpoint. When your backend RAG endpoint is upgraded
 * to Pinecone retrieval, this frontend function does not need
 * to change as long as the API contract remains the same.
 */

export async function searchKnowledge(query) {
  const value = String(query || '').trim();

  if (!value) {
    throw new Error('Knowledge search query is required');
  }

  return request(
    `/api/knowledge/search?q=${encodeURIComponent(value)}`
  );
}

/* =========================================================
   AI CONVERSATIONS
========================================================= */

export async function getAIConversations() {
  return request('/api/ai');
}

export async function getAIConversation(id) {
  return request(`/api/ai/${id}`);
}

export async function createAIConversation(payload) {
  return request('/api/ai', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAIConversation(id, payload) {
  return request(`/api/ai/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteAIConversation(id) {
  return request(`/api/ai/${id}`, {
    method: 'DELETE',
  });
}


export async function sendChatMessage(conversationId, message, fromOption = false, context = null, appState = null) {
  return request('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ conversationId, message, fromOption, context, appState }),
  });
}

// Re-plans unfinished steps of every task that has a missed step. Safe to call repeatedly.
export async function rescheduleMissedSteps() {
  // send the phone's own timezone so the server and the phone agree on what "now" is
  let timezone = null;
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { /* ignore */ }
  return request('/api/ai/reschedule-missed', {
    method: 'POST',
    body: JSON.stringify({ timezone }),
  });
}

/* =========================================================
   THOUGHT REFRAMING (its own endpoint and prompt; not the coach chat)
========================================================= */

export async function reframeThought({ thought, situation, feedback, previous }) {
  return request('/api/reframe', {
    method: 'POST',
    body: JSON.stringify({ thought, situation, feedback, previous }),
  });
}

export async function getReframeHistory() {
  return request('/api/reframe');
}

export async function deleteReframe(id) {
  return request(`/api/reframe/${id}`, { method: 'DELETE' });
}

export async function suggestSubtasks(title, { category, subject, deadline } = {}) {
  return request('/api/ai/suggest-subtasks', {
    method: 'POST',
    body: JSON.stringify({
      title,
      category: category || null,
      subject: subject || null,
      deadline: deadline || null,
    }),
  });
}

/* =========================================================
   ADHD ASSESSMENT
========================================================= */

/*
 * Posts to routes/assessments.js, mounted at /api/assessments.
 * The backend identifies the user via the auth token (requireAuth),
 * so no user_id needs to be sent from the client.
 */
export async function submitAssessment(answers) {
  const saved = await request('/api/assessments', {
    method: 'POST',
    body: JSON.stringify({ answers }),
  });
  if (saved && saved.id) latestCache.adhd = saved;
  return saved;
}

export async function getAssessments() {
  return request('/api/assessments');
}

// Latest results are kept in memory. The result screens and Profile show the saved copy at once and a
// fresh copy is fetched quietly for the next visit; a new submission replaces it immediately.
const latestCache = { adhd: undefined, ef: undefined };
export function clearAssessmentCache() {
  latestCache.adhd = undefined;
  latestCache.ef = undefined;
}

async function fetchLatest(kind) {
  const base = kind === 'adhd' ? '/api/assessments' : '/api/executive-function';
  let row;
  try {
    row = (await request(`${base}/latest`))?.data ?? null; // one small row
  } catch {
    const list = (await request(base))?.data; // older backend without /latest
    row = Array.isArray(list) && list.length ? list[0] : null;
  }
  latestCache[kind] = row;
  return row;
}

export async function getLatestADHDAssessment() {
  const fresh = fetchLatest('adhd');
  if (latestCache.adhd !== undefined) {
    fresh.catch(() => {});
    return latestCache.adhd;
  }
  return fresh;
}

export async function getAssessmentHistory() {
  return (await request('/api/assessments/history'))?.data || [];
}

/* =========================================================
   EXECUTIVE FUNCTION (EF) ASSESSMENT
========================================================= */

export async function submitEFAssessment(responses) {
  const saved = await request('/api/executive-function', {
    method: 'POST',
    body: JSON.stringify({ responses }),
  });
  if (saved && saved.id) latestCache.ef = saved;
  return saved;
}

export async function getEFAssessments() {
  return request('/api/executive-function');
}

export async function getLatestEFAssessment() {
  const fresh = fetchLatest('ef');
  if (latestCache.ef !== undefined) {
    fresh.catch(() => {});
    return latestCache.ef;
  }
  return fresh;
}

export async function getEFHistory() {
  return (await request('/api/executive-function/history'))?.data || [];
}

// Remove the old submitFeedback and fetchChatHistory that used "api.post" and "api.get"
// Replace them with this:

export async function submitFeedback(messageId, rating) {
  return request('/api/feedback', {
    method: 'POST',
    body: JSON.stringify({ messageId, rating }),
  });
}

export async function fetchChatHistory(conversationId = null) {
  return request(conversationId ? `/api/ai/history?conversationId=${encodeURIComponent(conversationId)}` : '/api/ai/history');
}

/* =========================================================
   REWARDS (coins, themes, music, badges: kept on the server)
========================================================= */

const postJson = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body || {}) });

export const fetchChatSessions = () => request('/api/ai/sessions');

export const fetchRewards = () => request('/api/rewards');
export const importRewards = (local) => postJson('/api/rewards/import', local);
export const sendRewardEvent = (body) => postJson('/api/rewards/event', body);
export const unlockRewardApi = (kind, id) => postJson('/api/rewards/unlock', { kind, id });
export const selectRewardApi = (kind, id) => postJson('/api/rewards/select', { kind, id });
export const setFeaturedBadgeApi = (badgeId) => postJson('/api/rewards/featured', { badgeId });
export const markBadgesCelebratedApi = (ids) => postJson('/api/rewards/celebrated', { ids });

/* =========================================================
   API URL
========================================================= */

export { API_URL };