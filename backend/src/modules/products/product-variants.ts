import { AppError } from '../../common/errors/app-error';
import {
  buildVariantKey,
  MAX_OPTION_GROUPS,
  normalizeOptionLabel,
  optionGroupsOf,
  parseSelectedOptionsInput,
  snapshotSelectedOptions,
  validateSelectedOptions,
  type ProductOptionGroup,
  type SelectedOption,
} from './product-options';

export const MAX_VARIANTS = 48;
export const VARIANT_QTY_MAX = 9999;

export interface ProductVariant {
  variantKey: string;
  selectedOptions: SelectedOption[];
  quantity: number;
  soldQuantity: number;
  retired: boolean;
}

export interface SellerVariantInput {
  selectedOptions: SelectedOption[];
  quantity: number;
}

function nameKey(value: string): string {
  return normalizeOptionLabel(value).toLocaleLowerCase('en');
}

function selectionKey(selected: SelectedOption[]): string {
  return buildVariantKey(snapshotSelectedOptions(selected));
}

export function variantsOf(product: { variants?: ProductVariant[] | null }): ProductVariant[] {
  return Array.isArray(product.variants) ? product.variants : [];
}

export function generateCombinations(groups: ProductOptionGroup[]): SelectedOption[][] {
  if (!groups.length) return [];
  if (groups.length > MAX_OPTION_GROUPS) {
    throw new AppError(`You can add at most ${MAX_OPTION_GROUPS} option groups.`, 400, 'TOO_MANY_OPTION_GROUPS');
  }

  let combos: SelectedOption[][] = [[]];
  for (const group of groups) {
    const next: SelectedOption[][] = [];
    for (const combo of combos) {
      for (const value of group.values) {
        next.push([...combo, { name: group.name, value }]);
        if (next.length > MAX_VARIANTS) {
          throw new AppError(
            `Too many option combinations. Use at most ${MAX_VARIANTS} variants.`,
            400,
            'TOO_MANY_VARIANTS',
          );
        }
      }
    }
    combos = next;
  }
  return combos.filter((combo) => combo.length > 0);
}

export function parseSellerVariantInputs(input: unknown): SellerVariantInput[] {
  if (input === undefined || input === null) {
    return [];
  }
  if (!Array.isArray(input)) {
    throw new AppError('Variant stock must be an array.', 400, 'INVALID_VARIANTS');
  }
  if (input.length > MAX_VARIANTS) {
    throw new AppError(`You can add at most ${MAX_VARIANTS} variants.`, 400, 'TOO_MANY_VARIANTS');
  }

  return input.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new AppError('Each variant must include selected options and quantity.', 400, 'INVALID_VARIANT');
    }
    const record = raw as { selectedOptions?: unknown; quantity?: unknown };
    const selectedOptions = parseSelectedOptionsInput(record.selectedOptions);
    if (!Number.isInteger(record.quantity) || Number(record.quantity) < 0 || Number(record.quantity) > VARIANT_QTY_MAX) {
      throw new AppError('Variant quantity must be a whole number of at least 0.', 400, 'INVALID_QUANTITY');
    }
    return { selectedOptions, quantity: Number(record.quantity) };
  });
}

