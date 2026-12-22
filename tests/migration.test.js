import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createInMemoryDatabase } from './helpers/testHarness.js';

const db = createInMemoryDatabase();
const { default: User } = await import('../models/User.js');
const { default: Todo } = await import('../models/Todo.js');
const { migrateLegacyEmbeddedTodos } = await import('../services/migrationService.js');

describe('Legacy embedded todolist migration', () => {
  beforeEach(() => {
    db.reset();
  });

  it('migrates embedded user.todolist tasks to authoritative Todo collection and removes duplicate storage', async () => {
    const sharedId = new mongoose.Types.ObjectId();
    const embeddedOnlyId = new mongoose.Types.ObjectId();

    const user = await User.create({
      name: 'Legacy User',
      email: 'legacy@example.com',
      password: 'hashed-password',
      todolist: [
        {
          _id: sharedId,
          title: 'Updated In Subdoc',
          description: 'Subdoc description',
          status: 'Completed',
          priority: 'High',
          dueDate: new Date('2026-12-20T00:00:00.000Z'),
        },
        {
          _id: embeddedOnlyId,
          title: 'Embedded Only Task',
          description: 'Only in embedded array',
          status: 'Pending',
          priority: 'Low',
        },
      ],
    });

    // Simulate legacy global Todo document without user field
    db.store.todos.push({
      _id: sharedId,
      title: 'Old Global Title',
      description: 'Old Global Desc',
      status: 'Pending',
      priority: 'Medium',
      category: 'General',
    });

    const firstRun = await migrateLegacyEmbeddedTodos();
    assert.equal(firstRun.usersMigrated, 1);
    assert.equal(firstRun.tasksMigrated, 2);

    const userAfter = await User.findById(user._id).lean();
    assert.equal(userAfter.todolist, undefined);

    const migratedTodos = await Todo.find({ user: user._id }).lean();
    assert.equal(migratedTodos.length, 2);

    const firstTodo = migratedTodos.find((t) => String(t._id) === String(sharedId));
    assert.ok(firstTodo);
    assert.equal(firstTodo.title, 'Updated In Subdoc');
    assert.equal(firstTodo.status, 'Completed');
    assert.equal(String(firstTodo.user), String(user._id));

    const secondTodo = migratedTodos.find((t) => String(t._id) === String(embeddedOnlyId));
    assert.ok(secondTodo);
    assert.equal(secondTodo.title, 'Embedded Only Task');

    // Idempotent on second run
    const secondRun = await migrateLegacyEmbeddedTodos();
    assert.equal(secondRun.usersMigrated, 0);
    assert.equal(secondRun.tasksMigrated, 0);
  });
});
