/**
 * Normalizes text for accent-insensitive, case-insensitive search.
 * Example: "Nutrição Clínica" -> "nutricao clinica"
 */
export function normalizeSearchText(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Returns true if every whitespace-separated token in `query` appears in at least
 * one of the provided `fields`, ignoring accents and casing.
 */
export function matchesSearch(query: string, ...fields: (string | undefined | null)[]): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;

  const combined = normalizeSearchText(fields.filter(Boolean).join(' '));
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  return tokens.every((token) => combined.includes(token));
}
