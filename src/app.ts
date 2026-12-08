import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors, { type CorsOptions } from 'cors';
import helmet from 'helmet';
import { rateLimiter } from './middlewares/rateLimiter.middleware';
import { sanitizeMiddleware } from './utils/sanitizer';
import { errorMiddleware } from './middlewares/error.middleware';
import { NotFoundError } from './errors/appError';
import authRoutes from './modules/auth/auth.routes';
import commonRotes from './modules/common/common.routes';
import adminRoutes from './modules/admin/admin.routes';

const app: Express = express();

// ==========================================
// 1. Security Header Layering & Clickjacking Defenses
// ==========================================
// Helmet secures HTTP headers (anti-clickjacking via frameguard, CSP, DNS prefetch blocker)
app.use(helmet());

// Cross-Origin Resource Sharing (CORS) configurations
app.use(
  cors({
    origin: '*', // Restrict to specific trusted domains in production settings
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

// Limit JSON parsing payloads to deter JSON payload DDoS stressors while allowing bulk manual payloads
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ==========================================
// 2. Global Request Security Protections
// ==========================================
app.use(rateLimiter); // Enforces API request frequency quotas (anti DDoS / brute force)
app.use(sanitizeMiddleware); // Intercepts and deep cleans body, query, and params of XSS scripts

// ==========================================
// 3. Application Route Mappings
// ==========================================
app.use('/api/v1/common', commonRotes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/admin', adminRoutes);

/**
 * Health-Check Endpoint for server uptime polling and microservices orchestration
 */
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'success',
    message: 'employee_vehicle_portal Backend application is running and healthy.',
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// 4. Undefined Route Handler (404 Not Found)
// ==========================================
app.use((req: Request, _res: Response, next: NextFunction) => {
  next(new NotFoundError(`The requested path ${req.method} "${req.path}" does not exist.`));
});

// ==========================================
// 5. Global Error Handling Middleware
// ==========================================
app.use(errorMiddleware);

export default app;
