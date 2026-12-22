import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Todo from '../models/Todo.js';
import { parseDueDateInput } from '../utils/dateUtils.js';

const LOCK_ID = 'legacy_embedded_todos';
const DEFAULT_LOCK_TTL_MS = 5 * 60 * 1000;

function normalizeStatus(status) {
  return status === 'Completed' ? 'Completed' : 'Pending';
}

function normalizePriority(priority) {
  return ['High', 'Medium', 'Low'].includes(priority) ? priority : 'Medium';
}

function normalizeDueDate(rawDueDate) {
  if (!rawDueDate) return null;
  const parsed = parseDueDateInput(rawDueDate);
  if (parsed) return parsed;
  const fallback = new Date(rawDueDate);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function normalizeReminder(rawReminder) {
  if (!rawReminder) return null;
  const dt = new Date(rawReminder);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

async function acquireLock(ttlMs = DEFAULT_LOCK_TTL_MS) {
  if (mongoose.connection.readyState !== 1) {
    return { acquired: true, ownerToken: null, usesDbLock: false };
  }
  const ownerToken = crypto.randomUUID();
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + ttlMs);
  const locksCollection = mongoose.connection.collection('migration_locks');

  try {
    await locksCollection.findOneAndUpdate(
      {
        _id: LOCK_ID,
        $or: [{ lockedUntil: { $lt: now } }, { lockedUntil: { $exists: false } }],
      },
      {
        $set: {
          ownerToken,
          acquiredAt: now,
          lockedUntil,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return { acquired: true, ownerToken, usesDbLock: true };
  } catch (err) {
    if (err && err.code === 11000) {
      return { acquired: false, ownerToken: null, usesDbLock: true };
    }
    throw err;
  }
}

async function releaseLock(lockHandle) {
  if (!lockHandle || !lockHandle.usesDbLock || !lockHandle.ownerToken) return;
  if (mongoose.connection.readyState !== 1) return;
  try {
    await mongoose.connection
      .collection('migration_locks')
      .deleteOne({ _id: LOCK_ID, ownerToken: lockHandle.ownerToken });
  } catch (err) {
    console.error('Failed to release migration lock:', err.message);
  }
}

/**
 * Exports pre-migration JSON backup snapshots for legacy users and existing todos.
 */
export async function createMigrationBackup(backupDir) {
  if (!backupDir) {
    throw new Error('backupDir is required to create a migration backup.');
  }
  const resolvedDir = path.resolve(backupDir);
  await fs.mkdir(resolvedDir, { recursive: true });

  const usersWithLegacyTasks = await User.find({
    'todolist.0': { $exists: true },
  }).lean();
  const existingTodos = await Todo.find({}).lean();

  const manifest = {
    createdAt: new Date().toISOString(),
    usersCount: usersWithLegacyTasks.length,
    todosCount: existingTodos.length,
  };

  await fs.writeFile(
    path.join(resolvedDir, 'users-legacy.json'),
    JSON.stringify(usersWithLegacyTasks, null, 2),
    'utf8'
  );
  await fs.writeFile(
    path.join(resolvedDir, 'todos-snapshot.json'),
    JSON.stringify(existingTodos, null, 2),
    'utf8'
  );
  await fs.writeFile(
    path.join(resolvedDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  return { backupDir: resolvedDir, ...manifest };
}

export async function isLegacyMigrationRequired() {
  if (mongoose.connection.readyState !== 1) {
    return false;
  }

  const now = new Date();
  const activeLock = await mongoose.connection.collection('migration_locks').findOne({
    _id: LOCK_ID,
    lockedUntil: { $gt: now },
  });
  if (activeLock) {
    return true;
  }

  const legacyUserExists = await User.exists({ 'todolist.0': { $exists: true } });
  return Boolean(legacyUserExists);
}

/**
 * Restores legacy user.todolist arrays and Todo documents from a backup directory.
 */
export async function restoreFromBackup(backupDir) {
  const resolvedDir = path.resolve(backupDir);
  const usersRaw = await fs.readFile(path.join(resolvedDir, 'users-legacy.json'), 'utf8');
  const todosRaw = await fs.readFile(path.join(resolvedDir, 'todos-snapshot.json'), 'utf8');

  const legacyUsers = JSON.parse(usersRaw);
  const snapshotTodos = JSON.parse(todosRaw);

  let usersRestored = 0;
  let todosRestored = 0;

  for (const user of legacyUsers) {
    if (Array.isArray(user.todolist)) {
      await User.updateOne(
        { _id: user._id },
        { $set: { todolist: user.todolist } }
      );
      usersRestored += 1;
    }
  }

  const snapshotIds = new Set(snapshotTodos.map((d) => String(d._id)));
  const currentTodos = await Todo.find({}).select('_id').lean();
  for (const current of currentTodos) {
    if (!snapshotIds.has(String(current._id))) {
      await Todo.deleteOne({ _id: current._id });
    }
  }

  for (const doc of snapshotTodos) {
    const existing = await Todo.findById(doc._id).lean();
    if (doc.user) {
      if (existing) {
        await Todo.updateOne({ _id: doc._id }, { $set: doc });
      } else {
        await Todo.create(doc);
      }
    } else if (mongoose.connection.readyState === 1) {
      const { _id, ...rest } = doc;
      const objectId = new mongoose.Types.ObjectId(_id);
      if (existing) {
        await mongoose.connection
          .collection('todos')
          .updateOne({ _id: objectId }, { $set: rest, $unset: { user: '' } });
      } else {
        await mongoose.connection
          .collection('todos')
          .insertOne({ _id: objectId, ...rest });
      }
    }
    todosRestored += 1;
  }

  return { usersRestored, todosRestored };
}

/**
 * Idempotently migrates legacy embedded user.todolist tasks into the authoritative
 * Todo collection with user ownership, then removes the embedded todolist field.
 *
 * Supports dryRun, backupDir, distributed locking, collision detection, orphan reporting,
 * and partial-failure safety (only unsets user.todolist if all tasks for that user succeed).
 */
export async function migrateLegacyEmbeddedTodos({
  dryRun = false,
  backupDir = null,
  lockTtlMs = DEFAULT_LOCK_TTL_MS,
} = {}) {
  const report = {
    dryRun,
    skippedDueToLock: false,
    backup: null,
    usersScanned: 0,
    usersMigrated: 0,
    tasksMigrated: 0,
    tasksSkippedAlreadyOwned: 0,
    collisions: [],
    orphanedTasksCount: 0,
    orphanedTaskIds: [],
    errors: [],
  };

  let lockHandle = null;
  if (!dryRun) {
    lockHandle = await acquireLock(lockTtlMs);
    if (!lockHandle.acquired) {
      report.skippedDueToLock = true;
      return report;
    }
  }

  try {
    if (!dryRun && backupDir) {
      report.backup = await createMigrationBackup(backupDir);
    }

    const usersWithLegacyTasks = await User.find({
      'todolist.0': { $exists: true },
    }).lean();

    report.usersScanned = usersWithLegacyTasks.length;
    const claimedLegacyIds = new Set();

    for (const user of usersWithLegacyTasks) {
      const embeddedTasks = Array.isArray(user.todolist) ? user.todolist : [];
      let userHadFailure = false;

      for (const sub of embeddedTasks) {
        try {
          const targetId = sub._id || new mongoose.Types.ObjectId();
          const payload = {
            user: user._id,
            title: (sub.title && String(sub.title).trim()) || 'Untitled Task',
            description: sub.description ? String(sub.description).trim() : '',
            status: normalizeStatus(sub.status),
            dueDate: normalizeDueDate(sub.dueDate),
            priority: normalizePriority(sub.priority),
            category: (sub.category && String(sub.category).trim()) || 'General',
            reminder: normalizeReminder(sub.reminder),
          };

          const existing = await Todo.findById(targetId).lean();
          if (existing) {
            if (!existing.user) {
              claimedLegacyIds.add(String(targetId));
              if (!dryRun) {
                await Todo.updateOne({ _id: targetId }, { $set: payload });
              }
              report.tasksMigrated += 1;
            } else if (String(existing.user) === String(user._id)) {
              // Already migrated & owned by this user — preserve newer Todo state
              report.tasksSkippedAlreadyOwned += 1;
            } else {
              // ID collision with a task belonging to another user: allocate fresh ID
              report.collisions.push({
                userId: String(user._id),
                collidingTodoId: String(targetId),
                existingOwnerId: String(existing.user),
              });
              if (!dryRun) {
                await Todo.create(payload);
              }
              report.tasksMigrated += 1;
            }
          } else {
            if (!dryRun) {
              await Todo.create({ _id: targetId, ...payload });
            }
            report.tasksMigrated += 1;
          }
        } catch (taskErr) {
          userHadFailure = true;
          report.errors.push({
            userId: String(user._id),
            taskId: sub && sub._id ? String(sub._id) : null,
            message: taskErr.message,
          });
        }
      }

      if (!userHadFailure) {
        if (!dryRun) {
          await User.updateOne({ _id: user._id }, { $unset: { todolist: '' } });
        }
        report.usersMigrated += 1;
      }
    }

    // Detect any orphaned tasks in todos collection lacking a valid user owner
    const allTodos = await Todo.find({}).select('_id user').lean();
    const orphaned = allTodos.filter(
      (t) => !t.user && !claimedLegacyIds.has(String(t._id))
    );
    report.orphanedTasksCount = orphaned.length;
    report.orphanedTaskIds = orphaned.map((t) => String(t._id));

    return report;
  } finally {
    await releaseLock(lockHandle);
  }
}
