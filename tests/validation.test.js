import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDueDateDisplay,
  isTaskOverdue,
  parseDueDateInput,
  sortTasksByPriority,
  toLocalDateKey,
  toUtcDateKey,
} from '../utils/dateUtils.js';
import {
  normalizeEmail,
  validateLoginInput,
  validatePasswordStrength,
  validateRegistrationInput,
  validateTaskInput,
} from '../utils/validation.js';
import { getJwtSecret } from '../config/env.js';

describe('Environment config helpers', () => {
  it('requires a non-placeholder JWT_SECRET of at least 32 bytes', () => {
    const prev = process.env.JWT_SECRET;
    try {
      delete process.env.JWT_SECRET;
      assert.throws(() => getJwtSecret(), /32 bytes/);

      process.env.JWT_SECRET = 'short-secret-under-32-bytes';
      assert.throws(() => getJwtSecret(), /32 bytes/);

      process.env.JWT_SECRET = 'replace-with-a-long-random-secret-key-32-bytes';
      assert.throws(() => getJwtSecret(), /cryptographically random/);

      process.env.JWT_SECRET = '9f1e2d3c4b5a69788796a5b4c3d2e1f00123456789abcdef0123456789abcdef';
      assert.equal(
        getJwtSecret(),
        '9f1e2d3c4b5a69788796a5b4c3d2e1f00123456789abcdef0123456789abcdef'
      );
    } finally {
      if (prev === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = prev;
      }
    }
  });
});

describe('Validation helpers', () => {
  it('normalizes email addresses by trimming and lowercasing', () => {
    assert.equal(normalizeEmail('  User.Name@Example.COM  '), 'user.name@example.com');
    assert.equal(normalizeEmail(null), '');
  });

  it('enforces strong password rules', () => {
    assert.ok(validatePasswordStrength('short1!'));
    assert.ok(validatePasswordStrength('alllowercase1!'));
    assert.ok(validatePasswordStrength('ALLUPPERCASE1!'));
    assert.ok(validatePasswordStrength('NoNumbersHere!'));
    assert.ok(validatePasswordStrength('NoSpecial123'));
    assert.equal(validatePasswordStrength('StrongPass1!'), null);
  });

  it('validates registration input and preserves normalized email', () => {
    const bad = validateRegistrationInput({
      name: 'A',
      email: 'invalid',
      password: 'weak',
    });
    assert.ok(bad.error);

    const good = validateRegistrationInput({
      name: '  Alice Smith  ',
      email: '  Alice@Example.com ',
      password: 'ValidPassword1!',
    });
    assert.equal(good.error, null);
    assert.equal(good.values.name, 'Alice Smith');
    assert.equal(good.values.email, 'alice@example.com');
  });

  it('validates login input cleanly', () => {
    assert.ok(validateLoginInput({ email: '', password: '' }).error);
    const valid = validateLoginInput({ email: ' User@Test.COM ', password: 'secret' });
    assert.equal(valid.error, null);
    assert.equal(valid.values.email, 'user@test.com');
  });

  it('validates task input including optional dueDate and status rules', () => {
    assert.ok(validateTaskInput({ title: '   ' }).error);
    assert.ok(validateTaskInput({ title: 'Task', priority: 'Urgent' }).error);
    assert.ok(validateTaskInput({ title: 'Task', dueDate: 'not-a-date' }).error);
    assert.ok(validateTaskInput({ title: 'Task', status: 'Archived' }, { isUpdate: true }).error);

    const validCreate = validateTaskInput({
      title: '  Buy milk  ',
      description: '',
      dueDate: '',
      priority: 'High',
    });
    assert.equal(validCreate.error, null);
    assert.equal(validCreate.values.title, 'Buy milk');
    assert.equal(validCreate.values.dueDate, null);
    assert.equal(validCreate.values.priority, 'High');
    assert.equal(validCreate.values.status, undefined);
  });
});

describe('Date and priority helpers', () => {
  it('parses YYYY-MM-DD into UTC midnight without off-by-one shift', () => {
    const dt = parseDueDateInput('2026-12-22');
    assert.equal(toUtcDateKey(dt), '2026-12-22');
    assert.equal(parseDueDateInput('2026-02-30'), null);
    assert.ok(formatDueDateDisplay(dt).includes('2026'));
  });

  it('does not mark tasks due today or completed tasks as overdue', () => {
    const reference = new Date(2026, 11, 22, 18, 30, 0); // Dec 22, 2026 18:30 local
    const todayKey = toLocalDateKey(reference);
    const dueToday = parseDueDateInput(todayKey);
    const dueYesterday = parseDueDateInput('2026-12-21');
    const dueTomorrow = parseDueDateInput('2026-12-23');

    assert.equal(isTaskOverdue({ status: 'Pending', dueDate: dueToday }, reference), false);
    assert.equal(isTaskOverdue({ status: 'Pending', dueDate: dueTomorrow }, reference), false);
    assert.equal(isTaskOverdue({ status: 'Pending', dueDate: dueYesterday }, reference), true);
    assert.equal(isTaskOverdue({ status: 'Completed', dueDate: dueYesterday }, reference), false);
    assert.equal(isTaskOverdue({ status: 'Pending', dueDate: null }, reference), false);
  });

  it('sorts tasks High -> Medium -> Low then by earliest dueDate', () => {
    const sorted = sortTasksByPriority([
      { title: 'Low', priority: 'Low', dueDate: parseDueDateInput('2026-12-01') },
      { title: 'Med', priority: 'Medium', dueDate: parseDueDateInput('2026-12-05') },
      { title: 'High Late', priority: 'High', dueDate: parseDueDateInput('2026-12-10') },
      { title: 'High Early', priority: 'High', dueDate: parseDueDateInput('2026-12-02') },
    ]);
    assert.deepEqual(
      sorted.map((t) => t.title),
      ['High Early', 'High Late', 'Med', 'Low']
    );
  });
});
