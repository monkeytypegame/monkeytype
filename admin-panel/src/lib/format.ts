import { format, formatDistanceToNowStrict } from "date-fns";

export function formatTime(timestamp: number): string {
  return format(timestamp, "dd MMM yyyy HH:mm:ss");
}

export function formatAge(timestamp: number): string {
  return formatDistanceToNowStrict(timestamp, { addSuffix: true });
}

export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours}h ${minutes}m ${total % 60}s`;
}

export function formatValue(value: unknown): string {
  if (value === undefined) return "nothing";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** The name of an endpoint as words: setNote is "set note" */
export const describeAction = (action: string): string =>
  action.replace(/[A-Z]/g, (it) => ` ${it.toLowerCase()}`);
