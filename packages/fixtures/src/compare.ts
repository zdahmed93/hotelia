/**
 * Compares strings by UTF-16 code units, like `<`: never `localeCompare`, whose order depends on
 * the locale of the machine (« Öberg » sorts after « Zola » in Swedish only) and would change
 * the ids that sorts assign.
 */
export const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
