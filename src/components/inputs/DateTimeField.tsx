import { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useAppTheme } from '@src/contexts/ThemeContext';
import {
  formatDateFieldValue,
  parseDateFieldValue,
  serializeDateFieldValue,
  type DateFieldMode,
} from '@src/utils/dateTime';

type DateTimeFieldProps = {
  label: string;
  mode: DateFieldMode;
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
  clearable?: boolean;
  maximumDate?: Date;
};

const weekdays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export function DateTimeField({
  label,
  mode,
  value,
  onChange,
  disabled = false,
  clearable = false,
  maximumDate,
}: DateTimeFieldProps) {
  const { theme } = useAppTheme();
  const [visible, setVisible] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [visibleMonth, setVisibleMonth] = useState(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  const valueLabel = formatDateFieldValue(value, mode);

  function openPicker() {
    const initialDate = parseDateFieldValue(value, mode) ?? new Date();
    setSelectedDate(initialDate);
    setVisibleMonth(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
    setVisible(true);
  }

  function changeMonth(amount: number) {
    setVisibleMonth(
      (current) => new Date(current.getFullYear(), current.getMonth() + amount, 1)
    );
  }

  function selectDay(day: number) {
    setSelectedDate(
      (current) =>
        new Date(
          visibleMonth.getFullYear(),
          visibleMonth.getMonth(),
          day,
          current.getHours(),
          current.getMinutes()
        )
    );
  }

  function adjustTime(unit: 'hours' | 'minutes', amount: number) {
    setSelectedDate((current) => {
      const next = new Date(current);
      if (unit === 'hours') {
        next.setHours(next.getHours() + amount);
      } else {
        next.setMinutes(next.getMinutes() + amount * 5);
      }
      return next;
    });
  }

  function confirmSelection() {
    onChange(serializeDateFieldValue(selectedDate, mode));
    setVisible(false);
  }

  const formattedMonth = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(visibleMonth);
  const monthLabel =
    formattedMonth.charAt(0).toLocaleUpperCase('pt-BR') + formattedMonth.slice(1);
  const leadingDays = (visibleMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth() + 1,
    0
  ).getDate();
  const calendarCells = Array.from({ length: 42 }, (_, index) => {
    const day = index - leadingDays + 1;
    return day > 0 && day <= daysInMonth ? day : null;
  });

  return (
    <>
      <View style={styles.fieldRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${valueLabel || 'selecionar'}`}
          disabled={disabled}
          onPress={openPicker}
          style={({ pressed }) => [
            styles.fieldButton,
            {
              backgroundColor: theme.input,
              borderColor: theme.border,
              opacity: disabled ? 0.6 : pressed ? 0.8 : 1,
            },
          ]}>
          <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>{label}</Text>
          <Text
            numberOfLines={1}
            style={[
              styles.fieldValue,
              { color: valueLabel ? theme.text : theme.mutedText },
            ]}>
            {valueLabel || (mode === 'date' ? 'Selecionar data' : 'Selecionar data e hora')}
          </Text>
        </Pressable>
        {clearable && value && !disabled && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Limpar ${label.toLocaleLowerCase('pt-BR')}`}
            onPress={() => onChange(null)}
            style={styles.clearButton}>
            <Text style={[styles.clearText, { color: theme.danger }]}>Limpar</Text>
          </Pressable>
        )}
      </View>

      <Modal
        animationType="fade"
        onRequestClose={() => setVisible(false)}
        transparent
        visible={visible}>
        <View style={styles.modalRoot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar calendário"
            onPress={() => setVisible(false)}
            style={styles.backdrop}
          />
          <View
            accessibilityViewIsModal
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>{label}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fechar calendário"
                onPress={() => setVisible(false)}
                hitSlop={8}>
                <Text style={[styles.closeButton, { color: theme.mutedText }]}>×</Text>
              </Pressable>
            </View>
            <View style={styles.monthNavigation}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mês anterior"
                onPress={() => changeMonth(-1)}
                style={[styles.monthButton, { backgroundColor: theme.raisedSurface }]}>
                <Text style={[styles.monthButtonText, { color: theme.text }]}>{'<'}</Text>
              </Pressable>
              <Text style={[styles.monthLabel, { color: theme.text }]}>{monthLabel}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Próximo mês"
                onPress={() => changeMonth(1)}
                style={[styles.monthButton, { backgroundColor: theme.raisedSurface }]}>
                <Text style={[styles.monthButtonText, { color: theme.text }]}>{'>'}</Text>
              </Pressable>
            </View>
            <View style={styles.calendarGrid}>
              {weekdays.map((weekday, index) => (
                <Text
                  key={`${weekday}-${index}`}
                  style={[styles.weekday, { color: theme.mutedText }]}>
                  {weekday}
                </Text>
              ))}
              {calendarCells.map((day, index) => {
                if (!day) {
                  return <View key={`empty-${index}`} style={styles.dayCell} />;
                }

                const isSelected =
                  selectedDate.getFullYear() === visibleMonth.getFullYear() &&
                  selectedDate.getMonth() === visibleMonth.getMonth() &&
                  selectedDate.getDate() === day;
                const date = new Date(
                  visibleMonth.getFullYear(),
                  visibleMonth.getMonth(),
                  day
                );
                const isAfterMaximum =
                  maximumDate !== undefined &&
                  date >
                    new Date(
                      maximumDate.getFullYear(),
                      maximumDate.getMonth(),
                      maximumDate.getDate()
                    );

                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${day} de ${monthLabel}`}
                    accessibilityState={{ selected: isSelected, disabled: isAfterMaximum }}
                    disabled={isAfterMaximum}
                    key={`day-${day}`}
                    onPress={() => selectDay(day)}
                    style={[
                      styles.dayCell,
                      isSelected && { backgroundColor: theme.accent },
                      isAfterMaximum && styles.disabledDay,
                    ]}>
                    <Text
                      style={[
                        styles.dayText,
                        { color: isSelected ? theme.accentText : theme.text },
                      ]}>
                      {day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {mode === 'datetime' && (
              <View style={styles.timePicker}>
                <Text style={[styles.timeTitle, { color: theme.text }]}>Horário</Text>
                <TimeControl
                  label="Hora"
                  value={selectedDate.getHours()}
                  theme={theme}
                  onDecrease={() => adjustTime('hours', -1)}
                  onIncrease={() => adjustTime('hours', 1)}
                />
                <Text style={[styles.timeSeparator, { color: theme.text }]}>:</Text>
                <TimeControl
                  label="Minutos"
                  value={selectedDate.getMinutes()}
                  theme={theme}
                  onDecrease={() => adjustTime('minutes', -1)}
                  onIncrease={() => adjustTime('minutes', 1)}
                />
              </View>
            )}

            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setVisible(false)}
                style={[styles.cancelButton, { borderColor: theme.border }]}>
                <Text style={[styles.cancelText, { color: theme.text }]}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={confirmSelection}
                style={[styles.confirmButton, { backgroundColor: theme.accent }]}>
                <Text style={[styles.confirmText, { color: theme.accentText }]}>Confirmar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

function TimeControl({
  label,
  value,
  theme,
  onDecrease,
  onIncrease,
}: {
  label: string;
  value: number;
  theme: ReturnType<typeof useAppTheme>['theme'];
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  return (
    <View style={styles.timeControl}>
      <Text style={[styles.timeLabel, { color: theme.mutedText }]}>{label}</Text>
      <View style={styles.timeControlRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Diminuir ${label.toLocaleLowerCase('pt-BR')}`}
          onPress={onDecrease}
          style={[styles.timeButton, { backgroundColor: theme.raisedSurface }]}>
          <Text style={[styles.timeButtonText, { color: theme.text }]}>-</Text>
        </Pressable>
        <Text style={[styles.timeValue, { color: theme.text }]}>
          {String(value).padStart(2, '0')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Aumentar ${label.toLocaleLowerCase('pt-BR')}`}
          onPress={onIncrease}
          style={[styles.timeButton, { backgroundColor: theme.raisedSurface }]}>
          <Text style={[styles.timeButtonText, { color: theme.text }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fieldRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  fieldButton: {
    borderRadius: 10,
    borderWidth: 1,
    flex: 1,
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 3,
    textTransform: 'uppercase',
  },
  fieldValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  clearButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  clearText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalRoot: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 18,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    maxWidth: 430,
    padding: 18,
    width: '100%',
  },
  modalHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  closeButton: {
    fontSize: 28,
    lineHeight: 30,
  },
  monthNavigation: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  monthButton: {
    alignItems: 'center',
    borderRadius: 9,
    height: 38,
    justifyContent: 'center',
    width: 42,
  },
  monthButtonText: {
    fontSize: 18,
    fontWeight: '700',
  },
  monthLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  weekday: {
    alignItems: 'center',
    fontSize: 11,
    fontWeight: '700',
    paddingVertical: 8,
    textAlign: 'center',
    width: '14.2857%',
  },
  dayCell: {
    alignItems: 'center',
    aspectRatio: 1,
    borderRadius: 20,
    justifyContent: 'center',
    width: '14.2857%',
  },
  disabledDay: {
    opacity: 0.3,
  },
  dayText: {
    fontSize: 13,
    fontWeight: '600',
  },
  timePicker: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 16,
  },
  timeTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginRight: 12,
  },
  timeControl: {
    alignItems: 'center',
  },
  timeLabel: {
    fontSize: 10,
    marginBottom: 5,
  },
  timeControlRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  timeButton: {
    alignItems: 'center',
    borderRadius: 8,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  timeButtonText: {
    fontSize: 17,
    fontWeight: '700',
  },
  timeValue: {
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
    minWidth: 24,
    textAlign: 'center',
  },
  timeSeparator: {
    fontSize: 20,
    fontWeight: '700',
    marginHorizontal: 7,
    marginTop: 14,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  cancelButton: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '700',
  },
  confirmButton: {
    alignItems: 'center',
    borderRadius: 10,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
  },
  confirmText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
