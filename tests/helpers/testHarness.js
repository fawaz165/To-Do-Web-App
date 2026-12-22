import mongoose from 'mongoose';

process.env.JWT_SECRET =
  process.env.JWT_SECRET || '8f4c2b91a0d7e63c51f8a290b4e7d123456789abcdef0123456789abcdef0123';
process.env.NODE_ENV = 'test';

const { default: User } = await import('../../models/User.js');
const { default: Todo } = await import('../../models/Todo.js');
const { createApp } = await import('../../app.js');
const { loginRateLimiter, registerRateLimiter } = await import('../../routes/regRouter.js');

function clone(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return new Date(val.getTime());
  if (val instanceof mongoose.Types.ObjectId) return new mongoose.Types.ObjectId(val);
  if (Array.isArray(val)) return val.map(clone);
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = clone(v);
    }
    return out;
  }
  return val;
}

function matchesFilter(doc, filter = {}) {
  for (const [key, expected] of Object.entries(filter)) {
    if (key === 'todolist.0' && expected && expected.$exists === true) {
      if (!Array.isArray(doc.todolist) || doc.todolist.length === 0) return false;
      continue;
    }
    const actual = doc[key];
    if (expected instanceof mongoose.Types.ObjectId || key === '_id' || key === 'user') {
      if (String(actual) !== String(expected)) return false;
    } else if (actual !== expected) {
      return false;
    }
  }
  return true;
}

function applySelect(doc, fieldsStr) {
  if (!fieldsStr) return doc;
  const fields = fieldsStr.trim().split(/\s+/);
  const isExclusion = fields.every((f) => f.startsWith('-'));
  if (isExclusion) {
    const excluded = new Set(fields.map((f) => f.slice(1)));
    const out = {};
    for (const [k, v] of Object.entries(doc)) {
      if (!excluded.has(k)) out[k] = v;
    }
    return out;
  }
  const out = { _id: doc._id };
  for (const f of fields) {
    if (f in doc) out[f] = doc[f];
  }
  return out;
}

function makeQuery(resolver) {
  let selectStr = null;
  let leanMode = false;

  const query = {
    select(fields) {
      selectStr = fields;
      return query;
    },
    lean() {
      leanMode = true;
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve()
        .then(() => resolver({ selectStr, leanMode }))
        .then(resolve, reject);
    },
  };
  return query;
}

