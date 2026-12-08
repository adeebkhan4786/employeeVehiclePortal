import { NextFunction, Request, Response, Router } from 'express';
import multer from 'multer';
import { BadRequestError } from '../../errors/appError';
import { jwtGuard, roleNameGuard } from '../../middlewares/auth.middleware';
import { AdminController } from './admin.controller';

const router = Router();
const controller = new AdminController();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const lowerName = (file.originalname || '').toLowerCase();
    const allowedMimeTypes = new Set([
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'application/csv',
    ]);

    if (lowerName.endsWith('.xls')) {
      return cb(
        new BadRequestError('Legacy .xls format is not supported. Please upload a .xlsx or .csv file.')
      );
    }

    if (
      lowerName.endsWith('.xlsx') ||
      lowerName.endsWith('.csv') ||
      allowedMimeTypes.has(file.mimetype)
    ) {
      return cb(null, true);
    }

    return cb(new BadRequestError('Invalid file type. Only .xlsx and .csv files are allowed.'));
  },
});

const handleEmployeeUpload = (req: Request, res: Response, next: NextFunction): void => {
  upload.any()(req, res, (err: any) => {
    if (err instanceof multer.MulterError) {
      return next(new BadRequestError(err.message));
    }
    if (err) {
      return next(err);
    }
    next();
  });
};

/**
 * Adds employees either via bulk Excel upload (multipart/form-data) or manual JSON (application/json).
 * POST /api/v1/admin/addEmployees
 */
router.post(
  '/addEmployees',
  jwtGuard,
  roleNameGuard(['SUPER_ADMIN']),
  handleEmployeeUpload,
  controller.addEmployees
);

export default router;
