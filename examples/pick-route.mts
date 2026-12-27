// The desk is at 0. Aisle entrances are equally spaced at A = 1, B = 2, ...
export function pickRoute(skus: readonly string[]) {
  let aisle = 0;
  let gaps = 0;
  let farthest = 0;
  for (const sku of skus) {
    if (typeof sku !== "string" || !/^[A-Z]\d{2}$/.test(sku)) throw new Error("Expected a SKU like C05");
    const next = sku.charCodeAt(0) - 64;
    gaps += Math.abs(next - aisle);
    farthest = Math.max(farthest, next);
    aisle = next;
  }
  // In aisle order, we walk out to the farthest stop and back.
  return { lines: skus.length, asListed: gaps + aisle, byAisle: 2 * farthest };
}
