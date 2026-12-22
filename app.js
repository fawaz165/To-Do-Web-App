import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import express from 'express';
import cookieParser from 'cookie-parser';
import methodOverride from 'method-override';
import { getJwtSecret, getMongoUri } from './config/env.js';
import { requireAuth, wantsJson } from './middleware/authMiddleware.js';
import { csrfProtection } from './middleware/csrfMiddleware.js';
import { securityHeaders } from './middleware/securityMiddleware.js';
import regRouter from './routes/regRouter.js';
import todoRouter from './routes/todoRouter.js';
import { isLegacyMigrationRequired } from './services/migrationService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STATIC_PUBLIC_PATHS = new Set(['/', '/login', '/register']);

export function createApp({ checkDbConnection = false } = {}) {
  // Validate JWT_SECRET at startup before serving any requests
  getJwtSecret();

  const app = express();
  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  app.use(securityHeaders);
  app.get('/favicon.ico', (req, res) => res.status(204).end());
  app.use(express.static(path.join(__dirname, 'public')));
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(methodOverride('_method'));

  app.use((req, res, next) => {
    res.locals.user = null;
    res.locals.currentPath = req.path;
    next();
  });

  app.use(csrfProtection);

  if (checkDbConnection) {
    app.use(async (req, res, next) => {
      const needsDatabase = req.method !== 'GET' || !STATIC_PUBLIC_PATHS.has(req.path);
      if (!needsDatabase) {
        return next();
      }

      if (mongoose.connection.readyState !== 1) {
        if (wantsJson(req)) {
          return res.status(503).json({
            success: false,
            message: 'The application is connecting to the database. Please try again shortly.',
          });
        }
        return res.status(503).render('error', {
          title: 'Service Starting',
          statusCode: 503,
          message: 'The application is connecting to the database. Please try again in a few seconds.',
          backUrl: '/',
        });
      }

      try {
        const migrationPending = await isLegacyMigrationRequired();
        if (migrationPending) {
          if (wantsJson(req)) {
            return res.status(503).json({
              success: false,
              message: 'Service unavailable until the required database migration is completed.',
            });
          }
          return res.status(503).render('error', {
            title: 'Maintenance Required',
            statusCode: 503,
            message:
              'Database-dependent routes are temporarily unavailable until the required legacy data migration is completed.',
            backUrl: '/',
          });
        }
      } catch (err) {
        return next(err);
      }

      return next();
    });
  }

  app.use('/', regRouter);
  app.use('/', requireAuth, todoRouter);

  app.use((req, res) => {
    if (wantsJson(req)) {
      return res.status(404).json({ success: false, message: 'Resource not found.' });
    }
    return res.status(404).render('error', {
      title: 'Page Not Found',
      statusCode: 404,
      message: 'The page you are looking for does not exist.',
      backUrl: '/',
    });
  });

  app.use((err, req, res, next) => {
    console.error('Unhandled error:', err.message);
    if (res.headersSent) {
      return next(err);
    }
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Internal server error.' });
    }
    return res.status(500).render('error', {
      title: 'Server Error',
      statusCode: 500,
      message: 'An unexpected error occurred. Please try again later.',
      backUrl: '/',
    });
  });

  return app;
}

export async function startServer() {
  const PORT = process.env.PORT || 3000;
  const MONGO_URI = getMongoUri();
  const app = createApp({ checkDbConnection: true });

  const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });

  const connectWithRetry = async () => {
    try {
      await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10000 });
      console.log('Connected to MongoDB');
      const migrationRequired = await isLegacyMigrationRequired();
      if (migrationRequired) {
        console.warn(
          'Legacy embedded tasks detected. Automatic migration is disabled; DB-dependent routes will return 503 until you run: node scripts/migrate-todos.js --apply --confirm-migration --backup-dir ./backups/migration'
        );
      }
    } catch (err) {
      console.error('MongoDB connection failed, retrying in 5 seconds:', err.message);
      setTimeout(connectWithRetry, 5000).unref();
    }
  };

  await connectWithRetry();
  return server;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Startup failed:', err.message);
    process.exit(1);
  });
}

export default createApp;