export function createInMemoryDatabase() {
  const store = {
    users: [],
    todos: [],
    failNextOperation: false,
  };

  function checkFailure() {
    if (store.failNextOperation) {
      store.failNextOperation = false;
      throw new Error('Simulated database failure');
    }
  }

  function wrapTodoDoc(raw) {
    if (!raw) return null;
    const doc = clone(raw);
    doc.save = async () => {
      checkFailure();
      const idx = store.todos.findIndex((t) => String(t._id) === String(doc._id));
      const updated = {
        ...clone(doc),
        updatedAt: new Date(),
      };
      delete updated.save;
      if (idx >= 0) store.todos[idx] = updated;
      return wrapTodoDoc(updated);
    };
    return doc;
  }

  function wrapUserDoc(raw) {
    if (!raw) return null;
    const doc = clone(raw);
    doc.save = async () => {
      checkFailure();
      const idx = store.users.findIndex((u) => String(u._id) === String(doc._id));
      const updated = { ...clone(doc), updatedAt: new Date() };
      delete updated.save;
      if (idx >= 0) store.users[idx] = updated;
      return wrapUserDoc(updated);
    };
    return doc;
  }

  User.findOne = (filter) =>
    makeQuery(({ selectStr, leanMode }) => {
      checkFailure();
      const found = store.users.find((u) => matchesFilter(u, filter));
      if (!found) return null;
      const projected = applySelect(clone(found), selectStr);
      return leanMode ? projected : wrapUserDoc(projected);
    });

  User.findById = (id) =>
    makeQuery(({ selectStr, leanMode }) => {
      checkFailure();
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const found = store.users.find((u) => String(u._id) === String(id));
      if (!found) return null;
      const projected = applySelect(clone(found), selectStr);
      return leanMode ? projected : wrapUserDoc(projected);
    });

  User.find = (filter = {}) =>
    makeQuery(({ selectStr, leanMode }) => {
      checkFailure();
      return store.users
        .filter((u) => matchesFilter(u, filter))
        .map((u) => {
          const projected = applySelect(clone(u), selectStr);
          return leanMode ? projected : wrapUserDoc(projected);
        });
    });

  User.create = async (data) => {
    checkFailure();
    const email = String(data.email).trim().toLowerCase();
    if (store.users.some((u) => u.email === email)) {
      const err = new Error('Duplicate key error');
      err.code = 11000;
      throw err;
    }
    const now = new Date();
    const doc = {
      _id: data._id ? new mongoose.Types.ObjectId(data._id) : new mongoose.Types.ObjectId(),
      name: String(data.name).trim(),
      email,
      password: data.password,
      ...(Array.isArray(data.todolist) ? { todolist: clone(data.todolist) } : {}),
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(doc);
    return wrapUserDoc(doc);
  };

  User.updateOne = async (filter, update) => {
    checkFailure();
    const user = store.users.find((u) => matchesFilter(u, filter));
    if (!user) return { matchedCount: 0, modifiedCount: 0 };
    if (update.$set) {
      Object.assign(user, clone(update.$set));
    }
    if (update.$unset) {
      for (const k of Object.keys(update.$unset)) {
        delete user[k];
      }
    }
    user.updatedAt = new Date();
    return { matchedCount: 1, modifiedCount: 1 };
  };

  Todo.find = (filter = {}) =>
    makeQuery(({ selectStr, leanMode }) => {
      checkFailure();
      return store.todos
        .filter((t) => matchesFilter(t, filter))
        .map((t) => {
          const projected = applySelect(clone(t), selectStr);
          return leanMode ? projected : wrapTodoDoc(projected);
        });
    });

  Todo.findOne = (filter = {}) =>
    makeQuery(({ selectStr, leanMode }) => {
      checkFailure();
      const found = store.todos.find((t) => matchesFilter(t, filter));
      if (!found) return null;
      const projected = applySelect(clone(found), selectStr);
      return leanMode ? projected : wrapTodoDoc(projected);
    });

  Todo.findById = (id) =>
    makeQuery(({ selectStr, leanMode }) => {
      checkFailure();
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const found = store.todos.find((t) => String(t._id) === String(id));
      if (!found) return null;
      const projected = applySelect(clone(found), selectStr);
      return leanMode ? projected : wrapTodoDoc(projected);
    });

  Todo.create = async (data) => {
    checkFailure();
    if (!data.user) throw new Error('Todo validation failed: user is required');
    if (!data.title || !String(data.title).trim()) {
      throw new Error('Todo validation failed: title is required');
    }
    const submissionToken =
      typeof data.submissionToken === 'string' && data.submissionToken ? data.submissionToken : null;
    if (
      submissionToken &&
      store.todos.some(
        (t) => String(t.user) === String(data.user) && t.submissionToken === submissionToken
      )
    ) {
      const err = new Error('Duplicate submissionToken');
      err.code = 11000;
      throw err;
    }

    const now = new Date();
    const doc = {
      _id: data._id ? new mongoose.Types.ObjectId(data._id) : new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(data.user),
      title: String(data.title).trim(),
      description: data.description ? String(data.description).trim() : '',
      status: data.status || 'Pending',
      dueDate: data.dueDate ? new Date(data.dueDate) : null,
      priority: data.priority || 'Medium',
      category: data.category ? String(data.category).trim() : 'General',
      reminder: data.reminder ? new Date(data.reminder) : null,
      submissionToken,
      createdAt: now,
      updatedAt: now,
    };
    store.todos.push(doc);
    return wrapTodoDoc(doc);
  };

  Todo.findOneAndUpdate = (filter, update) =>
    makeQuery(({ selectStr, leanMode }) => {
      checkFailure();
      const idx = store.todos.findIndex((t) => matchesFilter(t, filter));
      if (idx < 0) return null;
      const target = store.todos[idx];
      if (update.$set) {
        Object.assign(target, clone(update.$set));
      }
      target.updatedAt = new Date();
      const projected = applySelect(clone(target), selectStr);
      return leanMode ? projected : wrapTodoDoc(projected);
    });

  Todo.findOneAndDelete = (filter) =>
    makeQuery(({ selectStr, leanMode }) => {
      checkFailure();
      const idx = store.todos.findIndex((t) => matchesFilter(t, filter));
      if (idx < 0) return null;
      const [removed] = store.todos.splice(idx, 1);
      const projected = applySelect(clone(removed), selectStr);
      return leanMode ? projected : wrapTodoDoc(projected);
    });

  Todo.updateOne = async (filter, update) => {
    checkFailure();
    const todo = store.todos.find((t) => matchesFilter(t, filter));
    if (!todo) return { matchedCount: 0, modifiedCount: 0 };
    if (update.$set) {
      Object.assign(todo, clone(update.$set));
    }
    todo.updatedAt = new Date();
    return { matchedCount: 1, modifiedCount: 1 };
  };

  return {
    store,
    reset() {
      store.users.length = 0;
      store.todos.length = 0;
      store.failNextOperation = false;
      loginRateLimiter.reset();
      registerRateLimiter.reset();
    },
  };
}

export async function startTestServer() {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

export class HttpClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
    this.rawSetCookies = [];
  }

  _updateCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    this.rawSetCookies.push(...setCookies);
    for (const header of setCookies) {
      const [pair] = header.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const name = pair.slice(0, eqIdx).trim();
      const val = pair.slice(eqIdx + 1).trim();
      if (!val || /Max-Age=0/i.test(header) || /Expires=Thu, 01 Jan 1970/i.test(header)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  _cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async request(path, { method = 'GET', headers = {}, body, redirect = 'manual' } = {}) {
    const reqHeaders = { ...headers };
    const cookieStr = this._cookieHeader();
    if (cookieStr) {
      reqHeaders.Cookie = cookieStr;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body,
      redirect,
    });
    this._updateCookies(res);
    const text = await res.text();
    return {
      status: res.status,
      headers: res.headers,
      location: res.headers.get('location'),
      text,
      json: () => JSON.parse(text),
    };
  }

  async getCsrfToken(path = '/login') {
    const res = await this.request(path);
    const match =
      res.text.match(/name="_csrf"\s+value="([a-f0-9]+)"/) ||
      res.text.match(/name="csrf-token"\s+content="([a-f0-9]+)"/);
    return { csrfToken: match ? match[1] : null, res };
  }

  async postForm(path, data, { headers = {}, redirect = 'manual' } = {}) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined && v !== null) {
        params.set(k, String(v));
      }
    }
    return this.request(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...headers,
      },
      body: params.toString(),
      redirect,
    });
  }
}

export async function registerAndLogin(client, { name, email, password }) {
  const { csrfToken: regCsrf } = await client.getCsrfToken('/register');
  const regRes = await client.postForm('/register', {
    _csrf: regCsrf,
    name,
    email,
    password,
  });

  const { csrfToken: loginCsrf } = await client.getCsrfToken('/login');
  const loginRes = await client.postForm('/login', {
    _csrf: loginCsrf,
    email,
    password,
  });

  return { regRes, loginRes };
}
