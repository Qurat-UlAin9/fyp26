// src/screens/Reports/ReportsScreen.js   ("My Insights")
//
// One calm, scrollable summary of how the user is doing, built from data the app already holds
// (tasks, habits, focus sessions, mood logs) plus the saved screening results.
// Every colour comes from the app theme, so it follows light, dark and each unlocked theme.
//
// Order is deliberate for ADHD: the headline numbers and a few plain-language insights come first,
// details sit below one topic per card, and a card only shows a chart when there is enough data.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData, todayISO } from '../../contexts/AppDataContext';
import { getAssessmentHistory, getEFHistory, getMoodLogs } from '../../services/api';
import { buildReport, screeningSeries, moodWord } from '../../utils/insights';

const RANGES = [
  { days: 7, label: '7 days' },
  { days: 14, label: '14 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

// Meaning colours that read on light and dark themes
const GOOD = '#10B981';
const WARN = '#F59E0B';
const INFO = '#06B6D4';
const TONE = { positive: GOOD, attention: WARN, info: INFO, neutral: '#94A3B8' };

const MOOD_EMOJI = {
  Calm: '😌', Happy: '😊', Excited: '🤩', Neutral: '😐', Anxious: '😟',
  Overwhelmed: '😵', Frustrated: '😤', Angry: '😠', Sad: '😢',
};

const shortDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric' });
};
const pct = (v) => (v === null || v === undefined ? '–' : `${v}%`);

// 90 days of bars is unreadable: group into weeks above a month
function bucket(perDay, how) {
  if (perDay.length <= 31) return perDay.map((d) => ({ label: d.iso, value: d.value || 0 }));
  const out = [];
  for (let i = 0; i < perDay.length; i += 7) {
    const chunk = perDay.slice(i, i + 7);
    const vals = chunk.map((d) => d.value).filter((v) => v !== null);
    const sum = vals.reduce((a, b) => a + b, 0);
    out.push({ label: chunk[0].iso, value: how === 'avg' ? (vals.length ? sum / vals.length : 0) : sum });
  }
  return out;
}

/* ───────────────────────── charts (react-native-svg) ───────────────────────── */

function useWidth() {
  const [w, setW] = useState(0);
  const onLayout = useCallback((e) => setW(Math.round(e.nativeEvent.layout.width)), []);
  return [w, onLayout];
}

function BarChart({ data, color, track, label, height = 96, max }) {
  const [w, onLayout] = useWidth();
  const top = max || Math.max(1, ...data.map((d) => d.value));
  const gap = data.length > 20 ? 2 : 5;
  const barW = w && data.length ? Math.max(2, (w - gap * (data.length - 1)) / data.length) : 0;
  return (
    <View onLayout={onLayout} accessibilityLabel={label}>
      {w > 0 && (
        <Svg width={w} height={height}>
          {data.map((d, i) => {
            const h = Math.max(d.value > 0 ? 4 : 2, (d.value / top) * (height - 4));
            return (
              <Rect
                key={`${d.label}-${i}`}
                x={i * (barW + gap)}
                y={height - h}
                width={barW}
                height={h}
                rx={Math.min(4, barW / 2)}
                fill={d.value > 0 ? color : track}
              />
            );
          })}
        </Svg>
      )}
      {data.length > 0 && (
        <View style={styles.axisRow}>
          <Text style={[styles.axis, { color: track }]}>{shortDate(data[0].label)}</Text>
          <Text style={[styles.axis, { color: track }]}>{shortDate(data[data.length - 1].label)}</Text>
        </View>
      )}
    </View>
  );
}

// Line with gaps for days without data
function LineChart({ points, color, grid, min = 1, max = 5, height = 110, label }) {
  const [w, onLayout] = useWidth();
  const pad = 8;
  const n = points.length;
  const x = (i) => (n <= 1 ? w / 2 : pad + (i * (w - pad * 2)) / (n - 1));
  const y = (v) => height - pad - ((v - min) / (max - min)) * (height - pad * 2);
  const segs = [];
  let cur = [];
  points.forEach((p, i) => {
    if (p.value === null || p.value === undefined) {
      if (cur.length) segs.push(cur);
      cur = [];
    } else cur.push([x(i), y(p.value)]);
  });
  if (cur.length) segs.push(cur);
  return (
    <View onLayout={onLayout} accessibilityLabel={label}>
      {w > 0 && (
        <Svg width={w} height={height}>
          {[0, 0.5, 1].map((t) => (
            <Line key={t} x1={0} x2={w} y1={pad + t * (height - pad * 2)} y2={pad + t * (height - pad * 2)} stroke={grid} strokeWidth={1} />
          ))}
          {segs.map((seg, i) =>
            seg.length > 1 ? (
              <Path key={i} d={seg.map(([px, py], k) => `${k ? 'L' : 'M'}${px},${py}`).join(' ')} stroke={color} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            ) : null
          )}
          {segs.flat().length <= 40 && segs.flat().map(([px, py], i) => <Circle key={i} cx={px} cy={py} r={3.5} fill={color} />)}
        </Svg>
      )}
      {n > 0 && (
        <View style={styles.axisRow}>
          <Text style={[styles.axis, { color: grid }]}>{shortDate(points[0].iso)}</Text>
          <Text style={[styles.axis, { color: grid }]}>{shortDate(points[n - 1].iso)}</Text>
        </View>
      )}
    </View>
  );
}

function Ring({ value, size = 64, color, track, children }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        {value !== null && value !== undefined && (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${(v / 100) * c} ${c}`}
            strokeLinecap="round"
            rotation={-90}
            origin={`${size / 2}, ${size / 2}`}
          />
        )}
      </Svg>
      {children}
    </View>
  );
}

/* ───────────────────────── building blocks ───────────────────────── */

function Card({ theme, title, subtitle, children, right }) {
  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.cardHead}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>{title}</Text>
          {subtitle ? <Text style={[styles.cardSub, { color: theme.textSecondary }]}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

function Empty({ theme, text }) {
  return <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>{text}</Text>;
}

function Delta({ now, before, unit = '', theme }) {
  if (now === null || now === undefined || before === null || before === undefined) return null;
  const d = Math.round((now - before) * 10) / 10;
  if (d === 0) return <Text style={[styles.delta, { color: theme.textSecondary }]}>same as before</Text>;
  return (
    <Text style={[styles.delta, { color: d > 0 ? GOOD : WARN }]}>
      {d > 0 ? '▲' : '▼'} {Math.abs(d)}
      {unit}
    </Text>
  );
}

function Kpi({ theme, grad, label, value, children }) {
  return (
    <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.kpi}>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiValue}>{value}</Text>
      {children}
    </LinearGradient>
  );
}

/* ───────────────────────── screen ───────────────────────── */

export default function ReportsScreen({ navigation }) {
  const { theme } = useTheme();
  const { tasks, habits, focusSessions, moodLogs: ctxMood } = useAppData();
  const [days, setDays] = useState(7);
  const [pickedRange, setPickedRange] = useState(false);
  const [extraMood, setExtraMood] = useState([]);
  const [screening, setScreening] = useState({ adhd: [], ef: [] });
  const [refreshing, setRefreshing] = useState(false);

  const palette = theme.cards || [];
  const accent = theme.accentGradient[0];
  const track = theme.mode === 'dark' || theme.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.14)';
  const grid = track;

  const loadScreening = useCallback(async () => {
    try {
      const [a, e] = await Promise.all([getAssessmentHistory().catch(() => []), getEFHistory().catch(() => [])]);
      setScreening(screeningSeries(a, e));
    } catch {
      /* the screening card just stays empty */
    }
  }, []);

  useEffect(() => {
    loadScreening();
  }, [loadScreening]);

  // The app only keeps the last 30 days of mood check-ins in memory: ask for the full 90 here
  useEffect(() => {
    getMoodLogs({ days: 90, limit: 500 })
      .then((res) => setExtraMood(Array.isArray(res?.data) ? res.data : []))
      .catch(() => undefined);
  }, []);

  const moodLogs = useMemo(() => {
    const seen = new Set();
    return [...(ctxMood || []), ...extraMood].filter((m) => {
      const k = m.id ?? `${m.logged_at}-${m.mood}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [ctxMood, extraMood]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadScreening();
    setRefreshing(false);
  }, [loadScreening]);

  const today = todayISO();
  const report = useMemo(
    () => buildReport({ tasks, habits, focusSessions, moodLogs, days, today }),
    [tasks, habits, focusSessions, moodLogs, days, today]
  );

  // Nothing in the last 7 days? Open on the shortest range that actually has data.
  useEffect(() => {
    if (pickedRange || report.hasData) return;
    for (const d of [14, 30, 90]) {
      if (buildReport({ tasks, habits, focusSessions, moodLogs, days: d, today }).hasData) {
        setDays(d);
        return;
      }
    }
  }, [report.hasData, pickedRange, tasks, habits, focusSessions, moodLogs, today]);

  const { tasks: T, focus: F, habits: H, mood: M, prev } = report;
  const adhd = screening.adhd;
  const ef = screening.ef;
  const lastA = adhd[adhd.length - 1];
  const prevA = adhd.length > 1 ? adhd[adhd.length - 2] : null;

  return (
    <LinearGradient colors={theme.background} style={styles.flex}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={accent} />}
      >
        <Text style={[styles.hello, { color: theme.textSecondary }]}>
          {report.hasData ? 'Here is how you have been doing' : 'Nothing recorded in this range yet. Try a longer one.'}
        </Text>
        <Text style={[styles.loaded, { color: theme.textSecondary }]}>
          Loaded: {tasks.length} tasks · {habits.length} habits · {moodLogs.length} mood check-ins
        </Text>

        {/* range */}
        <View style={styles.chips}>
          {RANGES.map((r) => {
            const on = r.days === days;
            return (
              <TouchableOpacity
                key={r.days}
                onPress={() => { setPickedRange(true); setDays(r.days); }}
                style={[styles.chip, { borderColor: on ? accent : theme.border, backgroundColor: on ? accent : theme.card }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={{ color: on ? '#FFFFFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{r.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* headline numbers */}
        <View style={styles.kpiGrid}>
          <Kpi theme={theme} grad={palette[0] || [accent, accent]} label="Tasks done" value={pct(T.rate)}>
            <Text style={styles.kpiSub}>{T.total ? `${T.completed} of ${T.total}` : 'no tasks in range'}</Text>
            <Delta now={T.rate} before={prev.tasksRate} unit=" pts" theme={{ textSecondary: '#FFFFFF' }} />
          </Kpi>
          <Kpi theme={theme} grad={palette[1] || [accent, accent]} label="Focus time" value={F.minutes ? `${F.minutes}m` : '–'}>
            <Text style={styles.kpiSub}>{F.sessions ? `${F.sessions} session${F.sessions === 1 ? '' : 's'}` : 'no sessions yet'}</Text>
          </Kpi>
          <Kpi theme={theme} grad={palette[2] || [accent, accent]} label="Habits" value={pct(H.rate)}>
            <Text style={styles.kpiSub}>{H.bestStreak ? `🔥 best streak ${H.bestStreak}d` : 'check-ins kept'}</Text>
          </Kpi>
          <Kpi theme={theme} grad={palette[3] || [accent, accent]} label="Mood" value={M.avg !== null ? moodWord(M.avg) : '–'}>
            <Text style={styles.kpiSub}>{M.count ? `${M.count} check-in${M.count === 1 ? '' : 's'}` : 'no check-ins yet'}</Text>
          </Kpi>
        </View>

        {/* insights */}
        {report.insights.length > 0 && (
          <Card theme={theme} title="What stands out">
            {report.insights.map((ins, i) => (
              <View key={i} style={styles.insightRow}>
                <View style={[styles.dot, { backgroundColor: TONE[ins.tone] || TONE.neutral }]} />
                <Text style={[styles.insightText, { color: theme.text }]}>{ins.text}</Text>
              </View>
            ))}
          </Card>
        )}

        {/* tasks */}
        <Card
          theme={theme}
          title="Tasks"
          subtitle="Tasks finished each day"
          right={
            <Ring value={T.rate} color={palette[0]?.[0] || accent} track={track}>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14 }}>{pct(T.rate)}</Text>
            </Ring>
          }
        >
          {T.total === 0 && T.perDay.every((d) => d.value === 0) ? (
            <Empty theme={theme} text="Add a task with a due date and finish it. Your completion rate shows up here." />
          ) : (
            <>
              <BarChart data={bucket(T.perDay, 'sum')} color={palette[0]?.[0] || accent} track={track} label="Tasks finished per day" />
              <Text style={[styles.note, { color: theme.textSecondary }]}>
                {T.onTimeRate !== null ? `${T.onTimeRate}% of finished tasks were done by their due time.` : 'Finished tasks will show whether they were on time.'}
              </Text>
            </>
          )}
        </Card>

        {/* focus */}
        <Card theme={theme} title="Focus" subtitle="Minutes focused each day">
          {F.minutes === 0 ? (
            <Empty theme={theme} text="Start a focus session from the Focus tab. Every minute you stay with it is counted here." />
          ) : (
            <>
              <BarChart data={bucket(F.perDay, 'sum')} color={palette[1]?.[0] || accent} track={track} label="Focus minutes per day" />
              <Text style={[styles.note, { color: theme.textSecondary }]}>
                {F.avgMinutes ? `Average session ${F.avgMinutes} min.` : ''}
                {F.moodShift !== null ? `  Mood after a session is ${F.moodShift > 0 ? '+' : ''}${F.moodShift} on the 1–5 scale.` : ''}
              </Text>
            </>
          )}
        </Card>

        {/* habits */}
        <Card theme={theme} title="Habits" subtitle="Share of check-ins completed">
          {H.daysTracked === 0 ? (
            <Empty theme={theme} text="Tick a habit and its history starts building here, one day at a time." />
          ) : (
            <>
              {H.daysTracked >= 3 && <LineChart points={H.perDay} color={palette[2]?.[0] || accent} grid={grid} min={0} max={100} height={90} label="Habit completion per day" />}
              {H.perHabit.slice(0, 6).map((h) => (
                <View key={h.id} style={{ marginTop: 10 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.habitName, { color: theme.text }]} numberOfLines={1}>{h.name}</Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                      {pct(h.rate)}
                      {h.streak > 1 ? `  ·  🔥${h.streak}` : ''}
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: track }]}>
                    <View style={[styles.barFill, { width: `${h.rate || 0}%`, backgroundColor: palette[2]?.[0] || accent }]} />
                  </View>
                </View>
              ))}
              {H.daysTracked < days && (
                <Text style={[styles.note, { color: theme.textSecondary }]}>
                  History covers {H.daysTracked} day{H.daysTracked === 1 ? '' : 's'} so far; it grows as you use the app.
                </Text>
              )}
            </>
          )}
        </Card>

        {/* mood */}
        <Card theme={theme} title="Mood" subtitle="Daily average, 1 (very low) to 5 (great)">
          {M.count === 0 ? (
            <Empty theme={theme} text="Use the mood check-in on Home. Patterns and what lifts your mood appear after a few entries." />
          ) : (
            <>
              <LineChart points={M.perDay} color={palette[3]?.[0] || accent} grid={grid} label="Mood per day" />
              <View style={styles.moodChips}>
                {M.distribution.slice(0, 6).map(([name, count]) => (
                  <View key={name} style={[styles.moodChip, { borderColor: theme.border }]}>
                    <Text style={{ fontSize: 15 }}>{MOOD_EMOJI[name] || '🙂'}</Text>
                    <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700', marginLeft: 6 }}>{name} · {count}</Text>
                  </View>
                ))}
              </View>
            </>
          )}
        </Card>

        {/* screening */}
        <Card theme={theme} title="Screening over time" subtitle="Your questionnaire results, newest on the right">
          {adhd.length === 0 && ef.length === 0 ? (
            <Empty theme={theme} text="Take the ADHD screening or the Executive Function assessment from Home. Retaking it later shows whether things are changing." />
          ) : (
            <>
              {adhd.length > 0 && (
                <View style={{ marginBottom: 12 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.habitName, { color: theme.text }]}>ADHD screening score</Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                      {lastA.value}%{prevA ? `  (${lastA.value - prevA.value >= 0 ? '+' : ''}${lastA.value - prevA.value} since ${shortDate(prevA.iso)})` : ''}
                    </Text>
                  </View>
                  {adhd.length > 1 ? (
                    <LineChart points={adhd.map((p) => ({ iso: p.iso, value: p.value }))} color={palette[4]?.[0] || accent} grid={grid} min={0} max={100} height={80} label="ADHD screening over time" />
                  ) : (
                    <Text style={[styles.note, { color: theme.textSecondary }]}>One result so far. Retake it in a few weeks to see the trend.</Text>
                  )}
                </View>
              )}
              {ef.length > 0 && (
                <View>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.habitName, { color: theme.text }]}>Executive function (average)</Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>{ef[ef.length - 1].value}/100</Text>
                  </View>
                  {ef.length > 1 && <LineChart points={ef} color={palette[1]?.[0] || accent} grid={grid} min={0} max={100} height={80} label="Executive function over time" />}
                </View>
              )}
            </>
          )}
          <TouchableOpacity onPress={() => navigation.navigate('AssessmentResult')} style={{ marginTop: 12 }}>
            <Text style={{ color: accent, fontWeight: '700', fontSize: 13 }}>View latest ADHD result ›</Text>
          </TouchableOpacity>
        </Card>

        <Text style={[styles.disclaimer, { color: theme.textSecondary }]}>
          These numbers describe your own patterns. They are not a diagnosis. ADHD is diagnosed by a clinician, usually after
          several symptoms have lasted for months in more than one setting. If your results or your days keep feeling hard, share
          this screen with a doctor or therapist.
        </Text>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, paddingTop: 28, paddingBottom: 120 },
  loaded: { fontSize: 11, marginTop: -6, marginBottom: 10 },
  hello: { fontSize: 14, fontWeight: '600', marginBottom: 12 },
  chips: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  chip: { borderWidth: 1, borderRadius: 14, paddingVertical: 7, paddingHorizontal: 14 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  kpi: { flexGrow: 1, flexBasis: '47%', borderRadius: 20, padding: 14, minHeight: 112 },
  kpiLabel: { color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '700' },
  kpiValue: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', marginTop: 4 },
  kpiSub: { color: 'rgba(255,255,255,0.92)', fontSize: 12, fontWeight: '600', marginTop: 2 },
  delta: { fontSize: 11, fontWeight: '800', marginTop: 3, color: '#FFFFFF' },
  card: { borderWidth: 1, borderRadius: 20, padding: 16, marginBottom: 14 },
  cardHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  cardSub: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  axis: { fontSize: 10, fontWeight: '600' },
  note: { fontSize: 12.5, lineHeight: 18, marginTop: 10 },
  insightRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, marginRight: 10 },
  insightText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  habitName: { fontSize: 13, fontWeight: '700', flexShrink: 1, marginRight: 8 },
  barTrack: { height: 8, borderRadius: 4, marginTop: 6, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  moodChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  moodChip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingVertical: 5, paddingHorizontal: 10 },
  disclaimer: { fontSize: 11.5, lineHeight: 17, marginTop: 4, textAlign: 'center' },
});
