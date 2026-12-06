import { groupColor } from "@/lib/groups/colors";

/** "Hack Club Delhi" -> "HC", "Family" -> "FA". */
export function groupInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length >= 2
      ? `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`
      : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/**
 * The rounded square with a group's initials in its own colour (glass dock, owner pick D).
 * Decorative: the group's name is always written next to it.
 */
export function GroupBadge({ id, name, size = 44 }: { id: string; name: string; size?: number }) {
  const color = groupColor(id);
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center font-bold"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.31),
        background: `${color}29`,
        color,
        fontSize: Math.max(12, Math.round(size * 0.3)),
      }}
    >
      {groupInitials(name)}
    </span>
  );
}
