// src/components/common/DateField.js
//
// A date field that opens an inline calendar. It is inline (not a second Modal) so it works inside
// the Modal-based bottom sheet. `value` and `onChange` use 'YYYY-MM-DD'. Past days are disabled.

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Calendar } from 'react-native-calendars';
import { Calendar as CalendarIcon, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { sheetColors } from './SheetCompat';
import { addDays, toLocalISODate } from '../../utils/calendar';

const QUICK = [
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'In 1 week', days: 7 },
];

export default function DateField({ value, onChange, accent, disabled = false }) {
  const { theme, isDark } = useTheme();
  const c = useMemo(() => sheetColors(theme, isDark), [theme, isDark]);
  const styles = useMemo(() => makeStyles(c), [c]);
  const tint = accent || c.accent;

  const [open, setOpen] = useState(false);
  const today = toLocalISODate(new Date());
  // First day of the month on screen, used to stop going back before the current month
  const [month, setMonth] = useState(value || today);

  const label = value
    ? new Date(`${value}T00:00:00`).toLocaleDateString('en-US', {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      })
    : 'Select a date';

  const toggle = () => {
    if (!open) setMonth(value && value >= today ? value : today);
    setOpen(!open);
  };

  const pick = (iso) => {
    onChange(iso);
    setOpen(false);
  };

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        onPress={toggle}
        disabled={disabled}
        style={styles.field}
        accessibilityRole="button"
        accessibilityLabel={`Deadline: ${label}. Tap to open the calendar`}
      >
        <CalendarIcon size={17} color={tint} />
        <Text style={styles.value}>{label}</Text>
        {open ? <ChevronUp size={18} color={c.muted} /> : <ChevronDown size={18} color={c.muted} />}
      </TouchableOpacity>

      {open && !disabled && (
        <View style={styles.panel}>
          <View style={styles.quickRow}>
            {QUICK.map((q) => (
              <TouchableOpacity key={q.label} style={styles.chip} onPress={() => pick(addDays(today, q.days))}>
                <Text style={styles.chipText}>{q.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Calendar
            key={`${isDark}-${tint}`} // the library reads its theme only when it mounts
            initialDate={month}
            minDate={today}
            firstDay={1}
            enableSwipeMonths
            disableAllTouchEventsForDisabledDays
            disableArrowLeft={month.slice(0, 7) <= today.slice(0, 7)}
            onMonthChange={(d) => setMonth(d.dateString)}
            onDayPress={(d) => pick(d.dateString)}
            markedDates={value ? { [value]: { selected: true, selectedColor: tint } } : {}}
            theme={{
              calendarBackground: 'transparent',
              monthTextColor: c.text,
              dayTextColor: c.text,
              textSectionTitleColor: c.muted,
              textDisabledColor: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.28)',
              arrowColor: c.text,
              disabledArrowColor: c.fieldBorder,
              todayTextColor: tint,
              selectedDayTextColor: '#FFFFFF',
              textMonthFontWeight: '800',
            }}
          />
        </View>
      )}
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  wrap: { marginBottom: 8 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: c.fieldBorder, backgroundColor: c.field },
  value: { flex: 1, color: c.text, fontSize: 15 },
  panel: { marginTop: 8, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: c.fieldBorder, backgroundColor: c.field },
  quickRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  chip: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: c.fieldBorder },
  chipText: { color: c.text, fontSize: 12, fontWeight: '700' },
});