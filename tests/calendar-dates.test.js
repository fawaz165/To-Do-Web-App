import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInMemoryDatabase,
  HttpClient,
  registerAndLogin,
  startTestServer,
} from './helpers/testHarness.js';

const db = createInMemoryDatabase();

describe('Calendar rendering, priority colors, filters, and unscheduled tasks', () => {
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

  it('renders calendar with priority/status badges, preserved colors, keyboard filters, and unscheduled count', async () => {
    const client = new HttpClient(server.baseUrl);
    await registerAndLogin(client, {
      name: 'Calendar User',
      email: 'cal@example.com',
      password: 'Password123!',
    });

    const createTask = async (fields) => {
      const formPage = await client.request('/todo/new');
      const csrf = formPage.text.match(/name="_csrf"\s+value="([a-f0-9]+)"/)[1];
      const submissionToken = formPage.text.match(/name="submissionToken"\s+value="([a-f0-9]+)"/)[1];
      return client.postForm('/todo/save', { _csrf: csrf, submissionToken, ...fields });
    };

    await createTask({ title: 'Overdue High', priority: 'High', dueDate: '2020-01-15' });
    await createTask({ title: 'Medium Scheduled', priority: 'Medium', dueDate: '2027-03-10' });
    await createTask({ title: 'Low Scheduled', priority: 'Low', dueDate: '2027-03-11' });
    await createTask({ title: 'No Date Task', priority: 'High', dueDate: '' });

    const calRes = await client.request('/calendar');
    assert.equal(calRes.status, 200);

    // Preserved color palette
    assert.ok(calRes.text.includes('#ef4444'));
    assert.ok(calRes.text.includes('#22c55e'));
    assert.ok(calRes.text.includes('#f97316'));
    assert.ok(calRes.text.includes('#3b82f6'));
    assert.ok(calRes.text.includes('#8b5cf6'));

    // Keyboard-accessible filter buttons
    assert.ok(calRes.text.includes('<button type="button" class="filter-btn active" data-filter="All"'));
    assert.ok(calRes.text.includes('data-filter="High"'));
    assert.ok(calRes.text.includes('data-filter="Medium"'));
    assert.ok(calRes.text.includes('data-filter="Low"'));

    // Unscheduled count banner
    assert.ok(calRes.text.includes('1 task without a due date'));

    // Both priority and status badges rendered via safe DOM elements in /js/calendar.js
    assert.ok(calRes.text.includes('/js/calendar.js'));
    const calJsRes = await client.request('/js/calendar.js');
    assert.equal(calJsRes.status, 200);
    assert.ok(calJsRes.text.includes('prioBadge.textContent = props.priority'));
    assert.ok(calJsRes.text.includes('statusBadge.textContent = props.statusLabel'));
    assert.ok(calRes.text.includes('Overdue High'));
    assert.ok(calRes.text.includes('2020-01-15'));
    assert.ok(calRes.text.includes('2027-03-10'));
  });
});
