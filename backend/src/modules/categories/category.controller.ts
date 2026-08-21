import type { Request, Response } from 'express';
import { CategoryService } from './category.service';

export class CategoryController {
  constructor(private readonly categoryService: CategoryService) {}

  listCategories = async (_req: Request, res: Response): Promise<void> => {
    const categories = await this.categoryService.listCategories();
    res.status(200).json({ success: true, data: categories });
  };

  getCategoryBySlug = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoryService.getCategoryBySlug(String(req.params.slug));
    res.status(200).json({ success: true, data: category });
  };

  createCategory = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoryService.createCategory(req.body as {
      name: string;
      slug: string;
      description?: string;
      icon?: string;
      sortOrder?: number;
    });
    res.status(201).json({ success: true, data: category });
  };

  updateCategory = async (req: Request, res: Response): Promise<void> => {
    const category = await this.categoryService.updateCategory(String(req.params.slug), req.body as {
      name?: string;
      slug?: string;
      description?: string;
      icon?: string;
      sortOrder?: number;
    });
    res.status(200).json({ success: true, data: category });
  };

  deleteCategory = async (req: Request, res: Response): Promise<void> => {
    await this.categoryService.deleteCategory(String(req.params.slug));
    res.status(200).json({ success: true, message: 'Category deleted successfully.' });
  };
}
