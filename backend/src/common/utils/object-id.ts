const HEX_OBJECT_ID = /^[a-fA-F0-9]{24}$/;

export function isHexObjectId(value: unknown): value is string {
  return typeof value === 'string' && HEX_OBJECT_ID.test(value);
}