export function syncProductVariants(
  groups: ProductOptionGroup[],
  sellerInput: unknown,
  existing: ProductVariant[],
): ProductVariant[] {
  if (groups.length === 0) {
    return existing.map((variant) => ({
      ...variant,
      selectedOptions: snapshotSelectedOptions(variant.selectedOptions ?? []),
      quantity: 0,
      soldQuantity: Math.max(0, Math.trunc(variant.soldQuantity ?? 0)),
      retired: true,
    }));
  }

  const combinations = generateCombinations(groups);
  const existingByKey = new Map(existing.map((variant) => [variant.variantKey, variant]));
  const sellerByKey = new Map<string, SellerVariantInput>();

  for (const raw of parseSellerVariantInputs(sellerInput)) {
    const selected = validateSelectedOptions({ optionGroups: groups }, raw.selectedOptions);
    const key = buildVariantKey(selected);
    if (sellerByKey.has(key)) {
      throw new AppError('Duplicate variant stock row.', 400, 'DUPLICATE_VARIANT');
    }
    sellerByKey.set(key, { selectedOptions: selected, quantity: raw.quantity });
  }

  const next: ProductVariant[] = [];
  const seen = new Set<string>();

  for (const combo of combinations) {
    const selected = snapshotSelectedOptions(combo);
    const key = buildVariantKey(selected);
    if (seen.has(key)) {
      throw new AppError('Duplicate variant combination.', 400, 'DUPLICATE_VARIANT');
    }
    seen.add(key);
    const sellerRow = sellerByKey.get(key);
    if (!sellerRow) {
      throw new AppError(
        `Set remaining stock for ${selected.map((item) => `${item.name}: ${item.value}`).join(' / ')}.`,
        400,
        'VARIANT_REQUIRED',
      );
    }
    sellerByKey.delete(key);
    const previous = existingByKey.get(key);
    next.push({
      variantKey: key,
      selectedOptions: selected,
      quantity: sellerRow.quantity,
      soldQuantity: previous ? Math.max(0, Math.trunc(previous.soldQuantity ?? 0)) : 0,
      retired: false,
    });
  }

  if (sellerByKey.size > 0) {
    throw new AppError('Unknown variant combination.', 400, 'UNKNOWN_VARIANT');
  }

  for (const previous of existing) {
    if (seen.has(previous.variantKey)) continue;
    next.push({
      variantKey: previous.variantKey,
      selectedOptions: snapshotSelectedOptions(previous.selectedOptions ?? []),
      quantity: 0,
      soldQuantity: Math.max(0, Math.trunc(previous.soldQuantity ?? 0)),
      retired: true,
    });
  }

  return next;
}

export function combinationKeys(groups: ProductOptionGroup[]): Set<string> {
  try {
    return new Set(generateCombinations(groups).map((combo) => buildVariantKey(combo)));
  } catch {
    return new Set();
  }
}

export function activeConfiguredVariants(product: {
  optionGroups?: ProductOptionGroup[] | null;
  variants?: ProductVariant[] | null;
}): ProductVariant[] {
  const groups = optionGroupsOf(product);
  if (!groups.length) return [];
  const allowed = combinationKeys(groups);
  return variantsOf(product).filter((variant) => !variant.retired && allowed.has(variant.variantKey));
}

export function hasConfiguredVariants(product: {
  optionGroups?: ProductOptionGroup[] | null;
  variants?: ProductVariant[] | null;
}): boolean {
  return activeConfiguredVariants(product).length > 0;
}

export function findVariant(
  product: { variants?: ProductVariant[] | null },
  variantKey: string,
): ProductVariant | undefined {
  return variantsOf(product).find((variant) => variant.variantKey === variantKey);
}

export function findActiveVariant(
  product: {
    optionGroups?: ProductOptionGroup[] | null;
    variants?: ProductVariant[] | null;
  },
  variantKey: string,
): ProductVariant | undefined {
  return activeConfiguredVariants(product).find((variant) => variant.variantKey === variantKey);
}

export function sumActiveRemaining(variants: ProductVariant[]): number {
  return variants.reduce((sum, variant) => {
    if (variant.retired) return sum;
    return sum + Math.max(0, Math.trunc(variant.quantity ?? 0));
  }, 0);
}

export function sumVariantSold(variants: ProductVariant[]): number {
  return variants.reduce((sum, variant) => sum + Math.max(0, Math.trunc(variant.soldQuantity ?? 0)), 0);
}

export function remainingVariantQuantity(
  product: {
    optionGroups?: ProductOptionGroup[] | null;
    variants?: ProductVariant[] | null;
  },
  variantKey: string,
): number {
  const variant = findActiveVariant(product, variantKey);
  if (!variant) return 0;
  return Math.max(0, Math.trunc(variant.quantity ?? 0));
}

export function usesVariantInventory(product: { optionGroups?: ProductOptionGroup[] | null }): boolean {
  return optionGroupsOf(product).length > 0;
}

export function mapVariant(variant: ProductVariant): ProductVariant {
  return {
    variantKey: variant.variantKey,
    selectedOptions: snapshotSelectedOptions(variant.selectedOptions ?? []),
    quantity: Math.max(0, Math.trunc(variant.quantity ?? 0)),
    soldQuantity: Math.max(0, Math.trunc(variant.soldQuantity ?? 0)),
    retired: Boolean(variant.retired),
  };
}

export { nameKey, selectionKey };
