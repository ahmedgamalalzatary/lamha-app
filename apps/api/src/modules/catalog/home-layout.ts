/** A block's place in the admin's home layout (H2): its key ("tiles", "section:3") and its switch. */
export interface LayoutEntry {
  key: string;
  visible: boolean;
  /** H6: the zones it shows in; none or empty: every zone. */
  zoneIds?: number[];
}

/**
 * The home's blocks in the admin's order (H2). `present` is every block that exists now, in the app's first
 * order. Saved blocks keep their place and switch; blocks made since the last save join at the bottom,
 * shown unless they are in `hiddenAtFirst` (H5: blocks the app did not have before); saved blocks that no
 * longer exist (a deleted section or rail) drop out.
 */
export function arrangeHome(saved: LayoutEntry[], present: string[], hiddenAtFirst: ReadonlySet<string> = new Set()): LayoutEntry[] {
  const exists = new Set(present);
  const kept = saved.filter((e) => exists.has(e.key));
  const known = new Set(kept.map((e) => e.key));
  return [...kept, ...present.filter((key) => !known.has(key)).map((key) => ({ key, visible: !hiddenAtFirst.has(key) }))];
}
