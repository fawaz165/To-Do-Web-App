import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInMemoryDatabase,
  HttpClient,
  registerAndLogin,
  startTestServer,
} from './helpers/testHarness.js';

const db = createInMemoryDatabase();

describe('CSRF and XSS security defenses', () => {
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

  it('rejects state-changing requests without valid CSRF tokens', async () => {
    const client = new HttpClient(server.baseUrl);
    await registerAndLogin(client, {
      name: 'Csrf User',
      email: 'csrf@example.com',
      password: 'Password123!',
    });

    // POST /todo/save without _csrf
    const noCsrfSave = await client.postForm('/todo/save', {
      title: 'Blocked Task',
      priority: 'High',
    });
    assert.equal(noCsrfSave.status, 403);

    // AJAX toggle without X-CSRF-Token
    const noCsrfAjax = await client.request('/toggle-status/507f1f77bcf86cd799439011', {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    assert.equal(noCsrfAjax.status, 403);
    assert.equal(noCsrfAjax.json().success, false);

    // POST /logout without _csrf
    const noCsrfLogout = await client.postForm('/logout', {});
    assert.equal(noCsrfLogout.status, 403);
  });

  it('binds CSRF tokens to the active session and enforces strict script CSP', async () => {
    const anonClient = new HttpClient(server.baseUrl);
    const { csrfToken: preLoginCsrf } = await anonClient.getCsrfToken('/login');

    // Login rotates session binding and CSRF cookie/token
    await registerAndLogin(anonClient, {
      name: 'Session Bind User',
      email: 'bind@example.com',
      password: 'Password123!',
    });

    // Using pre-login CSRF token after authentication must fail
    const staleRes = await anonClient.postForm('/todo/save', {
      _csrf: preLoginCsrf,
      title: 'Stale CSRF Attempt',
      priority: 'High',
    });
    assert.equal(staleRes.status, 403);

    // Verify strict CSP excludes 'unsafe-inline' from script-src
    const dashRes = await anonClient.request('/todo');
    const csp = dashRes.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("script-src 'self' https://cdn.jsdelivr.net"));
    assert.equal(csp.includes("script-src 'self' 'unsafe-inline'"), false);
  });

  it('escapes XSS payloads in dashboard and calendar HTML/JSON output', async () => {
    const client = new HttpClient(server.baseUrl);
    await registerAndLogin(client, {
      name: 'XSS User',
      email: 'xss@example.com',
      password: 'Password123!',
    });

    const xssTitle = '</script><img src=x onerror=alert(1)>';
    const xssDesc = '<script>window.__xss=1</script>';

    const formRes = await client.request('/todo/new');
    const csrfMatch = formRes.text.match(/name="_csrf"\s+value="([a-f0-9]+)"/);
    const subMatch = formRes.text.match(/name="submissionToken"\s+value="([a-f0-9]+)"/);

    const createRes = await client.postForm('/todo/save', {
      _csrf: csrfMatch[1],
      submissionToken: subMatch[1],
      title: xssTitle,
      description: xssDesc,
      dueDate: '2026-12-25',
      priority: 'High',
    });
    assert.equal(createRes.status, 302);

    const dashRes = await client.request('/todo');
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.text.includes('<img src=x onerror=alert(1)>'), false);
    assert.equal(dashRes.text.includes('<script>window.__xss=1</script>'), false);
    assert.ok(dashRes.text.includes('&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;'));

    const calRes = await client.request('/calendar');
    assert.equal(calRes.status, 200);
    // Ensure JSON script tag cannot be broken out of with </script>
    assert.equal(calRes.text.includes('</script><img'), false);
    assert.ok(calRes.text.includes('\\u003c/script>\\u003cimg'));
    // Ensure FullCalendar uses safe textContent rather than html template string
    const calJsRes = await client.request('/js/calendar.js');
    assert.equal(calJsRes.status, 200);
    assert.ok(calJsRes.text.includes('titleEl.textContent = arg.event.title'));
  });
});
