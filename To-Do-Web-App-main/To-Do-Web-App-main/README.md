# 📝 Premium To-Do Web Application

A sophisticated, full-stack Task Management system built with the **MVC (Model-View-Controller)** architecture. This application features a modern **Glassmorphism UI**, real-time dashboard analytics, and advanced task tracking capabilities.

---

## 🚀 Key Features

### 🔐 Authentication & Security
- **User Accounts**: Secure registration and login system.
- **JWT Authentication**: State-of-the-art security using JSON Web Tokens stored in HTTP-only cookies.
- **Password Hashing**: Industry-standard encryption using `bcryptjs`.

### 📅 Task Management
- **Full CRUD**: Create, view, update, and delete tasks with ease.
- **Priority Levels**: Organize work using `High`, `Medium`, and `Low` priority tags.
- **Due Dates**: Set deadlines and automatically track **Overdue** tasks with visual alerts.
- **Status Toggling**: Instantly switch tasks between `Pending` and `Completed` status.

### 📊 Advanced Visualization
- **Dynamic Dashboard**: Real-time statistics showing Total, Completed, and Pending tasks.
- **Calendar View**: Integrated `FullCalendar.js` to visualize deadlines on a monthly/weekly grid.
- **Smart Reminders**: Opt-in browser notifications for tasks due within 24 hours.

### 🎨 Modern Design
- **Antigravity UI**: A premium design language using glassmorphism (frosted glass effects).
- **Responsive Layout**: Fully optimized for desktop, tablet, and mobile screens.
- **Micro-animations**: Smooth transitions and hover effects for a premium feel.

---

## 🛠️ Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Backend** | Node.js, Express.js |
| **Database** | MongoDB, Mongoose ODM |
| **Frontend** | EJS (Templates), Vanilla CSS, JavaScript |
| **Security** | JWT, bcryptjs, Cookie-parser |
| **Tools** | method-override, FullCalendar.js |

---

## 📂 Project Structure

```text
├── app.js                # Entry point & server configuration
├── models/               # Mongoose Schemas (Data layer)
│   ├── todo_model.js     # Task structure
│   └── registerarion.js  # User structure with nested tasks
├── controler/            # Logic handlers (Controller layer)
│   ├── todoControler.js  # Task business logic
│   └── registrationControler.js # Auth logic
├── router/               # Route definitions
│   ├── todoRouter.js     # Protected task routes
│   └── regRouter.js      # Public auth routes
├── views/                # EJS Templates (View layer)
│   ├── home.ejs          # Landing page
│   ├── todo.ejs          # Main dashboard
│   ├── calendar.ejs      # Calendar view
│   └── edit_form.ejs     # Task modification
└── public/               # Static assets (CSS, JS, Images)
    └── styles.css        # Premium Antigravity styling
```

---

## ⚙️ Installation & Setup

### 1. Prerequisites
- [Node.js](https://nodejs.org/) installed.
- [MongoDB](https://www.mongodb.com/try/download/community) running locally or on Atlas.

### 2. Clone & Install
```bash
# Navigate to project directory
cd TodoList-main

# Install dependencies
npm install
```

### 3. Database Configuration
Ensure your MongoDB connection string in `app.js` is correct:
```javascript
mongoose.connect('mongodb://127.0.0.1:27017/todoDB')
```

### 4. Run the Application
```bash
# Start the server
node app.js
```
The app will be live at `http://localhost:3000`.

---

## 🔔 Browser Reminders
To enable reminders:
1. Click the **"Enable Reminders"** button on the dashboard.
2. Grant notification permission when prompted by the browser.
3. The app will automatically notify you about tasks due soon.

---
