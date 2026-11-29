// Правило то же, что в API (routes/businesses.ts).
export function isBusinessSlug(slug: string): boolean {
  return /^[a-z0-9-]{1,64}$/.test(slug);
}
