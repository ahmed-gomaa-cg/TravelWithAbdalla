export function wouldCreateNavigationCycle(rows: readonly { id: string; parent_id: string | null }[], idToUpdate: string | null, parentId: string | null) {
  if (!idToUpdate || !parentId) return false;
  if (idToUpdate === parentId) return true;
  const parents = new Map(rows.map((row) => [row.id, row.parent_id]));
  let current: string | null = parentId;
  const seen = new Set<string>();
  while (current) { if (current === idToUpdate) return true; if (seen.has(current)) return true; seen.add(current); current = parents.get(current) ?? null; }
  return false;
}
