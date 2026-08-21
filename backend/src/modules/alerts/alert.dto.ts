export type AlertDto = {
  id: string;
  name: string;
  query: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  location?: { longitude: number; latitude: number };
  maxDistanceMeters?: number;
  isActive: boolean;
  notifyEnabled: boolean;
  matchCount: number;
  lastMatchedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export function mapAlert(doc: {
  _id: { toString(): string };
  name: string;
  query: string;
  category?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  location?: { coordinates?: number[] } | null;
  maxDistanceMeters?: number | null;
  isActive?: boolean | null;
  notifyEnabled?: boolean | null;
  matchCount?: number | null;
  lastMatchedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}): AlertDto {
  const coords = doc.location?.coordinates;
  return {
    id: doc._id.toString(),
    name: doc.name,
    query: doc.query,
    category: doc.category || undefined,
    minPrice: doc.minPrice ?? undefined,
    maxPrice: doc.maxPrice ?? undefined,
    location:
      coords && coords.length >= 2
        ? { longitude: coords[0], latitude: coords[1] }
        : undefined,
    maxDistanceMeters: doc.maxDistanceMeters ?? undefined,
    isActive: doc.isActive !== false,
    notifyEnabled: doc.notifyEnabled !== false,
    matchCount: doc.matchCount ?? 0,
    lastMatchedAt: doc.lastMatchedAt?.toISOString(),
    createdAt: doc.createdAt?.toISOString() ?? new Date().toISOString(),
    updatedAt: doc.updatedAt?.toISOString() ?? new Date().toISOString(),
  };
}
