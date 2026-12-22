import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInMemoryDatabase,
  HttpClient,
  registerAndLogin,
  startTestServer,
} from './helpers/testHarness.js';

const db = createInMemoryDatabase();

describe('Task CRUD, statistics, duplicate prevention, error handling, and two-user isolation', () => {
  let server;

  before(async () => {
    server = await startTestServer();
  });

  after(async () => {
    await server.close();
  });

  beforeEach(() => {
    db.reset();
  });

  async function createTaskForClient(client, fields) {
    const formPage = await client.request('/todo/new');
    const csrf = formPage.text.match(/name="_csrf"\s+value="([a-f0-9]+)"/)[1];
    const submissionToken = formPage.text.match(/name="submissionToken"\s+value="([a-f0-9]+)"/)[1];
    const res = await client.postForm('/todo/save', {
      _csrf: csrf,
      submissionToken,
      ...fields,
    });
    return { res, csrf, submissionToken };
  }

  it('supports create, edit, toggle complete, delete, priority sorting, and dashboard stats', async () => {
    const client = new HttpClient(server.baseUrl);
    await registerAndLogin(client, {
      name: 'Task Owner',
      email: 'owner@example.com',
      password: 'Password123!',
    });

    await createTaskForClient(client, {
      title: 'Low Priority Task',
      description: 'Low desc',
      priority: 'Low',
      dueDate: '2026-12-30',
    });
    await createTaskForClient(client, {
      title: 'High Priority Task',
      description: 'High desc',
      priority: 'High',
      dueDate: '2026-12-28',
    });
    await createTaskForClient(client, {
      title: 'No Date Task',
      description: '',
      priority: 'Medium',
      dueDate: '',
    });

    const dash = await client.request('/todo');
    assert.equal(dash.status, 200);
    // High priority task must appear before Low priority task
    assert.ok(dash.text.indexOf('High Priority Task') < dash.text.indexOf('No Date Task'));
    assert.ok(dash.text.indexOf('No Date Task') < dash.text.indexOf('Low Priority Task'));

    // Stats check: Total 3, Completed 0, Pending 3
    assert.ok(dash.text.includes('id="stat-total">3<'));
    assert.ok(dash.text.includes('id="stat-completed">0<'));
    assert.ok(dash.text.includes('id="stat-pending">3<'));

    const taskId = String(db.store.todos[0]._id);
    const csrf = dash.text.match(/name="csrf-token"\s+content="([a-f0-9]+)"/)[1];

    // Toggle status via AJAX
    const toggleRes = await client.request(`/toggle-status/${taskId}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-CSRF-Token': csrf,
      },
    });
    assert.equal(toggleRes.status, 200);
    const toggleJson = toggleRes.json();
    assert.equal(toggleJson.success, true);
    assert.equal(toggleJson.completed, 1);
    assert.equal(toggleJson.pending, 2);
    assert.equal(toggleJson.total, 3);

    // Edit task
    const editRes = await client.postForm(`/todo/${taskId}?_method=PUT`, {
      _csrf: csrf,
      title: 'Updated Low Task',
      description: 'Updated description',
      priority: 'High',
      status: 'Completed',
      dueDate: '2026-12-31',
    });
    assert.equal(editRes.status, 302);

    const dashAfterEdit = await client.request('/todo');
    assert.ok(dashAfterEdit.text.includes('Updated Low Task'));

    // Delete task
    const delRes = await client.postForm(`/todo/${taskId}?_method=DELETE`, {
      _csrf: csrf,
    });
    assert.equal(delRes.status, 302);

    const dashAfterDelete = await client.request('/todo');
    assert.equal(dashAfterDelete.text.includes('Updated Low Task'), false);
    assert.ok(dashAfterDelete.text.includes('id="stat-total">2<'));
  });

  it('prevents duplicate task creation from repeated form submissions', async () => {
    const client = new HttpClient(server.baseUrl);
    await registerAndLogin(client, {
      name: 'Double Submit',
      email: 'double@example.com',
      password: 'Password123!',
    });

    const { res: firstRes, csrf, submissionToken } = await createTaskForClient(client, {
      title: 'Unique Task',
      priority: 'Medium',
    });
    assert.equal(firstRes.status, 302);
    assert.equal(firstRes.location, '/todo?notice=created');

    // Repeat identical submission
    const secondRes = await client.postForm('/todo/save', {
      _csrf: csrf,
      submissionToken,
      title: 'Unique Task',
      priority: 'Medium',
    });
    assert.equal(secondRes.status, 302);
    assert.equal(secondRes.location, '/todo?notice=duplicate');
    assert.equal(db.store.todos.length, 1);
  });

  it('strictly isolates tasks between two users even with identical titles and descriptions', async () => {
    const userA = new HttpClient(server.baseUrl);
    const userB = new HttpClient(server.baseUrl);

    await registerAndLogin(userA, {
      name: 'User A',
      email: 'usera@example.com',
      password: 'Password123!',
    });
    await registerAndLogin(userB, {
      name: 'User B',
      email: 'userb@example.com',
      password: 'Password123!',
    });

    await createTaskForClient(userA, {
      title: 'Shared Secret Title',
      description: 'Identical description',
      priority: 'High',
    });
    await createTaskForClient(userB, {
      title: 'Shared Secret Title',
      description: 'Identical description',
      priority: 'Low',
    });

    assert.equal(db.store.todos.length, 2);
    const userATaskId = String(db.store.todos[0]._id);
    const userBTaskId = String(db.store.todos[1]._id);

    const { csrfToken: csrfB } = await userB.getCsrfToken('/todo');

    // User B cannot open edit page for User A's task
    const editGet = await userB.request(`/todo/edit/${userATaskId}`);
    assert.equal(editGet.status, 404);

    // User B cannot update User A's task
    const putAttempt = await userB.postForm(`/todo/${userATaskId}?_method=PUT`, {
      _csrf: csrfB,
      title: 'Hacked',
      priority: 'Low',
    });
    assert.equal(putAttempt.status, 404);

    // User B cannot toggle User A's task
    const toggleAttempt = await userB.request(`/toggle-status/${userATaskId}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfB },
    });
    assert.equal(toggleAttempt.status, 404);

    // User B cannot delete User A's task
    const deleteAttempt = await userB.postForm(`/todo/${userATaskId}?_method=DELETE`, {
      _csrf: csrfB,
    });
    assert.equal(deleteAttempt.status, 404);

    // User A's task remains intact; User B deleting own task does not touch User A's task
    const deleteOwn = await userB.postForm(`/todo/${userBTaskId}?_method=DELETE`, {
      _csrf: csrfB,
    });
    assert.equal(deleteOwn.status, 302);
    assert.equal(db.store.todos.length, 1);
    assert.equal(db.store.todos[0].title, 'Shared Secret Title');
  });

  it('handles invalid MongoDB IDs, missing tasks, and simulated DB failures gracefully', async () => {
    const client = new HttpClient(server.baseUrl);
    await registerAndLogin(client, {
      name: 'Error User',
      email: 'err@example.com',
      password: 'Password123!',
    });

    const { csrfToken } = await client.getCsrfToken('/todo');

    const badEdit = await client.request('/todo/edit/not-a-valid-object-id');
    assert.equal(badEdit.status, 400);

    const badToggle = await client.request('/toggle-status/invalid-id', {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    });
    assert.equal(badToggle.status, 400);
    assert.equal(badToggle.json().success, false);

    const missingTask = await client.request('/todo/edit/507f1f77bcf86cd799439099');
    assert.equal(missingTask.status, 404);

    db.store.failNextOperation = true;
    const dbFailureToggle = await client.request('/toggle-status/507f1f77bcf86cd799439099', {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    });
    assert.equal(dbFailureToggle.status, 500);
    assert.equal(dbFailureToggle.json().success, false);
  });
});
