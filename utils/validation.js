import { parseDueDateInput } from './dateUtils.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VALID_PRIORITIES = new Set(['High', 'Medium', 'Low']);
const VALID_STATUSES = new Set(['Pending', 'Completed']);

export function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

export function validatePasswordStrength(password) {
  if (typeof password !== 'string') {
    return 'Password is required.';
  }
  if (password.length < 8 || password.length > 128) {
    return 'Password must be between 8 and 128 characters.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character.';
  }
  return null;
}

export function validateRegistrationInput(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 80) {
    return { error: 'Full name must be between 2 and 80 characters.', values: { name, email } };
  }
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return { error: 'Please enter a valid email address.', values: { name, email } };
  }
  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    return { error: passwordError, values: { name, email } };
  }

  return { error: null, values: { name, email, password } };
}

export function validateLoginInput(body = {}) {
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !EMAIL_REGEX.test(email) || !password) {
    return { error: 'Please enter a valid email address and password.', values: { email } };
  }
  return { error: null, values: { email, password } };
}

export function validateTaskInput(body = {}, { isUpdate = false } = {}) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const priorityInput = typeof body.priority === 'string' ? body.priority.trim() : '';
  const priority = priorityInput || 'Medium';
  const category = typeof body.category === 'string' && body.category.trim()
    ? body.category.trim()
    : 'General';

  if (!title || title.length > 120) {
    return { error: 'Task title is required and must be 120 characters or fewer.' };
  }
  if (description.length > 2000) {
    return { error: 'Description must be 2000 characters or fewer.' };
  }
  if (!VALID_PRIORITIES.has(priority)) {
    return { error: 'Priority must be High, Medium, or Low.' };
  }
  if (category.length > 50) {
    return { error: 'Category must be 50 characters or fewer.' };
  }

  let dueDate = null;
  if (body.dueDate !== undefined && body.dueDate !== null && String(body.dueDate).trim() !== '') {
    dueDate = parseDueDateInput(body.dueDate);
    if (!dueDate) {
      return { error: 'Please provide a valid due date.' };
    }
  }

  let reminder = null;
  if (body.reminder !== undefined && body.reminder !== null && String(body.reminder).trim() !== '') {
    const parsedReminder = new Date(String(body.reminder).trim());
    if (Number.isNaN(parsedReminder.getTime())) {
      return { error: 'Please provide a valid reminder date and time.' };
    }
    reminder = parsedReminder;
  }

  let status;
  if (isUpdate && body.status !== undefined && body.status !== '') {
    const trimmedStatus = String(body.status).trim();
    if (!VALID_STATUSES.has(trimmedStatus)) {
      return { error: 'Status must be Pending or Completed.' };
    }
    status = trimmedStatus;
  }

  const submissionToken =
    typeof body.submissionToken === 'string' && body.submissionToken.trim()
      ? body.submissionToken.trim().slice(0, 128)
      : null;

  return {
    error: null,
    values: {
      title,
      description,
      dueDate,
      priority,
      category,
      reminder,
      ...(status ? { status } : {}),
      ...(submissionToken ? { submissionToken } : {}),
    },
  };
}
