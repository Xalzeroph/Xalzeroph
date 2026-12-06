/** Decimal quantization used by serialized coordinates and phases. */
export const roundDecimal = (value: number, digits: number): number =>
  Number(value.toFixed(digits));
