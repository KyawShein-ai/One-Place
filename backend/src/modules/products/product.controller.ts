import type { Request, Response } from 'express';
import { ProductService, type CreateProductInput, type UpdateProductInput } from './product.service';
import type { ProductCondition, ProductStatus } from './product.model';
import type { FindManyFilter } from './product.repository';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class ProductController {
  constructor(private readonly productService: ProductService) {}

  listProducts = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as Record<string, string | undefined>;
    const filter: FindManyFilter = {
      page: q.page ? Number(q.page) : 1,
      limit: q.limit ? Number(q.limit) : 20,
      search: q.search ?? undefined,
      category: q.category ?? undefined,
      condition: q.condition ?? undefined,
      minPrice: q.minPrice ? Number(q.minPrice) : undefined,
      maxPrice: q.maxPrice ? Number(q.maxPrice) : undefined,
      city: q.city ?? undefined,
      status: q.status ?? undefined,
      sellerId: q.sellerId ?? undefined,
      sortBy: q.sortBy ?? undefined,
      sortOrder: q.sortOrder ?? undefined,
    };

    const userId = req.user?.sub;
    const data = await this.productService.listProducts(filter, userId);
    res.status(200).json({ success: true, data });
  };

  getProduct = async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params.id);
    const userId = req.user?.sub;
    const data = await this.productService.getProductDetail(id, userId);
    res.status(200).json({ success: true, data });
  };

  getAlternatives = async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params.id);
    const data = await this.productService.getProductAlternatives(id, req.user?.sub);
    res.status(200).json({ success: true, data });
  };

  createProduct = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const body = req.body as Record<string, unknown>;
    const locationBody = body.location as { longitude?: unknown; latitude?: unknown } | undefined;
    const input: CreateProductInput = {
      title: String(body.title),
      description: String(body.description),
      price: Number(body.price),
      quantity: body.quantity !== undefined ? Number(body.quantity) : undefined,
      category: String(body.category),
      condition: (body.condition as ProductCondition) ?? 'used',
      images: Array.isArray(body.images) ? (body.images as string[]) : [],
      location: locationBody
        ? { longitude: Number(locationBody.longitude), latitude: Number(locationBody.latitude) }
        : undefined,
      address: body.address ? String(body.address) : undefined,
      city: body.city ? String(body.city) : undefined,
      tags: Array.isArray(body.tags) ? (body.tags as string[]) : [],
      optionGroups: body.optionGroups,
      variants: body.variants,
    };

    const created = await this.productService.createProduct(userId, input);
    res.status(201).json({ success: true, data: created });
  };

  updateProduct = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const id = String(req.params.id);
    const body = req.body as Record<string, unknown>;
    const input: UpdateProductInput = {};

    if (body.title !== undefined) input.title = String(body.title);
    if (body.description !== undefined) input.description = String(body.description);
    if (body.price !== undefined) input.price = Number(body.price);
    if (body.quantity !== undefined) input.quantity = Number(body.quantity);
    if (body.category !== undefined) input.category = String(body.category);
    if (body.condition !== undefined) input.condition = body.condition as ProductCondition;
    if (body.images !== undefined) input.images = Array.isArray(body.images) ? (body.images as string[]) : undefined;
    if (body.location === null) {
      input.location = null;
    } else if (body.location !== undefined) {
      const locationBody = body.location as { longitude?: unknown; latitude?: unknown };
      input.location = { longitude: Number(locationBody.longitude), latitude: Number(locationBody.latitude) };
    }
    if (body.address !== undefined) input.address = String(body.address);
    if (body.city !== undefined) input.city = String(body.city);
    if (body.status !== undefined) input.status = String(body.status) as ProductStatus;
    if (body.tags !== undefined) input.tags = Array.isArray(body.tags) ? (body.tags as string[]) : undefined;
    if (body.optionGroups !== undefined) input.optionGroups = body.optionGroups;
    if (body.variants !== undefined) input.variants = body.variants;

    const updated = await this.productService.updateProduct(id, userId, input);
    res.status(200).json({ success: true, data: updated });
  };

  deleteProduct = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const id = String(req.params.id);
    const role = req.currentUserDoc?.role ?? req.user?.role ?? 'buyer';
    await this.productService.deleteProduct(id, userId, role);
    res.status(200).json({ success: true, message: 'Product deleted.' });
  };

  nearbyProducts = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as Record<string, unknown>;
    const longitude = Number(q.longitude);
    const latitude = Number(q.latitude);
    const maxDistance = q.maxDistance !== undefined ? Number(q.maxDistance) : undefined;
    const limit = q.limit !== undefined ? Number(q.limit) : undefined;

    const items = await this.productService.getNearbyProducts(
      {
        longitude,
        latitude,
        maxDistance,
        limit,
      },
      req.user?.sub,
    );
    res.status(200).json({ success: true, data: items });
  };

  nearbySellers = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as Record<string, unknown>;
    const longitude = Number(q.longitude);
    const latitude = Number(q.latitude);
    const maxDistance = q.maxDistance !== undefined ? Number(q.maxDistance) : undefined;
    const limit = q.limit !== undefined ? Number(q.limit) : undefined;

    const items = await this.productService.getNearbySellers(
      {
        longitude,
        latitude,
        maxDistance,
        limit,
      },
      req.user?.sub,
    );
    res.status(200).json({ success: true, data: items });
  };

  myProducts = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const q = req.query as Record<string, string | undefined>;
    const page = q.page ? Number(q.page) : 1;
    const limit = q.limit ? Number(q.limit) : 20;
    const status = q.status ?? undefined;

    const result = await this.productService.getMyProducts(userId, page, limit, status);
    res.status(200).json({ success: true, data: result });
  };
}
