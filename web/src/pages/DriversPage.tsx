import { useEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDataset } from "../dataContext";
import { allDriverStats, fullName, headToHead, latestSeason, seasonYears, type DriverStats } from "../stats";
import { CardHead } from "./RacesPage";

type Sort = "points" | "wins" | "name";

function fixed(value: number | null, digits = 1): string {
  return value == null ? "—" : value.toFixed(digits);
}

export default function DriversPage() {
  const dataset = useDataset();
  const [params, setParams] = useSearchParams();
  const seasons = seasonYears(dataset);
  const requested = Number(params.get("season"));
  const year = seasons.includes(requested) ? requested : latestSeason(dataset);
  const [sort, setSort] = useState<Sort>("points");
  const [team, setTeam] = useState("all");

  const stats = useMemo(() => allDriverStats(dataset, year), [dataset, year]);
  const teams = useMemo(() => {
    const map = new Map<string, { team: string; color: string }>();
    for (const s of stats) for (const r of s.races) map.set(r.teamId, { team: r.team, color: r.color });
    return [...map.entries()].sort((a, b) => a[1].team.localeCompare(b[1].team));
  }, [stats]);

  const visible = useMemo(() => {
    const filtered = stats.filter((s) => team === "all" || s.races.some((r) => r.teamId === team));
    return [...filtered].sort((a, b) => {
      if (sort === "name") return a.driver.familyName.localeCompare(b.driver.familyName);
      if (sort === "wins") return b.wins - a.wins || b.points - a.points;
      return b.points - a.points;
    });
  }, [stats, sort, team]);

  const compareA = params.get("a") || stats[0]?.driver.id;
  const compareB = params.get("b") || stats.find((s) => s.driver.id !== compareA)?.driver.id;
  const compareRef = useRef<HTMLElement>(null);
  const showCompare = params.get("compare") === "1";
  useEffect(() => {
    if (showCompare) compareRef.current?.scrollIntoView({ block: "start" });
  }, [showCompare]);
  const setCompare = (key: "a" | "b", value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };

  return (
    <main>
      <section className="page-head">
        <div>
          <div className="eyebrow">Drivers · {year}</div>
          <h1>Drivers</h1>
          <p className="hero-sub">{stats.length} drivers across {teams.length} teams. Open a driver for their season breakdown.</p>
        </div>
        {seasons.length > 1 && (
          <label className="picker">
            <span className="sr-only">Season</span>
            <select
              value={year}
              onChange={(e) => {
                const next = new URLSearchParams(params);
                next.set("season", e.target.value);
                next.delete("a");
                next.delete("b");
                setParams(next);
                setTeam("all");
              }}
            >
              {seasons.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
      </section>

      <div className="toolbar">
        <div className="chips" role="group" aria-label="Sort drivers">
          <span className="chips-label">Sort</span>
          {(
            [
              ["points", "Points"],
              ["wins", "Wins"],
              ["name", "Name"],
            ] as [Sort, string][]
          ).map(([key, label]) => (
            <button key={key} className={sort === key ? "tab active" : "tab"} onClick={() => setSort(key)}>
              {label}
            </button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Filter by team">
          <span className="chips-label">Team</span>
          <button className={team === "all" ? "chip active" : "chip"} onClick={() => setTeam("all")}>All teams</button>
          {teams.map(([id, t]) => (
            <button
              key={id}
              className={team === id ? "chip active" : "chip"}
              style={{ "--team": t.color } as CSSProperties}
              onClick={() => setTeam(id)}
            >
              <span className="dot" />
              {t.team}
            </button>
          ))}
        </div>
      </div>

      <div className="driver-grid">
        {visible.map((s) => (
          <Link key={s.driver.id} className="driver-card" to={`/drivers/${s.driver.id}?season=${year}`} style={{ "--team": s.color } as CSSProperties}>
            <div className="driver-card-top">
              <span className="driver-number">{s.driver.number ?? "—"}</span>
              <span className="driver-code">{s.driver.code}</span>
            </div>
            <div className="driver-name">{fullName(s.driver)}</div>
            <div className="muted driver-team">{s.team}</div>
            <dl className="driver-stats">
              <div><dt>Pts</dt><dd>{s.points}</dd></div>
              <div><dt>Wins</dt><dd>{s.wins}</dd></div>
              <div><dt>Podiums</dt><dd>{s.podiums}</dd></div>
              <div><dt>Avg finish</dt><dd>{fixed(s.avgFinish)}</dd></div>
            </dl>
          </Link>
        ))}
      </div>

      <Compare ref={compareRef} stats={stats} a={compareA} b={compareB} onChange={setCompare} year={year} />
    </main>
  );
}

function Compare({
  ref,
  stats,
  a,
  b,
  onChange,
  year,
}: {
  ref: Ref<HTMLElement>;
  stats: DriverStats[];
  a: string | undefined;
  b: string | undefined;
  onChange: (key: "a" | "b", value: string) => void;
  year: number;
}) {
  const left = stats.find((s) => s.driver.id === a);
  const right = stats.find((s) => s.driver.id === b);
  const h2h = left && right ? headToHead(left, right) : null;
  const rows: { label: string; get: (s: DriverStats) => number | null; lower?: boolean; digits?: number }[] = [
    { label: "Points", get: (s) => s.points },
    { label: "Wins", get: (s) => s.wins },
    { label: "Podiums", get: (s) => s.podiums },
    { label: "Poles", get: (s) => s.poles },
    { label: "Sprint wins", get: (s) => s.sprintWins },
    { label: "Retirements", get: (s) => s.dnfs, lower: true },
    { label: "Average grid", get: (s) => s.avgGrid, lower: true, digits: 1 },
    { label: "Average finish", get: (s) => s.avgFinish, lower: true, digits: 1 },
    { label: "Best finish", get: (s) => s.bestFinish, lower: true },
  ];

  return (
    <section className="card compare" id="compare" ref={ref}>
      <CardHead title="Compare drivers" subtitle={`Side-by-side ${year} season stats.`} />
      <div className="compare-picks">
        {(["a", "b"] as const).map((key) => {
          const chosen = key === "a" ? left : right;
          return (
            <label key={key} className="picker compare-pick" style={{ "--team": chosen?.color } as CSSProperties}>
              <span className="sr-only">Driver {key.toUpperCase()}</span>
              <select value={chosen?.driver.id ?? ""} onChange={(e) => onChange(key, e.target.value)}>
                {stats.map((s) => (
                  <option key={s.driver.id} value={s.driver.id}>{fullName(s.driver)}</option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      {left && right && h2h && (
        <div className="compare-rows">
          {rows.map((row) => {
            const lv = row.get(left);
            const rv = row.get(right);
            const digits = row.digits ?? 0;
            const leftWins = lv != null && rv != null && (row.lower ? lv < rv : lv > rv);
            const rightWins = lv != null && rv != null && (row.lower ? rv < lv : rv > lv);
            return (
              <div key={row.label} className="compare-row">
                <span className={leftWins ? "compare-value lead" : "compare-value"} style={{ "--team": left.color } as CSSProperties}>
                  {fixed(lv, digits)}
                </span>
                <span className="compare-label">{row.label}</span>
                <span className={rightWins ? "compare-value lead" : "compare-value"} style={{ "--team": right.color } as CSSProperties}>
                  {fixed(rv, digits)}
                </span>
              </div>
            );
          })}
          <div className="compare-row">
            <span className={h2h.quali[0] > h2h.quali[1] ? "compare-value lead" : "compare-value"} style={{ "--team": left.color } as CSSProperties}>{h2h.quali[0]}</span>
            <span className="compare-label">Ahead in qualifying</span>
            <span className={h2h.quali[1] > h2h.quali[0] ? "compare-value lead" : "compare-value"} style={{ "--team": right.color } as CSSProperties}>{h2h.quali[1]}</span>
          </div>
          <div className="compare-row">
            <span className={h2h.race[0] > h2h.race[1] ? "compare-value lead" : "compare-value"} style={{ "--team": left.color } as CSSProperties}>{h2h.race[0]}</span>
            <span className="compare-label">Ahead in races</span>
            <span className={h2h.race[1] > h2h.race[0] ? "compare-value lead" : "compare-value"} style={{ "--team": right.color } as CSSProperties}>{h2h.race[1]}</span>
          </div>
        </div>
      )}
    </section>
  );
}
