import type { Result, SessionData } from "./types";

export function lapTime(seconds: number | null | undefined): string {
  if (seconds == null) return "—";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(3).padStart(6, "0")}`;
}

export function raceTime(seconds: number | null | undefined): string {
  if (seconds == null) return "—";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds - hours * 3600 - minutes * 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${rest.toFixed(3).padStart(6, "0")}`;
}

export function gapLabel(result: Result, leaderLaps: number | null): string {
  if (result.position === 1) return raceTime(result.raceTime);
  if (result.gap != null && result.laps === leaderLaps) return `+${result.gap.toFixed(3)}s`;
  if (result.laps != null && leaderLaps != null && result.laps < leaderLaps && result.status === "Lapped") {
    const down = leaderLaps - result.laps;
    return `+${down} lap${down === 1 ? "" : "s"}`;
  }
  return result.status;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function statusKind(status: string): "ok" | "warn" | "bad" {
  if (status === "Finished" || status === "Lapped" || status.startsWith("+")) return "ok";
  if (status === "Disqualified") return "bad";
  return "warn";
}

/** Cumulative gap to the leader at the end of each lap, in seconds. */
export function cumulativeGaps(data: SessionData): Map<string, [number, number][]> {
  const leaderByLap = new Map<number, number>();
  const elapsed = new Map<string, number>();
  const gaps = new Map<string, [number, number][]>();
  const laps = [...data.laps].sort((a, b) => a.lap - b.lap);
  for (const lap of laps) {
    if (lap.time == null) continue;
    const total = (elapsed.get(lap.driverId) ?? 0) + lap.time;
    elapsed.set(lap.driverId, total);
    if (lap.position === 1) leaderByLap.set(lap.lap, total);
    const leader = leaderByLap.get(lap.lap);
    if (leader == null) continue;
    const series = gaps.get(lap.driverId) ?? [];
    series.push([lap.lap, Math.max(0, total - leader)]);
    gaps.set(lap.driverId, series);
  }
  return gaps;
}
