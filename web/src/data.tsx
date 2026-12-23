import { useEffect, useState, type ReactNode } from "react";
import { DataContext } from "./dataContext";
import type { DriverProfile, SeasonStandings, SessionData, SessionIndex } from "./types";

const BASE = import.meta.env.BASE_URL;

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE}data/${path}`);
  if (!response.ok) throw new Error(`Could not load ${path}`);
  return response.json();
}

export interface Dataset {
  index: SessionIndex;
  races: SessionData[];
  racesById: Map<string, SessionData>;
  drivers: Map<string, DriverProfile>;
  seasons: Map<number, SeasonStandings>;
}

let datasetPromise: Promise<Dataset> | null = null;

function loadDataset(): Promise<Dataset> {
  datasetPromise ??= (async () => {
    const index = await getJson<SessionIndex>("index.json");
    const [races, drivers, seasons] = await Promise.all([
      Promise.all(index.sessions.map((s) => getJson<SessionData>(`${s.id}.json`))),
      getJson<{ drivers: DriverProfile[] }>("drivers.json"),
      Promise.all((index.seasons ?? []).map((year) => getJson<SeasonStandings>(`seasons/${year}.json`))),
    ]);
    races.sort((a, b) => a.event.year - b.event.year || a.event.round - b.event.round);
    return {
      index,
      races,
      racesById: new Map(races.map((r) => [r.id, r])),
      drivers: new Map(drivers.drivers.map((d) => [d.id, d])),
      seasons: new Map(seasons.map((s) => [s.year, s])),
    };
  })();
  return datasetPromise;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadDataset().then(setDataset).catch((err: Error) => setError(err.message));
  }, []);

  if (error)
    return (
      <div className="state">
        Could not load data. {error}. Run <code>python export_session.py</code> first.
      </div>
    );
  if (!dataset) return <div className="state">Loading…</div>;
  return <DataContext.Provider value={dataset}>{children}</DataContext.Provider>;
}
