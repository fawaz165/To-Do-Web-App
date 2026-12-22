import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import {
  getAuthCookieOptions,
  getClearCookieOptions,
  getJwtSecret,
  JWT_MAX_AGE_SECONDS,
} from '../config/env.js';
import { wantsJson } from '../middleware/authMiddleware.js';
import { rotateCsrfToken } from '../middleware/csrfMiddleware.js';
import { validateLoginInput, validateRegistrationInput } from '../utils/validation.js';

function createToken(id, sid) {
  return jwt.sign({ id: String(id), sid }, getJwtSecret(), {
    expiresIn: JWT_MAX_AGE_SECONDS,
  });
}

export function homeController(req, res) {
  res.render('home');
}

export function getLogin(req, res) {
  const success =
    req.query.registered === '1'
      ? 'Account created successfully! Please log in with your credentials.'
      : null;

  res.render('login_form', {
    error: null,
    success,
    values: { email: '' },
  });
}

export async function loginController(req, res) {
  const { error: validationError, values } = validateLoginInput(req.body);
  if (validationError) {
    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: validationError });
    }
    return res.status(400).render('login_form', {
      error: validationError,
      success: null,
      values,
    });
  }

  try {
    const user = await User.findOne({ email: values.email });
    const passwordMatches = user
      ? await bcrypt.compare(values.password, user.password)
      : false;

    if (!user || !passwordMatches) {
      const message = 'Invalid email or password.';
      if (wantsJson(req)) {
        return res.status(401).json({ success: false, message });
      }
      return res.status(401).render('login_form', {
        error: message,
        success: null,
        values: { email: values.email },
      });
    }

    const sid = crypto.randomUUID();
    const token = createToken(user._id, sid);
    res.cookie('jwt', token, getAuthCookieOptions());
    rotateCsrfToken(res, sid);

    if (wantsJson(req)) {
      return res.status(200).json({ success: true, redirect: '/todo' });
    }
    return res.redirect('/todo');
  } catch (err) {
    console.error('Login error:', err.message);
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Unable to log in right now.' });
    }
    return res.status(500).render('login_form', {
      error: 'Unable to log in right now. Please try again shortly.',
      success: null,
      values: { email: values.email },
    });
  }
}

export function registerController(req, res) {
  res.render('register', {
    error: null,
    values: { name: '', email: '' },
  });
}

export async function saveRegistration(req, res) {
  const { error: validationError, values } = validateRegistrationInput(req.body);
  if (validationError) {
    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: validationError });
    }
    return res.status(400).render('register', {
      error: validationError,
      values,
    });
  }

  try {
    const existingUser = await User.findOne({ email: values.email }).lean();
    if (existingUser) {
      const duplicateMsg = 'An account with this email already exists.';
      if (wantsJson(req)) {
        return res.status(409).json({ success: false, message: duplicateMsg });
      }
      return res.status(409).render('register', {
        error: duplicateMsg,
        values: { name: values.name, email: values.email },
      });
    }

    const hashedPassword = await bcrypt.hash(values.password, 12);
    await User.create({
      name: values.name,
      email: values.email,
      password: hashedPassword,
    });

    if (wantsJson(req)) {
      return res.status(201).json({ success: true, redirect: '/login?registered=1' });
    }
    return res.redirect('/login?registered=1');
  } catch (err) {
    if (err && err.code === 11000) {
      const duplicateMsg = 'An account with this email already exists.';
      if (wantsJson(req)) {
        return res.status(409).json({ success: false, message: duplicateMsg });
      }
      return res.status(409).render('register', {
        error: duplicateMsg,
        values: { name: values.name, email: values.email },
      });
    }

    console.error('Registration error:', err.message);
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Server error during registration.' });
    }
    return res.status(500).render('register', {
      error: 'Unable to create your account right now. Please try again.',
      values: { name: values.name, email: values.email },
    });
  }
}

export function logout(req, res) {
  res.clearCookie('jwt', getClearCookieOptions());
  rotateCsrfToken(res, 'anon');
  if (wantsJson(req)) {
    return res.status(200).json({ success: true, redirect: '/' });
  }
  return res.redirect('/');
}
