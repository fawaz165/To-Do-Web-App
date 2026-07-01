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

app.use('/', regRouter)
app.use('/', requireAuth, router)

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/todoDB';

mongoose
  .connect(MONGO_URI)
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error(err);
  });
