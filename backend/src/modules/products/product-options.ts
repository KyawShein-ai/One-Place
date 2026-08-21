import { AppError } from '../../common/errors/app-error';

export const OPTION_NAME_MAX = 40;
export const OPTION_VALUE_MAX = 80;
export const MAX_OPTION_GROUPS = 8;
export const MAX_VALUES_PER_GROUP = 30;

export interface ProductOptionGroup {
  name: string;
  values: string[];
}

export interface SelectedOption {
  name: string;
  value: string;
}

export function normalizeOptionLabel(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/g, ' ').trim();
}

function nameKey(value: string): string {
  return normalizeOptionLabel(value).toLocaleLowerCase('en');
}

export function optionGroupsOf(product: { optionGroups?: ProductOptionGroup[] | null }): ProductOptionGroup[] {
  return Array.isArray(product.optionGroups) ? product.optionGroups : [];
}

export function normalizeOptionGroups(input: unknown): ProductOptionGroup[] {
  if (input === undefined || input === null) {
    return [];
  }
  if (!Array.isArray(input)) {
    throw new AppError('Product options must be an array.', 400, 'INVALID_OPTION_GROUPS');
  }
  if (input.length > MAX_OPTION_GROUPS) {
    throw new AppError(`You can add at most ${MAX_OPTION_GROUPS} option groups.`, 400, 'TOO_MANY_OPTION_GROUPS');
  }

  const groups: ProductOptionGroup[] = [];
  const seenNames = new Set<string>();

  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new AppError('Each option group must have a name and values.', 400, 'INVALID_OPTION_GROUP');
    }
    const record = raw as { name?: unknown; values?: unknown };
    const name = typeof record.name === 'string' ? normalizeOptionLabel(record.name) : '';
    const rawValues = Array.isArray(record.values) ? record.values : [];
    if (rawValues.length > MAX_VALUES_PER_GROUP) {
      throw new AppError(
        `An option can have at most ${MAX_VALUES_PER_GROUP} values.`,
        400,
        'TOO_MANY_OPTION_VALUES',
      );
    }

    const values: string[] = [];
    const seenValues = new Set<string>();
    for (const rawValue of rawValues) {
      const value = typeof rawValue === 'string' ? normalizeOptionLabel(rawValue) : '';
      if (!value) {
        continue;
      }
      if (value.length > OPTION_VALUE_MAX) {
        throw new AppError(`Option values must be at most ${OPTION_VALUE_MAX} characters.`, 400, 'OPTION_VALUE_TOO_LONG');
      }
      const valueKey = nameKey(value);
      if (seenValues.has(valueKey)) {
        continue;
      }
      seenValues.add(valueKey);
      values.push(value);
    }

    if (!name && values.length === 0) {
      continue;
    }
    if (!name) {
      throw new AppError('Option name cannot be empty.', 400, 'EMPTY_OPTION_NAME');
    }
    if (name.length > OPTION_NAME_MAX) {
      throw new AppError(`Option name must be at most ${OPTION_NAME_MAX} characters.`, 400, 'OPTION_NAME_TOO_LONG');
    }
    if (values.length === 0) {
      continue;
    }
    const key = nameKey(name);
    if (seenNames.has(key)) {
      throw new AppError('Option names must be unique.', 400, 'DUPLICATE_OPTION_NAME');
    }
    seenNames.add(key);
    groups.push({ name, values });
  }

  return groups;
}

export function parseSelectedOptionsInput(input: unknown): SelectedOption[] {
  if (input === undefined || input === null) {
    return [];
  }
  if (!Array.isArray(input)) {
    throw new AppError('Selected options must be an array.', 400, 'INVALID_SELECTED_OPTIONS');
  }
  return input.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new AppError('Each selected option must have a name and value.', 400, 'INVALID_SELECTED_OPTION');
    }
    const record = raw as { name?: unknown; value?: unknown };
    const name = typeof record.name === 'string' ? normalizeOptionLabel(record.name) : '';
    const value = typeof record.value === 'string' ? normalizeOptionLabel(record.value) : '';
    if (!name || !value) {
      throw new AppError('Selected option name and value are required.', 400, 'EMPTY_SELECTED_OPTION');
    }
    return { name, value };
  });
}

export function buildVariantKey(selected: SelectedOption[]): string {
  if (!selected.length) {
    return '';
  }
  return [...selected]
    .sort((left, right) => left.name.localeCompare(right.name, 'en'))
    .map((item) => `${encodeURIComponent(item.name)}=${encodeURIComponent(item.value)}`)
    .join('|');
}

export function validateSelectedOptions(
  product: { optionGroups?: ProductOptionGroup[] | null },
  selectedInput: unknown,
): SelectedOption[] {
  const groups = optionGroupsOf(product);
  const selected = parseSelectedOptionsInput(selectedInput);

  if (groups.length === 0) {
    if (selected.length > 0) {
      throw new AppError('This product does not have options.', 400, 'UNEXPECTED_OPTIONS');
    }
    return [];
  }

  if (selected.length === 0) {
    throw new AppError('Select a value for every product option.', 400, 'OPTIONS_REQUIRED');
  }

  const byName = new Map<string, string>();
  for (const item of selected) {
    const key = nameKey(item.name);
    if (byName.has(key)) {
      throw new AppError('Duplicate selected option.', 400, 'DUPLICATE_SELECTED_OPTION');
    }
    byName.set(key, item.value);
  }

  const snapshot: SelectedOption[] = [];
  for (const group of groups) {
    const value = byName.get(nameKey(group.name));
    if (!value) {
      throw new AppError(`Select a value for ${group.name}.`, 400, 'OPTION_VALUE_REQUIRED');
    }
    const canonicalValue = group.values.find((candidate) => nameKey(candidate) === nameKey(value));
    if (!canonicalValue) {
      throw new AppError(`Invalid value for ${group.name}.`, 400, 'INVALID_OPTION_VALUE');
    }
    snapshot.push({ name: group.name, value: canonicalValue });
    byName.delete(nameKey(group.name));
  }

  if (byName.size > 0) {
    throw new AppError('Unknown product option.', 400, 'UNKNOWN_OPTION');
  }

  return snapshot;
}

export function snapshotSelectedOptions(selected: SelectedOption[]): SelectedOption[] {
  return selected.map((item) => ({ name: item.name, value: item.value }));
}
