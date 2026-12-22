const PRIORITY_ORDER = {
  High: 1,
  Medium: 2,
  Low: 3,
};

/**
 * Format a Date or date-string into YYYY-MM-DD in UTC (for date-only fields like dueDate).
 */
export function toUtcDateKey(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * Format a Date into YYYY-MM-DD in local time (e.g. "today" on the server/client).
 */
export function toLocalDateKey(date = new Date()) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parse a YYYY-MM-DD string into a UTC midnight Date without local timezone shift.
 */
export function parseDueDateInput(value) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  const trimmed = String(value).trim();
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const dt = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== month - 1 ||
      dt.getUTCDate() !== day
    ) {
      return null;
    }
    return dt;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0));
}

/**
 * Format a dueDate (stored as UTC midnight) for human display without timezone off-by-one shift.
 */
export function formatDueDateDisplay(value) {
  const key = toUtcDateKey(value);
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Determine whether a task is overdue.
 * A task with a date-only dueDate is overdue only when its due date (YYYY-MM-DD)
 * is strictly earlier than today's date (YYYY-MM-DD) and its status is not Completed.
 */
export function isTaskOverdue(task, referenceDate = new Date()) {
  if (!task || task.status === 'Completed' || !task.dueDate) {
    return false;
  }
  const dueKey = toUtcDateKey(task.dueDate);
  const todayKey = toLocalDateKey(referenceDate);
  if (!dueKey || !todayKey) return false;
  return dueKey < todayKey;
}

/**
 * Sort tasks by Priority (High -> Medium -> Low), then earliest dueDate, then newest/createdAt.
 */
export function sortTasksByPriority(tasks) {
  return [...tasks].sort((a, b) => {
    const prioA = PRIORITY_ORDER[a.priority] || 2;
    const prioB = PRIORITY_ORDER[b.priority] || 2;
    if (prioA !== prioB) return prioA - prioB;

    const keyA = toUtcDateKey(a.dueDate);
    const keyB = toUtcDateKey(b.dueDate);
    if (keyA && keyB && keyA !== keyB) return keyA.localeCompare(keyB);
    if (keyA && !keyB) return -1;
    if (!keyA && keyB) return 1;

    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return timeB - timeA;
  });
}
