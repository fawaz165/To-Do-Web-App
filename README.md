# To-Do Web Application

A full-stack task management application built using **Node.js, Express.js, MongoDB, Mongoose, and EJS** following the **MVC (Model-View-Controller)** architecture. It supports secure JWT cookie authentication, CSRF protection, rate-limited login/registration, task prioritization, due-date calendar visualization with FullCalendar.js, dashboard statistics, and browser reminders.

---

## Live Demo

- **Live Application:** https://to-do-web-app-5bwf.onrender.com/

---

## Features

- **Authentication & Security**
  - User registration with email normalization, strong password enforcement, and duplicate-account protection
  - Password hashing with `bcryptjs`
  - Verified JWT authentication (`JWT_SECRET` from environment variables) stored in `HttpOnly`, `SameSite=Lax` cookies (`Secure` in production)
  - CSRF protection on all state-changing forms and AJAX requests (`_csrf` form field / `X-CSRF-Token` header)
  - Rate limiting on login and registration endpoints
  - Strict per-user task ownership enforcement and XSS-safe rendering in EJS and FullCalendar
- **Task & Priority Management**
  - Create, read, update, complete/reopen, and delete tasks
  - Duplicate-submission protection via one-time submission tokens
  - Priority levels (`High`, `Medium`, `Low`) with automatic priority sorting
  - Optional due dates, categories, and reminder timestamps
  - Single authoritative `Todo` MongoDB model with automatic backward-compatible startup migration from legacy embedded `todolist` arrays
- **Dashboard & Calendar**
  - Real-time Total, Completed, and Pending statistics with rollback on failed AJAX status toggles
  - Interactive FullCalendar.js month and week-list views with keyboard-accessible priority filters (`All Tasks`, `High`, `Medium`, `Low`)
  - Consistent color coding:
    - Overdue: `#ef4444` (Red)
    - Completed: `#22c55e` (Green)
    - High Priority: `#f97316` (Orange)
    - Medium Priority: `#3b82f6` (Blue)
    - Low Priority: `#8b5cf6` (Purple)
  - Browser Notification API reminders while the dashboard tab is open
    > **Note:** Browser reminders rely on the Web Notification API and only trigger while the application is open in your browser. They do not provide guaranteed background delivery when the browser or tab is closed.

---

## Tech Stack

- **Backend:** Node.js (22.x LTS), Express.js, Mongoose, JWT (`jsonwebtoken`), `bcryptjs`, `cookie-parser`, `method-override`, `dotenv`
- **Frontend:** EJS, HTML5, CSS3, Vanilla JavaScript, FullCalendar.js (`6.1.10`)
- **Database:** MongoDB / MongoDB Atlas
- **Testing & CI:** Built-in Node.js test runner (`node --test`), GitHub Actions

---

## Getting Started

### Prerequisites

- Node.js 22.x LTS (`"engines": { "node": "22.x" }`)
- A running local MongoDB instance or a MongoDB Atlas connection string

### Installation

```bash
git clone https://github.com/fawaz165/To-Do-Web-App.git
cd To-Do-Web-App
npm install
```

### Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

Required variables:

```env
MONGO_URI=mongodb://127.0.0.1:27017/todoDB
JWT_SECRET=<generate-with-crypto.randomBytes(32).toString('hex')>
PORT=3000
NODE_ENV=development
```

> **Note:** `MONGO_URI` is the primary database connection variable (`MONGODB_URI` is also accepted as a fallback). `JWT_SECRET` is required at startup and must be a cryptographically random value of at least 32 bytes (e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).

### Run Locally

```bash
npm start
```

For development with auto-restart:

```bash
npm run dev
```

Open your browser at `http://localhost:3000`.

### Legacy Data Migration, Backup & Recovery

Automatic migration on startup is intentionally disabled. While unmigrated `user.todolist` records exist, database-dependent routes return `503 Service Unavailable` until an authorized migration completes:

```bash
# 1. Inspect planned changes, collisions, and orphaned records without writing
node scripts/migrate-todos.js --dry-run

# 2. Export backup snapshot and apply authorized migration
node scripts/migrate-todos.js --apply --confirm-migration --backup-dir ./backups/migration

# 3. Restore from backup if rollback is needed
node scripts/migrate-todos.js --restore ./backups/migration --confirm-rollback
```

### Running Tests & Checks

Run syntax validation across all application modules:

```bash
npm run check
```

Run unit/HTTP tests:

```bash
npm test
```

Run the full suite including real MongoDB integration tests against an isolated test database:

```bash
TEST_MONGO_URI=mongodb://127.0.0.1:27017/todo_test npm test
```

---

## Project Structure

```text
├── app.js                          # Express app factory & server entrypoint
├── config/
│   └── env.js                      # Environment & cookie configuration
├── controllers/
│   ├── registrationController.js   # Auth, registration, login, logout
│   └── todoController.js           # Task CRUD, status toggle, calendar
├── middleware/
│   ├── authMiddleware.js           # Verified JWT & DB user check, noCache
│   ├── csrfMiddleware.js           # Signed double-submit cookie CSRF defense
│   ├── rateLimitMiddleware.js      # Sliding-window auth rate limiter
│   └── securityMiddleware.js       # HTTP security headers & CSP
├── models/
│   ├── Todo.js                     # Authoritative Todo schema (with user ref)
│   └── User.js                     # User schema (collection: registerarions)
├── routes/
│   ├── regRouter.js                # Public & auth routes
│   └── todoRouter.js               # Protected task & calendar routes
├── services/
│   └── migrationService.js         # Legacy embedded todolist -> Todo migration
├── utils/
│   ├── dateUtils.js                # Timezone-safe date keys, overdue & sorting
│   └── validation.js               # Server-side input validation & normalization
├── views/
│   ├── partials/navbar.ejs
│   ├── calendar.ejs
│   ├── edit_form.ejs
│   ├── error.ejs
│   ├── form.ejs
│   ├── home.ejs
│   ├── login_form.ejs
│   ├── register.ejs
│   └── todo.ejs
├── public/
│   └── styles.css
├── tests/                          # Automated unit & integration tests
├── .env.example
├── .github/workflows/ci.yml
├── package.json
└── README.md
```

---

## Author

**Fawaz Ahmed**

- GitHub: https://github.com/fawaz165
