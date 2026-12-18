# ✅ To-Do Web Application

A secure, full-stack task management application built using **Node.js, Express.js, MongoDB Atlas, and EJS**. The application enables users to securely manage daily tasks with complete CRUD functionality, JWT-based authentication, real-time dashboard analytics, an interactive calendar, and browser reminders.

---

## 🚀 Live Demo

🔗 **Live Application:** https://to-do-web-app-5bwf.onrender.com/

---

## 📖 About the Project

The To-Do Web Application is a feature-rich task management system developed using the **MVC (Model-View-Controller)** architecture. It allows users to securely register, log in, and organize their daily tasks through an intuitive dashboard.

The application includes task prioritization, due date management, calendar visualization, browser reminder notifications, and real-time task statistics. It is deployed on **Render** with **MongoDB Atlas** providing cloud-based database storage.

---

## ✨ Features

- 🔐 Secure user registration and login
- 🔒 JWT-based authentication with HTTP-only cookies
- 🔑 Password hashing using **bcryptjs**
- ✅ Create, read, update, and delete tasks
- 📌 Task priority levels (High, Medium, Low)
- 📅 Due date management
- ⏰ Automatic overdue task detection
- ✔️ Toggle task status between Pending and Completed
- 📊 Dashboard with real-time task statistics
- 🗓️ Interactive calendar using **FullCalendar.js**
- 🔔 Browser reminder notifications for upcoming tasks
- 📱 Fully responsive user interface

---

## 🛠️ Tech Stack

### 🎨 Frontend
- HTML5
- CSS3
- JavaScript
- EJS

### ⚙️ Backend
- Node.js
- Express.js

### 🗄️ Database
- MongoDB Atlas
- Mongoose

### 🔐 Authentication
- JWT (JSON Web Token)
- bcryptjs
- Cookie Parser

### 🚀 Deployment
- Render

### 🧰 Other Tools
- FullCalendar.js
- Method Override
- Git
- GitHub

---

## ⚙️ Getting Started

### 📋 Prerequisites

- Node.js (v16 or later)
- MongoDB Atlas account or a local MongoDB installation

### 📥 Installation

Clone the repository:

```bash
git clone https://github.com/fawaz165/To-Do-Web-App.git
cd To-Do-Web-App
```

Install dependencies:

```bash
npm install
```

Create a `.env` file in the project root:

```env
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=a_long_random_string
```

Start the application:

```bash
npm start
```

---

## 💻 Run Locally

After starting the application, open your browser and navigate to:

```
http://localhost:3000
```

---

## 📂 Project Structure

```text
├── app.js
├── models/
├── controler/
├── router/
├── views/
├── public/
├── package.json
├── package-lock.json
└── README.md
```

---

## 🚀 Future Improvements

- 👥 Task sharing and collaboration
- 📧 Email reminders
- 📎 File attachments
- 🏷️ Task categories and labels
- 🔍 Advanced search and filtering
- 📈 Productivity analytics
- 🌙 Dark mode
- 📱 Progressive Web App (PWA) support

---

## 👨‍💻 Author

**Fawaz Ahmed**

- GitHub: https://github.com/fawaz165

---

## ⭐ Support

If you found this project helpful, consider giving it a ⭐ on GitHub.