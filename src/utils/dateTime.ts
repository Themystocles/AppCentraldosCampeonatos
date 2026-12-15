export type DateFieldMode = 'date' | 'datetime';

export function parseDateFieldValue(
  value: string | null,
  mode: DateFieldMode
): Date | null {
  if (!value) {
    return null;
  }

  if (mode === 'date') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
      return null;
    }

    const [, yearText, monthText, dayText] = match;
    const date = new Date(Number(yearText), Number(monthText) - 1, Number(dayText));
    if (
      date.getFullYear() !== Number(yearText) ||
      date.getMonth() !== Number(monthText) - 1 ||
      date.getDate() !== Number(dayText)
    ) {
      return null;
    }
    return date;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function serializeDateFieldValue(date: Date, mode: DateFieldMode): string {
  if (mode === 'datetime') {
    return date.toISOString();
  }

  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateFieldValue(
  value: string | null,
  mode: DateFieldMode
): string {
  const date = parseDateFieldValue(value, mode);
  if (!date) {
    return '';
  }

  const dateLabel = new Intl.DateTimeFormat('pt-BR').format(date);
  if (mode === 'date') {
    return dateLabel;
  }

  const timeLabel = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return `${dateLabel} · ${timeLabel}`;
}
