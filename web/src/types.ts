export interface EventInfo {
  year: number;
  round: number;
  name: string;
  officialName: string;
  location: string;
  country: string;
  date: string;
  format: string;
}

export interface SessionIndexEntry extends EventInfo {
  id: string;
}

export interface SessionIndex {
  default: string | null;
  seasons: number[];
  sessions: SessionIndexEntry[];
}

export interface Driver {
  id: string;
  code: string;
  number: number | null;
  givenName: string;
  familyName: string;
  nationality: string;
  teamId: string;
  team: string;
  color: string;
}

export interface Result {
  driverId: string;
  position: number | null;
  positionText: string;
  grid: number | null;
  points: number;
  laps: number | null;
  status: string;
  raceTime: number | null;
  gap: number | null;
  fastestLap: number | null;
  fastestLapNumber: number | null;
}

export interface Qualifying {
  driverId: string;
  position: number | null;
  q1: number | null;
  q2: number | null;
  q3: number | null;
}

export interface Lap {
  driverId: string;
  lap: number;
  position: number;
  time: number | null;
}

export interface Pit {
  driverId: string;
  stop: number;
  lap: number;
  duration: number | null;
}

export interface SessionData {
  id: string;
  event: EventInfo;
  drivers: Driver[];
  results: Result[];
  qualifying: Qualifying[];
  sprint: SprintResult[];
  laps: Lap[];
  pits: Pit[];
  availability: { sectors: boolean; tyres: boolean; weather: boolean; telemetry: boolean };
}

export interface SprintResult {
  driverId: string;
  position: number | null;
  grid: number | null;
  points: number;
  status: string;
}

export interface DriverProfile {
  id: string;
  code: string;
  number: number | null;
  givenName: string;
  familyName: string;
  nationality: string;
  dateOfBirth: string | null;
  seasons: number[];
  teams: { year: number; teamId: string; team: string; color: string }[];
}

export interface SeasonRound {
  round: number;
  raceId: string;
  drivers: { driverId: string; position: number | null; points: number; wins: number | null }[];
  constructors: { teamId: string; team: string; position: number | null; points: number; wins: number | null; color: string }[];
}

export interface SeasonStandings {
  year: number;
  rounds: SeasonRound[];
}
