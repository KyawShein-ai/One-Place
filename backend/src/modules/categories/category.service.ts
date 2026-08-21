import { AppError } from '../../common/errors/app-error';
import { logger } from '../../config/logger';
import type { CategoryDocument } from './category.model';
import { CategoryRepository } from './category.repository';

interface CreateCategoryInput {
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  sortOrder?: number;
}

export interface CategoryDto {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  isActive: boolean;
  sortOrder: number;
  createdAt?: Date;
  updatedAt?: Date;
}

function mapCategory(category: CategoryDocument): CategoryDto {
  return {
    id: String((category as CategoryDocument & { _id: { toString(): string } })._id),
    name: category.name,
    slug: category.slug,
    description: category.description,
    icon: category.icon,
    isActive: category.isActive,
    sortOrder: category.sortOrder,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

const DEFAULT_CATEGORIES: CreateCategoryInput[] = [
  { name: 'Electronics', slug: 'electronics', icon: '📱', sortOrder: 1 },
  { name: 'Clothing & Fashion', slug: 'clothing-fashion', icon: '👗', sortOrder: 2 },
  { name: 'Home & Garden', slug: 'home-garden', icon: '🏠', sortOrder: 3 },
  { name: 'Sports & Outdoors', slug: 'sports-outdoors', icon: '⚽', sortOrder: 4 },
  { name: 'Vehicles', slug: 'vehicles', icon: '🚗', sortOrder: 5 },
  { name: 'Books & Education', slug: 'books-education', icon: '📚', sortOrder: 6 },
  { name: 'Food & Beverages', slug: 'food-beverages', icon: '🍔', sortOrder: 7 },
  { name: 'Services', slug: 'services', icon: '🔧', sortOrder: 8 },
  { name: 'Health & Beauty', slug: 'health-beauty', icon: '💄', sortOrder: 9 },
  { name: 'Other', slug: 'other', icon: '📦', sortOrder: 10 },
];

export class CategoryService {
  constructor(private readonly categoryRepository: CategoryRepository) {}

  async seedDefaultCategories(): Promise<void> {
    const count = await this.categoryRepository.count();
    if (count > 0) {
      logger.info('Categories already seeded, skipping.', { count });
      return;
    }

    logger.info('Seeding default categories...');
    for (const category of DEFAULT_CATEGORIES) {
      await this.categoryRepository.create(category);
    }
    logger.info('Default categories seeded successfully.', { count: DEFAULT_CATEGORIES.length });
  }

  async listCategories(): Promise<CategoryDto[]> {
    const categories = await this.categoryRepository.findAll();
    return categories.map(mapCategory);
  }

  async getCategoryBySlug(slug: string): Promise<CategoryDto> {
    const category = await this.categoryRepository.findBySlug(slug);
    if (!category) {
      throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
    }
    return mapCategory(category);
  }

  async createCategory(input: CreateCategoryInput): Promise<CategoryDto> {
    const existing = await this.categoryRepository.findBySlug(input.slug);
    if (existing) {
      throw new AppError('A category with this slug already exists.', 409, 'CATEGORY_SLUG_CONFLICT');
    }
    const created = await this.categoryRepository.create(input);
    return mapCategory(created);
  }

  async updateCategory(slug: string, input: Partial<CreateCategoryInput>): Promise<CategoryDto> {
    const category = await this.categoryRepository.updateBySlug(slug, input);
    if (!category) {
      throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
    }
    return mapCategory(category);
  }

  async deleteCategory(slug: string): Promise<void> {
    const category = await this.categoryRepository.findBySlug(slug);
    if (!category) {
      throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
    }
    await this.categoryRepository.deleteBySlug(slug);
  }
}
