import express from 'express';
import {
  getLogin,
  homeController,
  loginController,
  logout,
  registerController,
  saveRegistration,
} from '../controllers/registrationController.js';
import { noCache } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimitMiddleware.js';

export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  message: 'Too many login attempts. Please wait 15 minutes before trying again.',
  viewName: 'login_form',
});

export const registerRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  message: 'Too many registration attempts. Please try again later.',
  viewName: 'register',
});

const regRouter = express.Router();

regRouter.get('/', homeController);
regRouter.get('/login', noCache, getLogin);
regRouter.post('/login', loginRateLimiter, loginController);
regRouter.get('/register', noCache, registerController);
regRouter.post('/register', registerRateLimiter, saveRegistration);
regRouter.post('/logout', logout);
regRouter.get('/logout', (req, res) => res.redirect('/todo'));

export default regRouter;
