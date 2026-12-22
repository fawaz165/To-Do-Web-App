import { execFile } from 'node:child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'node:util';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

const execFileAsync = promisify(execFile);

process.env.JWT_SECRET =
  process.env.JWT_SECRET || '8f4c2b91a0d7e63c51f8a290b4e7d123456789abcdef0123456789abcdef0123';
process.env.NODE_ENV = 'test';

const TEST_MONGO_URI = process.env.TEST_MONGO_URI;

const { default: User } = await import('../models/User.js');
const { default: Todo } = await import('../models/Todo.js');
const { createApp } = await import('../app.js');
const { migrateLegacyEmbeddedTodos, restoreFromBackup } = await import('../services/migrationService.js');
const { loginRateLimiter, registerRateLimiter } = await import('../routes/regRouter.js');
const { HttpClient, registerAndLogin } = await import('./helpers/testHarness.js');

describe(
  'Real MongoDB integration tests (CRUD, indexes, concurrency, isolation, migration)',
  { skip: !TEST_MONGO_URI },
  () => {
    let server;
    let baseUrl;

    before(async () => {
      await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 10000 });
      await Promise.all([User.syncIndexes(), Todo.syncIndexes()]);

      const app = createApp({ checkDbConnection: true });
      server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
    });

    after(async () => {
      if (server) {
        await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      }
      if (mongoose.connection.readyState === 1) {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
      }
    });

    beforeEach(async () => {
      await User.deleteMany({});
      await Todo.deleteMany({});
      await mongoose.connection.collection('migration_locks').deleteMany({});
      loginRateLimiter.reset();
      registerRateLimiter.reset();
    });

    it('enforces unique email index and rejects concurrent duplicate registrations', async () => {
      const clientA = new HttpClient(baseUrl);
      const clientB = new HttpClient(baseUrl);

      const { csrfToken: csrfA } = await clientA.getCsrfToken('/register');
      const { csrfToken: csrfB } = await clientB.getCsrfToken('/register');

      const [resA, resB] = await Promise.all([
        clientA.postForm('/register', {
          _csrf: csrfA,
          name: 'Race A',
          email: 'race@example.com',
          password: 'Password123!',
        }),
        clientB.postForm('/register', {
          _csrf: csrfB,
          name: 'Race B',
          email: '  RACE@EXAMPLE.COM ',
          password: 'Password123!',
        }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      assert.deepEqual(statuses, [302, 409]);

      const usersCount = await User.countDocuments({ email: 'race@example.com' });
      assert.equal(usersCount, 1);
    });

    it('enforces CRUD, two-user isolation, and concurrent duplicate submission prevention via MongoDB unique index', async () => {
      const clientA = new HttpClient(baseUrl);
      const clientB = new HttpClient(baseUrl);

      await registerAndLogin(clientA, {
        name: 'Mongo User A',
        email: 'mongoa@example.com',
        password: 'Password123!',
      });
      await registerAndLogin(clientB, {
        name: 'Mongo User B',
        email: 'mongob@example.com',
        password: 'Password123!',
      });

      const formA = await clientA.request('/todo/new');
      const csrfA = formA.text.match(/name="_csrf"\s+value="([a-f0-9]+)"/)[1];
      const subTokenA = formA.text.match(/name="submissionToken"\s+value="([a-f0-9]+)"/)[1];

      // Concurrent double-submit with identical submissionToken
      const [sub1, sub2] = await Promise.all([
        clientA.postForm('/todo/save', {
          _csrf: csrfA,
          submissionToken: subTokenA,
          title: 'Concurrent Task',
          description: 'Same description',
          priority: 'High',
          dueDate: '2026-12-28',
        }),
        clientA.postForm('/todo/save', {
          _csrf: csrfA,
          submissionToken: subTokenA,
          title: 'Concurrent Task',
          description: 'Same description',
          priority: 'High',
          dueDate: '2026-12-28',
        }),
      ]);
      assert.equal(sub1.status, 302);
      assert.equal(sub2.status, 302);

      const userADoc = await User.findOne({ email: 'mongoa@example.com' }).lean();
      const userATasks = await Todo.find({ user: userADoc._id }).lean();
      assert.equal(userATasks.length, 1);

      const taskId = String(userATasks[0]._id);

      // User B creates identically titled task, cannot touch User A's task
      const formB = await clientB.request('/todo/new');
      const csrfB = formB.text.match(/name="_csrf"\s+value="([a-f0-9]+)"/)[1];
      const subTokenB = formB.text.match(/name="submissionToken"\s+value="([a-f0-9]+)"/)[1];
      await clientB.postForm('/todo/save', {
        _csrf: csrfB,
        submissionToken: subTokenB,
        title: 'Concurrent Task',
        description: 'Same description',
        priority: 'Low',
      });

      const badEdit = await clientB.request(`/todo/edit/${taskId}`);
      assert.equal(badEdit.status, 404);

      const badDelete = await clientB.postForm(`/todo/${taskId}?_method=DELETE`, { _csrf: csrfB });
      assert.equal(badDelete.status, 404);

      // User A updates & deletes own task cleanly
      const putRes = await clientA.postForm(`/todo/${taskId}?_method=PUT`, {
        _csrf: csrfA,
        title: 'Updated Real Mongo Task',
        description: 'Updated',
        priority: 'Medium',
        status: 'Completed',
        dueDate: '2026-12-29',
      });
      assert.equal(putRes.status, 302);

      const updatedDoc = await Todo.findById(taskId).lean();
      assert.equal(updatedDoc.title, 'Updated Real Mongo Task');
      assert.equal(updatedDoc.status, 'Completed');
    });

    it('supports dry-run, backup, collision resolution, orphan detection, locking, idempotency, and restore against real MongoDB', async () => {
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todo-mig-test-'));
      try {
        const sharedId = new mongoose.Types.ObjectId();
        const collidedId = new mongoose.Types.ObjectId();
        const orphanId = new mongoose.Types.ObjectId();

        const user1 = await User.create({
          name: 'Legacy One',
          email: 'leg1@example.com',
          password: 'hash',
          todolist: [
            {
              _id: sharedId,
              title: 'User 1 Task',
              description: 'From legacy todolist',
              status: 'Pending',
              priority: 'High',
              dueDate: new Date('2026-12-20T00:00:00.000Z'),
            },
          ],
        });

        const user2 = await User.create({
          name: 'Legacy Two',
          email: 'leg2@example.com',
          password: 'hash',
          todolist: [
            {
              _id: collidedId,
              title: 'User 2 Collided Task',
              description: 'Should allocate fresh ID',
              status: 'Completed',
              priority: 'Low',
            },
          ],
        });

        // Pre-existing unowned copy for user1's sharedId
        await mongoose.connection.collection('todos').insertOne({
          _id: sharedId,
          title: 'Stale Unowned Copy',
          description: 'Old',
          status: 'Pending',
          priority: 'Medium',
        });

        // Pre-existing owned task by user1 using collidedId (simulates ID collision)
        await Todo.create({
          _id: collidedId,
          user: user1._id,
          title: 'Already Owned By User 1',
          description: 'Protected',
          priority: 'High',
        });

        // Pre-existing orphaned unowned task with no user reference
        await mongoose.connection.collection('todos').insertOne({
          _id: orphanId,
          title: 'Orphaned Global Task',
          description: 'No user',
          status: 'Pending',
          priority: 'Low',
        });

        // 1. Dry-run must make zero writes
        const dryReport = await migrateLegacyEmbeddedTodos({ dryRun: true });
        assert.equal(dryReport.dryRun, true);
        assert.equal(dryReport.usersScanned, 2);
        assert.equal(dryReport.tasksMigrated, 2);
        assert.equal(dryReport.collisions.length, 1);
        assert.equal(dryReport.orphanedTasksCount, 1);

        const user1Before = await User.findById(user1._id).lean();
        assert.equal(user1Before.todolist.length, 1);

        // 2. Concurrent execution lock test: simulate active lock held by another replica
        await mongoose.connection.collection('migration_locks').insertOne({
          _id: 'legacy_embedded_todos',
          ownerToken: 'other-replica',
          acquiredAt: new Date(),
          lockedUntil: new Date(Date.now() + 60000),
        });
        const lockedReport = await migrateLegacyEmbeddedTodos();
        assert.equal(lockedReport.skippedDueToLock, true);
        await mongoose.connection.collection('migration_locks').deleteMany({});

        // 3. Apply migration with backup
        const applyReport = await migrateLegacyEmbeddedTodos({ backupDir: tmpDir });
        assert.equal(applyReport.errors.length, 0);
        assert.equal(applyReport.usersMigrated, 2);
        assert.equal(applyReport.tasksMigrated, 2);
        assert.equal(applyReport.collisions.length, 1);
        assert.equal(applyReport.orphanedTasksCount, 1);

        const user1After = await User.findById(user1._id).lean();
        const user2After = await User.findById(user2._id).lean();
        assert.equal(user1After.todolist, undefined);
        assert.equal(user2After.todolist, undefined);

        const user1Todos = await Todo.find({ user: user1._id }).lean();
        const user2Todos = await Todo.find({ user: user2._id }).lean();
        assert.equal(user1Todos.length, 2);
        assert.equal(user2Todos.length, 1);
        assert.equal(user2Todos[0].title, 'User 2 Collided Task');
        assert.notEqual(String(user2Todos[0]._id), String(collidedId));

        // 4. Idempotent second run
        const secondRun = await migrateLegacyEmbeddedTodos();
        assert.equal(secondRun.usersScanned, 0);
        assert.equal(secondRun.tasksMigrated, 0);

        // 5. Recovery from backup restores user.todolist
        const restored = await restoreFromBackup(tmpDir);
        assert.equal(restored.usersRestored, 2);
        const user1Restored = await User.findById(user1._id).lean();
        assert.equal(user1Restored.todolist.length, 1);
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    });

    it('gates DB-dependent routes with 503 until authorized migration CLI completes and verifies CLI dry-run, backup, and rollback', async () => {
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todo-cli-mig-'));
      const backupDir = path.join(tmpDir, 'backup');
      const cliEnv = {
        ...process.env,
        MONGO_URI: TEST_MONGO_URI,
      };

      try {
        const legacyTaskId = new mongoose.Types.ObjectId();
        const unownedDocId = new mongoose.Types.ObjectId();

        const user = await User.create({
          name: 'Gate User',
          email: 'gate@example.com',
          password: 'hashed-password',
          todolist: [
            {
              _id: legacyTaskId,
              title: 'Legacy Gated Task',
              description: 'Must block DB routes until migrated',
              status: 'Pending',
              priority: 'High',
            },
          ],
        });

        await mongoose.connection.collection('todos').insertOne({
          _id: legacyTaskId,
          title: 'Unowned Copy',
          description: 'Old',
          status: 'Pending',
          priority: 'Medium',
        });
        await mongoose.connection.collection('todos').insertOne({
          _id: unownedDocId,
          title: 'Orphaned Task',
          description: 'No owner',
          status: 'Pending',
          priority: 'Low',
        });

        // 1. Public static GET pages return 200, while DB-dependent routes return 503
        const client = new HttpClient(baseUrl);
        const homeRes = await client.request('/');
        assert.equal(homeRes.status, 200);

        const { csrfToken, res: loginGet } = await client.getCsrfToken('/login');
        assert.equal(loginGet.status, 200);

        const todoGet = await client.request('/todo');
        assert.equal(todoGet.status, 503);

        const loginPost = await client.postForm('/login', {
          _csrf: csrfToken,
          email: 'gate@example.com',
          password: 'Password123!',
        });
        assert.equal(loginPost.status, 503);

        const jsonToggle = await client.request(`/toggle-status/${legacyTaskId}`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
        });
        assert.equal(jsonToggle.status, 503);
        assert.equal(jsonToggle.json().success, false);

        // 2. Unauthorized --apply without --confirm-migration / --backup-dir must fail
        await assert.rejects(
          () => execFileAsync(process.execPath, ['scripts/migrate-todos.js', '--apply'], { env: cliEnv }),
          (err) => err.code === 1
        );

        // 3. Dry-run succeeds without mutating DB (routes remain gated with 503)
        const dryOut = await execFileAsync(
          process.execPath,
          ['scripts/migrate-todos.js', '--dry-run'],
          { env: cliEnv }
        );
        const dryJson = JSON.parse(dryOut.stdout.slice(dryOut.stdout.indexOf('{')));
        assert.equal(dryJson.dryRun, true);
        assert.equal(dryJson.usersScanned, 1);
        assert.equal(dryJson.migrationStillRequired, true);
        assert.equal((await client.request('/todo')).status, 503);

        // 4. Authorized migration with backup creates snapshot and unblocks DB routes
        const applyOut = await execFileAsync(
          process.execPath,
          [
            'scripts/migrate-todos.js',
            '--apply',
            '--confirm-migration',
            '--backup-dir',
            backupDir,
          ],
          { env: cliEnv }
        );
        const applyJson = JSON.parse(applyOut.stdout.slice(applyOut.stdout.indexOf('{')));
        assert.equal(applyJson.usersMigrated, 1);
        assert.equal(applyJson.tasksMigrated, 1);
        assert.equal(applyJson.migrationStillRequired, false);

        const manifestRaw = await fs.readFile(path.join(backupDir, 'manifest.json'), 'utf8');
        assert.equal(JSON.parse(manifestRaw).usersCount, 1);

        // Now DB-dependent routes are unlocked (/todo redirects unauthenticated user to /login, not 503)
        const todoUnlocked = await client.request('/todo');
        assert.equal(todoUnlocked.status, 302);
        assert.equal(todoUnlocked.location, '/login');

        // 5. Unauthorized restore without --confirm-rollback must fail
        await assert.rejects(
          () =>
            execFileAsync(
              process.execPath,
              ['scripts/migrate-todos.js', '--restore', backupDir],
              { env: cliEnv }
            ),
          (err) => err.code === 1
        );

        // 6. Authorized rollback restores embedded todolist and unowned todo copy
        await execFileAsync(
          process.execPath,
          ['scripts/migrate-todos.js', '--restore', backupDir, '--confirm-rollback'],
          { env: cliEnv }
        );

        const restoredUser = await User.findById(user._id).lean();
        assert.equal(restoredUser.todolist.length, 1);
        const restoredTodo = await mongoose.connection
          .collection('todos')
          .findOne({ _id: legacyTaskId });
        assert.equal(restoredTodo.user, undefined);
        assert.equal((await client.request('/todo')).status, 503);
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    });
  }
);
