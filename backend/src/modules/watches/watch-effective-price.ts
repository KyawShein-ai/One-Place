import { findActiveFlashDropMap } from '../flash-drops/flash-drop-pricing';

/** Same effective-price source as cart: active flashPrice overlay, else product.price. */
export async function getWatchEffectivePrice(product: {
  _id: unknown;
  price: number;
}): Promise<number> {
  const id = String(product._id);
  const overlay = await findActiveFlashDropMap([id]);
  const flashPrice = overlay.get(id)?.flashPrice;
  if (typeof flashPrice === 'number' && Number.isFinite(flashPrice)) {
    return flashPrice;
  }
  return Number(product.price);
}
