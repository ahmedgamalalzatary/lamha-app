import { useEffect, useState } from 'react';

/** Re-renders every 15 s, so the live map's "آخر تحديث من … دقيقة" and arrival times stay true with no new spot (§8.8). */
export function useTick(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}
