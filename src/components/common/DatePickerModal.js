// src/components/common/DatePickerModal.js
//
// A pop-up month calendar for jumping to any day, past or future. `value` is 'YYYY-MM-DD'.

import React from 'react';
import { Modal, Pressable, StyleSheet } from 'react-native';
import { Calendar } from 'react-native-calendars';
import { useTheme } from '../../contexts/ThemeContext';
import { sheetColors } from './SheetCompat';

export default function DatePickerModal({ visible, value, onSelect, onClose }) {
  const { theme, isDark } = useTheme();
  const c = sheetColors(theme, isDark);

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        {/* Swallows taps so touching the card does not close the pop-up */}
        <Pressable style={[styles.card, { backgroundColor: c.bg }]} onPress={() => {}}>
          <Calendar
            key={isDark ? 'dark' : 'light'}
            initialDate={value}
            firstDay={0}
            enableSwipeMonths
            onDayPress={(d) => {
              onSelect(d.dateString);
              onClose();
            }}
            markedDates={{ [value]: { selected: true, selectedColor: c.accent } }}
            theme={{
              calendarBackground: 'transparent',
              monthTextColor: c.text,
              dayTextColor: c.text,
              textSectionTitleColor: c.muted,
              textDisabledColor: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.28)',
              arrowColor: c.text,
              todayTextColor: c.accent,
              selectedDayTextColor: '#FFFFFF',
              textMonthFontWeight: '800',
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.6)' },
  card: { borderRadius: 20, padding: 10 },
});