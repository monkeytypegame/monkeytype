const HOUR = 60 * 60 * 1000;

type Point = { x: number; y: number };

/**
 * Minutes typed in every hour, hours without typing included.
 * @param from leaves out everything before it
 */
export function getMinutesPerHour(
  results: { timestamp: number; testDuration: number }[],
  from = 0,
): Point[] {
  const minutes = new Map<number, number>();
  for (const { timestamp, testDuration } of results) {
    if (timestamp < from) continue;
    const hour = Math.floor(timestamp / HOUR) * HOUR;
    minutes.set(hour, (minutes.get(hour) ?? 0) + testDuration / 60);
  }
  if (minutes.size === 0) return [];

  const hours = [...minutes.keys()].sort((a, b) => a - b);
  const first = hours[0] as number;
  const last = hours[hours.length - 1] as number;
  return Array.from({ length: (last - first) / HOUR + 1 }, (_, index) => {
    const x = first + index * HOUR;
    return { x, y: Math.round((minutes.get(x) ?? 0) * 10) / 10 };
  });
}
