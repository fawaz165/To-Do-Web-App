import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {
  createInMemoryDatabase,
  HttpClient,
  registerAndLogin,
  startTestServer,
} from './helpers/testHarness.js';

const db = createInMemoryDatabase();

describe('Authentication, JWT verification, rate limiting, and cookies', () => {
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

  it('registers a user with normalized email, sets HttpOnly/SameSite cookies on login, and clears cookie on logout', async () => {
    const client = new HttpClient(server.baseUrl);
    const { regRes, loginRes } = await registerAndLogin(client, {
      name: 'Jane Doe',
      email: '  JANE.DOE@Example.com ',
      password: 'Password123!',
    });

    assert.equal(regRes.status, 302);
    assert.equal(regRes.location, '/login?registered=1');

    assert.equal(loginRes.status, 302);
    assert.equal(loginRes.location, '/todo');

    const jwtCookieHeader = client.rawSetCookies.find((c) => c.startsWith('jwt='));
    assert.ok(jwtCookieHeader);
    assert.match(jwtCookieHeader, /HttpOnly/i);
    assert.match(jwtCookieHeader, /SameSite=Lax/i);

    const dashRes = await client.request('/todo');
    assert.equal(dashRes.status, 200);
    assert.ok(dashRes.text.includes('Jane Doe'));

    // Logout via POST with CSRF token
    const csrfMatch = dashRes.text.match(/name="_csrf"\s+value="([a-f0-9]+)"/);
    const logoutRes = await client.postForm('/logout', { _csrf: csrfMatch[1] });
    assert.equal(logoutRes.status, 302);
    assert.equal(logoutRes.location, '/');
    assert.equal(client.cookies.has('jwt'), false);

    // Protected route after logout redirects to /login
    const afterLogout = await client.request('/todo');
    assert.equal(afterLogout.status, 302);
    assert.equal(afterLogout.location, '/login');
  });

  it('rejects weak passwords and duplicate email registrations', async () => {
    const client = new HttpClient(server.baseUrl);
    const { csrfToken } = await client.getCsrfToken('/register');

    const weakRes = await client.postForm('/register', {
      _csrf: csrfToken,
      name: 'Weak User',
      email: 'weak@example.com',
      password: 'password',
    });
    assert.equal(weakRes.status, 400);
    assert.ok(weakRes.text.includes('uppercase'));

    await registerAndLogin(client, {
      name: 'First User',
      email: 'dup@example.com',
      password: 'Password123!',
    });

    const { csrfToken: csrf2 } = await client.getCsrfToken('/register');
    const dupRes = await client.postForm('/register', {
      _csrf: csrf2,
      name: 'Second User',
      email: '  DUP@EXAMPLE.COM ',
      password: 'Password123!',
    });
    assert.equal(dupRes.status, 409);
    assert.ok(dupRes.text.includes('already exists'));
  });

  it('returns generic 401 on invalid credentials and enforces login rate limiting', async () => {
    const client = new HttpClient(server.baseUrl);
    await registerAndLogin(client, {
      name: 'Rate Limit User',
      email: 'limit@example.com',
      password: 'Password123!',
    });

    const logoutRes = await client.request('/todo');
    const logoutCsrf = logoutRes.text.match(/name="_csrf"\s+value="([a-f0-9]+)"/)[1];
    await client.postForm('/logout', { _csrf: logoutCsrf });

    // Wrong password and unknown email must produce identical generic error
    const { csrfToken } = await client.getCsrfToken('/login');
    const badPass = await client.postForm('/login', {
      _csrf: csrfToken,
      email: 'limit@example.com',
      password: 'WrongPassword1!',
    });
    assert.equal(badPass.status, 401);
    assert.ok(badPass.text.includes('Invalid email or password.'));

    const badEmail = await client.postForm('/login', {
      _csrf: csrfToken,
      email: 'nobody@example.com',
      password: 'WrongPassword1!',
    });
    assert.equal(badEmail.status, 401);
    assert.ok(badEmail.text.includes('Invalid email or password.'));

    // Trigger rate limit (10 attempts max per window; 3 already used above including initial login)
    let rateLimited = false;
    for (let i = 0; i < 12; i++) {
      const attempt = await client.postForm('/login', {
        _csrf: csrfToken,
        email: 'limit@example.com',
        password: 'WrongPassword1!',
      });
      if (attempt.status === 429) {
        rateLimited = true;
        assert.ok(attempt.headers.get('retry-after'));
        break;
      }
    }
    assert.equal(rateLimited, true);
  });

  it('rejects forged or invalid JWT cookies and returns 401 JSON for AJAX protected routes', async () => {
    const client = new HttpClient(server.baseUrl);
    const forgedToken = jwt.sign({ id: '507f1f77bcf86cd799439011' }, 'wrong-secret');
    client.cookies.set('jwt', forgedToken);

    const htmlRes = await client.request('/todo');
    assert.equal(htmlRes.status, 302);
    assert.equal(htmlRes.location, '/login');

    client.cookies.set('jwt', forgedToken);
    const jsonRes = await client.request('/toggle-status/507f1f77bcf86cd799439011', {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    // CSRF runs before auth or if CSRF token is provided, auth rejects with 401
    assert.ok([401, 403].includes(jsonRes.status));

    // With valid CSRF token, forged JWT must be rejected with 401 JSON
    const { csrfToken } = await client.getCsrfToken('/login');
    client.cookies.set('jwt', forgedToken);
    const authFailJson = await client.request('/toggle-status/507f1f77bcf86cd799439011', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
      },
    });
    assert.equal(authFailJson.status, 401);
    assert.equal(authFailJson.json().success, false);
  });

  it('serves home page, redirects unknown unauthenticated routes, and returns 404 when authenticated', async () => {
    const client = new HttpClient(server.baseUrl);
    const home = await client.request('/');
    assert.equal(home.status, 200);
    assert.ok(home.text.includes('To-Do Web Application'));

    const unauthMissing = await client.request('/non-existent-route');
    assert.equal(unauthMissing.status, 302);
    assert.equal(unauthMissing.location, '/login');

    await registerAndLogin(client, {
      name: 'Nav User',
      email: 'nav@example.com',
      password: 'Password123!',
    });

    const missing = await client.request('/non-existent-route');
    assert.equal(missing.status, 404);
    assert.ok(missing.text.includes('Page Not Found'));
  });
});
