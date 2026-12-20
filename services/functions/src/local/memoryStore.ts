/**
 * LOCAL MODE storage: an in-memory copy of the single-table design (same PK/SK items),
 * used when no DynamoDB endpoint is configured. Values are deep-copied on every read and write,
 * like a real database round-trip.
 */
type Item = Record<string, unknown> & { PK: string; SK: string };

const items = new Map<string, Item>();
const key = (pk: string, sk: string) => `${pk}\u0000${sk}`;

export class ConditionalCheckFailed extends Error {
  override name = 'ConditionalCheckFailedException';
}

export const mem = {
  get(pk: string, sk: string): Item | undefined {
    const it = items.get(key(pk, sk));
    return it ? structuredClone(it) : undefined;
  },
  put(item: Item, opts: { ifNotExists?: boolean } = {}): void {
    if (opts.ifNotExists && items.has(key(item.PK, item.SK))) throw new ConditionalCheckFailed();
    items.set(key(item.PK, item.SK), structuredClone(item));
  },
  update(pk: string, sk: string, change: (it: Item) => void, guard?: (it: Item) => boolean) {
    const current = items.get(key(pk, sk));
    if (!current || (guard && !guard(current))) throw new ConditionalCheckFailed();
    const next = structuredClone(current);
    change(next);
    items.set(key(pk, sk), next);
  },
  delete(pk: string, sk: string, guard?: (it: Item) => boolean): void {
    const current = items.get(key(pk, sk));
    if (!current || (guard && !guard(current))) throw new ConditionalCheckFailed();
    items.delete(key(pk, sk));
  },
  all(): Item[] {
    return [...items.values()].map((i) => structuredClone(i));
  },
  query(pk: string): Item[] {
    return [...items.values()].filter((i) => i.PK === pk).map((i) => structuredClone(i));
  },
};
