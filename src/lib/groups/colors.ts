/**
 * A stable colour per group (9B clean layouts): the dot next to a group's name on the
 * "What's due" agenda and its filter chip. Picked from the id, so it never changes and
 * needs no database column.
 */
export const GROUP_COLORS = [
  "#c6ff3d",
  "#7ad3ff",
  "#ff8cc4",
  "#f9c74f",
  "#b8a6ff",
  "#7ef0c4",
  "#ff9f6b",
] as const;

export function groupColor(groupId: string): string {
  let hash = 0;
  for (const ch of groupId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return GROUP_COLORS[hash % GROUP_COLORS.length] ?? GROUP_COLORS[0];
}
