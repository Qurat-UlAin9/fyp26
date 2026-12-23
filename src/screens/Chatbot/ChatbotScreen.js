import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, ActivityIndicator, Platform, Modal, Keyboard, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Send, Plus, History, X } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { sendChatMessage, fetchChatHistory, fetchChatSessions } from '../../services/api';
import MessageBubble from '../../components/chatbot/MessageBubble';
import Toast from 'react-native-toast-message';
import { setCoachReturn, openCoachLink, takeCoachEvent, subscribeCoachEvent } from '../../utils/coachNav';

const STARTER_OPTIONS = ["I'm overwhelmed", 'Help me start a task', "I'm feeling low", 'Just chatting'];

// Survives screen remounts, so an "Ask coach" start message is never sent twice
const globalCoachKey = { current: null };

// Turns any failure into a short, friendly line for the chat screen
function friendlyChatError(err) {
  const msg = String(err?.message || '');
  if (/cannot connect to backend|network request failed|failed to fetch|network error|aborted/i.test(msg)) {
    return "Can't reach the server. Check your internet connection and try again.";
  }
  if (/not authenticated|session|expired|unauthor|status 401/i.test(msg)) {
    return 'Your session has expired. Please sign in again.';
  }
  if (msg && msg.length <= 160 && !/^request failed with status/i.test(msg)) return msg;
  return 'Something went wrong. Please try again.';
}

// On Android edge-to-edge the window does not resize for the keyboard, so measure how much of this
// screen the keyboard covers and pad the bottom by exactly that (no double counting with tab bars).
function useKeyboardOverlap(boxRef) {
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = (e) => {
      const kbTop = e?.endCoordinates?.screenY ?? Dimensions.get('screen').height - (e?.endCoordinates?.height || 0);
      const box = boxRef.current;
      if (box && box.measureInWindow) {
        box.measureInWindow((x, y, w, h) => setOverlap(Math.max(0, Math.round(y + h - kbTop))));
      } else setOverlap(e?.endCoordinates?.height || 0);
    };
    const a = Keyboard.addListener(showEv, onShow);
    const b = Keyboard.addListener(hideEv, () => setOverlap(0));
    return () => { a.remove(); b.remove(); };
  }, [boxRef]);
  return overlap;
}

