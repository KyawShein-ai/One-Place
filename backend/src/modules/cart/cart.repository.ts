import { Types } from 'mongoose';
import { CartModel, type CartDocument } from './cart.model';

export class CartRepository {
  async findByBuyerId(buyerId: string): Promise<CartDocument | null> {
    return CartModel.findOne({ buyerId: new Types.ObjectId(buyerId) }).exec();
  }

  async findOrCreate(buyerId: string): Promise<CartDocument> {
    const existing = await this.findByBuyerId(buyerId);
    if (existing) {
      return existing;
    }

    try {
      return await CartModel.create({
        buyerId: new Types.ObjectId(buyerId),
        items: [],
      });
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code === 11000) {
        const again = await this.findByBuyerId(buyerId);
        if (again) {
          return again;
        }
      }
      throw error;
    }
  }

  async save(cart: CartDocument): Promise<CartDocument> {
    return cart.save();
  }

  async clear(buyerId: string): Promise<void> {
    await CartModel.updateOne(
      { buyerId: new Types.ObjectId(buyerId) },
      { $set: { items: [] } },
    ).exec();
  }
}
