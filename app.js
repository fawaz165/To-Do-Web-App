import mongoose from 'mongoose';
import express from 'express';
import cookieParser from 'cookie-parser';
import router from './router/todoRouter.js';
import regRouter from './router/regRouter.js'
import methodOverRide from 'method-override';
import requireAuth from './midlware/authmidleware.js';
import dotenv from "dotenv";
dotenv.config();

const app = express();

app.use(methodOverRide('_method'));
app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(express.urlencoded({ extended: false }))
app.use(cookieParser());

// These pages do not need the database. Everything else waits until it is connected.
const staticPages = ['/', '/login', '/register'];
app.use((req, res, next) => {
  const needsDatabase = req.method !== 'GET' || !staticPages.includes(req.path);
  if (needsDatabase && mongoose.connection.readyState !== 1) {
    return res.status(503).send('The app is starting up. Please try again in a few seconds.');
  }
  next();
});

app.use('/', regRouter)
app.use('/', requireAuth, router)

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/todoDB';

// Start the web server first so visitors get a page while the database connects.
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

const connectToDatabase = async () => {
  try {
    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    console.log('Connected to MongoDB');
  } catch (err) {
    console.error('MongoDB connection failed, retrying in 5 seconds:', err.message);
    setTimeout(connectToDatabase, 5000);
  }
};
connectToDatabase();