export default function ChatbotScreen({ route }) {
  const themeCtx = useTheme();
  const { theme, isDark } = themeCtx;
  const themeRef = useRef(themeCtx); // latest rewards state, readable from async code
  themeRef.current = themeCtx;
  const { profile, refreshData } = useAppData();
  const navigation = useNavigation();
  const displayName = profile?.name || 'Friend';
  const mode = route?.params?.context;

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState(null);
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState(null);
  const listRef = useRef(null);
  const boxRef = useRef(null);
  const kbOverlap = useKeyboardOverlap(boxRef);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  // one chat per step: asking the coach about the same step again returns to that chat
  const stepChats = useRef({});
  // the last message that failed to get an answer, so "Try again" can resend it
  const lastAttemptRef = useRef(null);

  const makeStarter = () => {
    const starterText =
      mode === 'reframing'
        ? `Hey ${displayName}, let's look at those thoughts together. What's on your mind?`
        : `Hey ${displayName} 🌿 I'm here with you. What feels hardest right now?`;
    return [{ id: 'starter', role: 'ai', text: starterText, options: STARTER_OPTIONS }];
  };

  const mapMessages = (rows) =>
    rows.map((m) => ({
      id: m.id,
      dbId: m.id,
      role: m.sender === 'assistant' ? 'ai' : 'user',
      text: m.message,
      rating: m.rating ?? null,
      options: m.metadata?.options || null,
      links: m.metadata?.links || null,
      fromOption: !!m.metadata?.fromOption,
    }));

  // Load the live session (the server returns an empty chat once a session has been quiet for hours)
  const loadSession = useCallback(async (id = null) => {
    setLoadingHistory(true);
    try {
      const res = await fetchChatHistory(id);
      if (res?.data?.messages?.length > 0) {
        setConversationId(res.data.conversationId);
        setMessages(mapMessages(res.data.messages));
      } else {
        setConversationId(null);
        setMessages(makeStarter());
      }
    } catch (err) {
      console.warn('Failed to load history', err);
      setConversationId(null);
      setMessages(makeStarter());
    } finally {
      setLoadingHistory(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const startNewChat = useCallback(() => {
    setConversationId(null);
    setError(null);
    lastAttemptRef.current = null;
    setMessages(makeStarter());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayName, mode]);

  const openSessions = useCallback(async () => {
    setSessionsOpen(true);
    try {
      const res = await fetchChatSessions();
      setSessions(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setSessions([]);
    }
  }, []);

  // The coach changed rewards on the server (earned coins, bought or switched something):
  // reload them, show what happened, and start music if asked to
  const handleRewardsChanged = async (changes) => {
    await themeRef.current.refreshRewards();
    const earned = changes.reduce((sum, c) => sum + (c.earned || 0), 0);
    const unlocked = changes.find((c) => c.unlocked)?.unlocked;
    const song = changes.find((c) => c.play);
    if (earned > 0) {
      Toast.show({ type: 'success', text1: `+${earned} 🪙 earned`, text2: 'Added by your coach' });
    }
    if (unlocked) {
      setTimeout(() => {
        Toast.show({ type: 'success', text1: `Unlocked: ${unlocked.name} 🎉`, text2: `-${unlocked.cost} 🪙` });
      }, earned > 0 ? 2400 : 0);
    }
    if (song) {
      // wait for the new track to be selected; do not pause a track that is already playing
      setTimeout(() => {
        const t = themeRef.current;
        if (t.selectedSoundId !== song.soundId) return;
        if (t.isSoundPlaying) return;
        t.toggleSoundPlayback();
      }, 700);
    }
  };

  // overrideText is set when the user taps an option chip.
  // isRetry is true when "Try again" resends a message whose bubble is already on screen.
  const sendMessage = async (overrideText, fromOption = false, context = null, forcedConversationId = undefined, isRetry = false) => {
    const userText = (typeof overrideText === 'string' ? overrideText : input).trim();
    if (!userText || sending) return;

    if (!isRetry) {
      const userMsg = { id: Date.now().toString(), role: 'user', text: userText, fromOption };
      setMessages((prev) => [...prev, userMsg]);
    }
    setInput('');
    setSending(true);
    setError(null);

    const activeId = forcedConversationId !== undefined ? forcedConversationId : conversationId;

    try {
      const response = await sendChatMessage(activeId, userText, fromOption, context);
      const { conversationId: returnedId, reply, toolCalls, messageId, options, links, appActions, degraded } = response.data;

      // the server may start a new session (idle gap), so always follow the id it returns
      if (returnedId && returnedId !== conversationId) setConversationId(returnedId);
      if (context?.subtaskId && returnedId) stepChats.current[context.subtaskId] = returnedId;

      // The coach could not answer (network or AI service problem): show why and offer "Try again"
      if (degraded) {
        lastAttemptRef.current = { userText, fromOption, context, forcedConversationId: returnedId || activeId };
        setError(reply || 'Something went wrong. Please try again.');
        return;
      }
      lastAttemptRef.current = null;

      let focusAction = null;
      if (Array.isArray(toolCalls)) {
        const focusCall = toolCalls.find((tc) => tc.name === 'start_focus_session');
        if (focusCall && focusCall.args) {
          focusAction = {
            minutes: focusCall.args.planned_minutes || 25,
            taskTitle: focusCall.args.task_title || null,
            sessionType: focusCall.args.session_type || 'Focus',
          };
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: messageId || `${Date.now()}-ai`,
          dbId: messageId,
          role: 'ai',
          text: reply,
          focusAction,
          options: Array.isArray(options) && options.length > 0 ? options : null,
          links: Array.isArray(links) && links.length > 0 ? links : null,
        },
      ]);

      // The coach earned coins / bought / switched something for the user (saved on the server)
      const rewardChanges = Array.isArray(appActions) ? appActions.filter((a) => a.type === 'rewards_changed') : [];
      if (rewardChanges.length > 0) {
        handleRewardsChanged(rewardChanges).catch(() => undefined);
      }

      const changedData =
        Array.isArray(toolCalls) && toolCalls.some((tc) => tc.name !== 'present_options');
      if (changedData && typeof refreshData === 'function') {
        refreshData().catch(() => undefined);
      }
    } catch (err) {
      console.warn('Chat send failed:', err?.message || err);
      lastAttemptRef.current = { userText, fromOption, context, forcedConversationId: activeId };
      setError(friendlyChatError(err));
    } finally {
      setSending(false);
    }
  };

  const retryLast = () => {
    const a = lastAttemptRef.current;
    if (!a || sending) return;
    sendMessage(a.userText, a.fromOption, a.context, a.forcedConversationId, true);
  };

  // An exercise (or other screen) left a message for the coach: send it as soon as the chat is shown
  const sendRef = useRef(null);
  sendRef.current = sendMessage;
  useEffect(() => {
    if (loadingHistory) return undefined;
    const deliver = () => {
      const ev = takeCoachEvent();
      if (ev && sendRef.current) sendRef.current(ev, true);
    };
    deliver();
    const offFocus = navigation.addListener('focus', deliver);
    // e.g. the badge celebration asks the coach to congratulate while the chat is already open
    const offEvent = subscribeCoachEvent(() => {
      if (navigation.isFocused()) deliver();
    });
    return () => {
      offFocus();
      offEvent();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingHistory]);

  // Back on the chat: the floating "Back to coach" chip is no longer needed
  useEffect(() => {
    setCoachReturn(false);
    const unsub = navigation.addListener('focus', () => setCoachReturn(false));
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Opened from "Ask coach" on a subtask: start the conversation about that step
  const coachContext = route?.params?.coachContext;
  const handledCoachKey = globalCoachKey;
  useEffect(() => {
    if (loadingHistory || !coachContext) return;
    const key = route?.params?._ts || coachContext.subtaskId;
    if (handledCoachKey.current === key) return;
    handledCoachKey.current = key;
    navigation.setParams({ coachContext: undefined, _ts: undefined });
    // A different step is a different conversation: start it clean (no old messages, no old context).
    // The same step again goes back to its own chat.
    const existing = stepChats.current[coachContext.subtaskId];
    if (existing) {
      loadSession(existing).then(() =>
        sendRef.current?.(`Help me with this step: "${coachContext.subtaskTitle}"`, true, coachContext, existing)
      );
    } else {
      setConversationId(null);
      setMessages([]);
      sendRef.current?.(`Help me with this step: "${coachContext.subtaskTitle}"`, true, coachContext, null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingHistory, coachContext]);

  const handleKeyPress = (e) => {
    if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleStartFocus = (focusAction) => {
    // Focus is a bottom tab inside MainTabs, so it must be reached through it
    navigation.navigate('MainTabs', { screen: 'Focus', params: { autoStartConfig: focusAction } });
  };

  // --- list performance: stable callbacks + memoized bubbles + inverted list ---
  const reversed = useMemo(() => [...messages].reverse(), [messages]);
  const lastId = messages.length ? messages[messages.length - 1].id : null;
  const keyOf = useCallback((item) => String(item.id), []);
  const onPick = useCallback((opt) => sendRef.current?.(opt, true), []);
  const onLink = useCallback((link) => openCoachLink(navigation, link.key), [navigation]);
  const renderItem = useCallback(
    ({ item }) => (
      <MessageBubble
        item={item}
        onStartFocus={handleStartFocus}
        showOptions={item.id === lastId && !sending}
        onPickOption={onPick}
        onOpenLink={onLink}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lastId, sending, onPick, onLink]
  );

  if (loadingHistory) {
    return (
      <LinearGradient colors={theme.background} style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.accentGradient[0]} />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={theme.background} style={styles.container}>
      <View ref={boxRef} collapsable={false} style={{ flex: 1, paddingBottom: kbOverlap }}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={startNewChat} style={[styles.topBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <Plus size={14} color={theme.text} />
          <Text style={[styles.topBtnText, { color: theme.text }]}>New chat</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={openSessions} style={[styles.topBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <History size={14} color={theme.text} />
          <Text style={[styles.topBtnText, { color: theme.text }]}>Earlier chats</Text>
        </TouchableOpacity>
      </View>

      {/* Inverted list: newest message at the bottom without scrolling code, and only visible rows are drawn */}
      <FlatList
        ref={listRef}
        inverted
        data={reversed}
        keyExtractor={keyOf}
        renderItem={renderItem}
        contentContainerStyle={styles.messages}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          sending ? (
            <View style={[styles.bubble, styles.aiBubble, { backgroundColor: theme.surface }]}>
              <ActivityIndicator size="small" color={theme.textSecondary} />
            </View>
          ) : null
        }
      />

      <Modal transparent animationType="fade" visible={sessionsOpen} onRequestClose={() => setSessionsOpen(false)}>
        <TouchableOpacity style={styles.modalBg} activeOpacity={1} onPress={() => setSessionsOpen(false)}>
          <View style={[styles.sessionsCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sessionsHead}>
              <Text style={[styles.sessionsTitle, { color: theme.text }]}>Earlier chats</Text>
              <TouchableOpacity onPress={() => setSessionsOpen(false)} hitSlop={10}>
                <X size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
            {sessions.length === 0 ? (
              <Text style={{ color: theme.textSecondary, paddingVertical: 12 }}>No earlier chats yet.</Text>
            ) : (
              sessions.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.sessionRow, { borderColor: theme.border }]}
                  onPress={() => {
                    setSessionsOpen(false);
                    loadSession(c.id);
                  }}
                >
                  <Text style={[styles.sessionName, { color: theme.text }]} numberOfLines={1}>
                    {c.title || 'Chat'}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 11 }}>
                    {new Date(c.created_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {error ? (
        <View style={styles.errorRow}>
          <Text style={styles.errorText}>{error}</Text>
          {lastAttemptRef.current ? (
            <TouchableOpacity
              onPress={retryLast}
              disabled={sending}
              style={[styles.retryBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
            >
              <Text style={[styles.retryText, { color: theme.text }]}>Try again</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.inputRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <TextInput
          style={[styles.input, { color: theme.text }]}
          placeholder="Message your AI coach..."
          placeholderTextColor={theme.textSecondary}
          value={input}
          onChangeText={setInput}
          onKeyPress={handleKeyPress}
          onSubmitEditing={() => sendMessage()}
          blurOnSubmit={false}
          multiline
          editable={!sending}
        />
        <TouchableOpacity onPress={() => sendMessage()} style={[styles.sendBtn, { backgroundColor: theme.accentGradient[0] }]} disabled={sending}>
          <Send color="#FFFFFF" size={18} />
        </TouchableOpacity>
      </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 10 },
  topBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 12 },
  topBtnText: { fontSize: 12, fontWeight: '700' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  sessionsCard: { borderRadius: 20, borderWidth: 1, padding: 16, maxHeight: '70%' },
  sessionsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sessionsTitle: { fontSize: 16, fontWeight: '800' },
  sessionRow: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  sessionName: { fontSize: 14, fontWeight: '600' },
  messages: { padding: 16, paddingTop: 12 },
  bubble: { maxWidth: '84%', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 10 },
  aiBubble: { alignSelf: 'flex-start', borderBottomLeftRadius: 6, borderWidth: 1, borderColor: 'rgba(148,163,184,0.2)' },
  errorRow: { alignItems: 'center', marginBottom: 4, paddingHorizontal: 16 },
  errorText: { color: '#EF4444', fontSize: 12, textAlign: 'center', marginBottom: 4 },
  retryBtn: { borderWidth: 1, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 16, marginBottom: 4 },
  retryText: { fontSize: 12, fontWeight: '700' },
  inputRow: { marginHorizontal: 12, marginBottom: 12, marginTop: 4, borderRadius: 16, padding: 8, flexDirection: 'row', alignItems: 'flex-end', borderWidth: 1, borderColor: 'rgba(148,163,184,0.2)' },
  input: { flex: 1, maxHeight: 90, fontSize: 14, paddingHorizontal: 10, paddingVertical: 10 },
  sendBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#7C3AED' },
});