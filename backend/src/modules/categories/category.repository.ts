import { CategoryModel, type CategoryDocument } from './category.model';

interface CreateCategoryInput {
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  sortOrder?: number;
}

export class CategoryRepository {
  async findAll(): Promise<CategoryDocument[]> {
    return CategoryModel.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean().exec() as unknown as CategoryDocument[];
  }

  async findBySlug(slug: string): Promise<CategoryDocument | null> {
    return (await CategoryModel.findOne({ slug: slug.toLowerCase() }).lean().exec()) as unknown as CategoryDocument | null;
  }

  async create(input: CreateCategoryInput): Promise<CategoryDocument> {
    return CategoryModel.create(input);
  }

  async count(): Promise<number> {
    return CategoryModel.countDocuments().exec();
  }

  async updateBySlug(slug: string, update: Partial<CreateCategoryInput>): Promise<CategoryDocument | null> {
    return (await CategoryModel.findOneAndUpdate(
      { slug: slug.toLowerCase() },
      { $set: update },
      { returnDocument: 'after', runValidators: true },
    ).lean().exec()) as unknown as CategoryDocument | null;
  }

  async deleteBySlug(slug: string): Promise<void> {
    await CategoryModel.findOneAndUpdate(
      { slug: slug.toLowerCase() },
      { $set: { isActive: false } },
    ).exec();
  }
}
