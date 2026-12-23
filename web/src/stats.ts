import { statusKind } from "./format";
import type { Dataset } from "./data";
import type { DriverProfile, Result, SessionData } from "./types";

export interface DriverRace {
  race: SessionData;
  result: Result;
  quali: number | null;
  sprintPoints: number;
  teamId: string;
  team: string;
  color: string;
}

export interface DriverStats {
  driver: DriverProfile;
  teamId: string;
  team: string;
  color: string;
  races: DriverRace[];
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  dnfs: number;
  sprintWins: number;
  avgGrid: number | null;
  avgFinish: number | null;
  bestFinish: number | null;
  championshipPosition: number | null;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

export function seasonYears(dataset: Dataset): number[] {
  const years = dataset.index.seasons?.length ? dataset.index.seasons : [...new Set(dataset.races.map((r) => r.event.year))];
  return [...years].sort((a, b) => a - b);
}

export function latestSeason(dataset: Dataset): number {
  const years = seasonYears(dataset);
  return years[years.length - 1];
}

export function seasonRaces(dataset: Dataset, year: number): SessionData[] {
  return dataset.races.filter((r) => r.event.year === year);
}

export function driverStats(dataset: Dataset, driverId: string, year: number): DriverStats | null {
  const driver = dataset.drivers.get(driverId);
  if (!driver) return null;
  const races: DriverRace[] = [];
  for (const race of seasonRaces(dataset, year)) {
    const result = race.results.find((r) => r.driverId === driverId);
    const entry = race.drivers.find((d) => d.id === driverId);
    if (!result || !entry) continue;
    races.push({
      race,
      result,
      quali: race.qualifying.find((q) => q.driverId === driverId)?.position ?? null,
      sprintPoints: race.sprint?.find((s) => s.driverId === driverId)?.points ?? 0,
      teamId: entry.teamId,
      team: entry.team,
      color: entry.color,
    });
  }
  if (!races.length) return null;
  const latest = races[races.length - 1];
  const standing = dataset.seasons.get(year)?.rounds.at(-1)?.drivers.find((d) => d.driverId === driverId);
  const finished = races.filter((r) => statusKind(r.result.status) === "ok" && r.result.position != null);
  return {
    driver,
    teamId: latest.teamId,
    team: latest.team,
    color: latest.color,
    races,
    points: standing?.points ?? races.reduce((sum, r) => sum + r.result.points + r.sprintPoints, 0),
    wins: races.filter((r) => r.result.position === 1 && statusKind(r.result.status) === "ok").length,
    podiums: races.filter((r) => (r.result.position ?? 99) <= 3 && statusKind(r.result.status) === "ok").length,
    poles: races.filter((r) => r.quali === 1).length,
    dnfs: races.filter((r) => statusKind(r.result.status) !== "ok").length,
    sprintWins: races.filter((r) => r.race.sprint?.find((s) => s.driverId === driverId)?.position === 1).length,
    avgGrid: average(races.filter((r) => r.result.grid).map((r) => r.result.grid!)),
    avgFinish: average(finished.map((r) => r.result.position!)),
    bestFinish: finished.length ? Math.min(...finished.map((r) => r.result.position!)) : null,
    championshipPosition: standing?.position ?? null,
  };
}

export function allDriverStats(dataset: Dataset, year: number): DriverStats[] {
  return [...dataset.drivers.keys()]
    .map((id) => driverStats(dataset, id, year))
    .filter((s): s is DriverStats => s != null)
    .sort((a, b) => b.points - a.points);
}

export function headToHead(a: DriverStats, b: DriverStats, teammatesOnly = false): { quali: [number, number]; race: [number, number] } {
  let qa = 0, qb = 0, ra = 0, rb = 0;
  const bByRace = new Map(b.races.map((r) => [r.race.id, r]));
  for (const ar of a.races) {
    const br = bByRace.get(ar.race.id);
    if (!br || (teammatesOnly && br.teamId !== ar.teamId)) continue;
    if (ar.quali != null && br.quali != null) {
      if (ar.quali < br.quali) qa++;
      else if (br.quali < ar.quali) qb++;
    }
    if (ar.result.position != null && br.result.position != null) {
      if (ar.result.position < br.result.position) ra++;
      else if (br.result.position < ar.result.position) rb++;
    }
  }
  return { quali: [qa, qb], race: [ra, rb] };
}

export function teammates(dataset: Dataset, stats: DriverStats, year: number): string[] {
  const counts = new Map<string, number>();
  for (const r of stats.races) {
    for (const d of r.race.drivers) {
      if (d.teamId === r.teamId && d.id !== stats.driver.id) counts.set(d.id, (counts.get(d.id) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([id]) => dataset.drivers.get(id)?.seasons.includes(year))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

export function raceSummary(race: SessionData) {
  const winner = race.results[0];
  const pole = race.qualifying.find((q) => q.position === 1);
  const fastest = race.results.filter((r) => r.fastestLap != null).sort((a, b) => a.fastestLap! - b.fastestLap!)[0];
  const retirements = race.results.filter((r) => statusKind(r.status) !== "ok").length;
  return { winner, pole, fastest, retirements };
}

export function driverOf(race: SessionData, id: string | undefined) {
  return race.drivers.find((d) => d.id === id);
}

export function age(dob: string | null, on = new Date()): number | null {
  if (!dob) return null;
  const born = new Date(`${dob}T00:00:00`);
  let years = on.getFullYear() - born.getFullYear();
  const month = on.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && on.getDate() < born.getDate())) years--;
  return years;
}

export function fullName(d: { givenName: string; familyName: string }): string {
  return `${d.givenName} ${d.familyName}`;
}
