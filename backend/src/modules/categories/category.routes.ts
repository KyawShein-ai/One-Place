import { Router } from 'express';
import { authenticate, authorize, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { CategoryController } from './category.controller';
import { CategoryRepository } from './category.repository';
import { categorySlugParamSchema, createCategorySchema, updateCategorySchema } from './category.schemas';
import { CategoryService } from './category.service';

const categoryRepository = new CategoryRepository();
export const categoryService = new CategoryService(categoryRepository);
const categoryController = new CategoryController(categoryService);

export const categoryRouter = Router();

// Public routes
categoryRouter.get('/', categoryController.listCategories);
categoryRouter.get('/:slug', validate(categorySlugParamSchema), categoryController.getCategoryBySlug);

// Admin-only routes
categoryRouter.post(
  '/',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authorize(['admin']),
  validate(createCategorySchema),
  categoryController.createCategory,
);

categoryRouter.patch(
  '/:slug',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authorize(['admin']),
  validate(updateCategorySchema),
  categoryController.updateCategory,
);

categoryRouter.delete(
  '/:slug',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authorize(['admin']),
  validate(categorySlugParamSchema),
  categoryController.deleteCategory,
);
