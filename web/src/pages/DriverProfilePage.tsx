import { useMemo, type CSSProperties } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { EChartsCoreOption } from "echarts/core";
import { Chart } from "../Chart";
import { axisLabel, splitLine, tooltipStyle } from "../chartStyle";
import { useDataset } from "../dataContext";
import { formatDate, gapLabel, statusKind } from "../format";
import { age, allDriverStats, driverStats, fullName, headToHead, latestSeason, teammates, type DriverStats } from "../stats";
import { CardHead, Kpi } from "./RacesPage";

function fixed(value: number | null, digits = 1): string {
  return value == null ? "—" : value.toFixed(digits);
}

export default function DriverProfilePage() {
  const { driverId } = useParams();
  const dataset = useDataset();
  const [params, setParams] = useSearchParams();
  const profile = driverId ? dataset.drivers.get(driverId) : undefined;
  const seasons = profile?.seasons ?? [];
  const requested = Number(params.get("season"));
  const year = seasons.includes(requested) ? requested : seasons.includes(latestSeason(dataset)) ? latestSeason(dataset) : seasons[seasons.length - 1];
  const stats = driverId && year ? driverStats(dataset, driverId, year) : null;
  const seasonStats = year ? allDriverStats(dataset, year) : [];

  if (!profile || !stats) {
    return <div className="state">Driver not found. <Link to="/drivers">Back to drivers</Link></div>;
  }

  const mates = teammates(dataset, stats, year)
    .map((id) => seasonStats.find((s) => s.driver.id === id))
    .filter((s): s is DriverStats => s != null);
  const driverAge = age(profile.dateOfBirth);
  const teamNames = [...new Set(stats.races.map((r) => r.team))].join(" / ");

  return (
    <main>
      <div className="subbar">
        <Link className="back" to={`/drivers?season=${year}`}>← All drivers</Link>
        {seasons.length > 1 && (
          <label className="picker">
            <span className="sr-only">Season</span>
            <select value={year} onChange={(e) => setParams({ season: e.target.value })}>
              {seasons.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <section className="hero driver-hero" style={{ "--team": stats.color } as CSSProperties}>
        <div className="driver-hero-main">
          <span className="driver-hero-number">{profile.number ?? "—"}</span>
          <div>
            <div className="eyebrow">{year} · {teamNames}</div>
            <h1>{fullName(profile)}</h1>
            <p className="hero-sub">
              {profile.nationality}
              {profile.dateOfBirth ? ` · Born ${formatDate(profile.dateOfBirth)}` : ""}
              {driverAge != null ? ` · Age ${driverAge}` : ""}
            </p>
            <div className="hero-actions">
            <Link className="btn" to={`/drivers?season=${year}&a=${profile.id}&b=${mates[0]?.driver.id ?? ""}&compare=1`}>
              Compare
            </Link>
            </div>
          </div>
        </div>
        <div className="kpis kpis-7">
          <Kpi label="Points" value={String(stats.points)} detail={stats.championshipPosition ? `P${stats.championshipPosition} in standings` : ""} color={stats.color} />
          <Kpi label="Wins" value={String(stats.wins)} detail={`${stats.sprintWins} sprint win${stats.sprintWins === 1 ? "" : "s"}`} color={stats.color} />
          <Kpi label="Podiums" value={String(stats.podiums)} detail={`Best finish ${stats.bestFinish ? `P${stats.bestFinish}` : "—"}`} color={stats.color} />
          <Kpi label="Poles" value={String(stats.poles)} detail="Qualifying P1" color={stats.color} />
          <Kpi label="DNFs" value={String(stats.dnfs)} detail="Retired or disqualified" color={stats.color} />
          <Kpi label="Avg grid" value={fixed(stats.avgGrid)} detail={`${stats.races.length} starts`} color={stats.color} />
          <Kpi label="Avg finish" value={fixed(stats.avgFinish)} detail="Classified finishes" color={stats.color} />
        </div>
      </section>

      <div className="grid profile-grid">
        <section className="card span-7">
          <CardHead title="Points progression" subtitle="Official championship points after each round, including sprints." />
          <PointsChart stats={stats} />
        </section>
        <section className="card span-5">
          <CardHead title="Finishing position" subtitle="Race classification by round. Gaps are retirements." />
          <FinishChart stats={stats} />
        </section>
        <section className="card span-5">
          <CardHead title="Teammate head-to-head" subtitle="Rounds where both drivers raced for the same team." />
          {mates.length ? mates.map((mate) => <HeadToHead key={mate.driver.id} stats={stats} mate={mate} year={year} />) : <p className="muted">No teammate data.</p>}
        </section>
        <section className="card span-7">
          <CardHead title="Race by race" subtitle="Qualifying, grid and race result for every round." />
          <ResultsTable stats={stats} />
        </section>
      </div>
    </main>
  );
}

function PointsChart({ stats }: { stats: DriverStats }) {
  const dataset = useDataset();
  const option = useMemo<EChartsCoreOption>(() => {
    const rounds = dataset.seasons.get(stats.races[0].race.event.year)?.rounds ?? [];
    const labels = stats.races.map((r) => `R${r.race.event.round}`);
    let running = 0;
    const points = stats.races.map((r) => {
      running += r.result.points + r.sprintPoints;
      const standing = rounds.find((round) => round.round === r.race.event.round)?.drivers.find((d) => d.driverId === stats.driver.id);
      return standing?.points ?? running;
    });
    return {
      tooltip: { trigger: "axis", ...tooltipStyle },
      grid: { left: 44, right: 16, top: 16, bottom: 32 },
      xAxis: { type: "category", data: labels, axisLabel },
      yAxis: { type: "value", axisLabel, splitLine },
      series: [
        {
          name: stats.driver.code,
          type: "line",
          data: points,
          smooth: true,
          symbolSize: 6,
          lineStyle: { color: stats.color, width: 3 },
          itemStyle: { color: stats.color },
          areaStyle: { color: `${stats.color}33` },
        },
      ],
    };
  }, [dataset, stats]);
  return <Chart option={option} height={280} />;
}

function FinishChart({ stats }: { stats: DriverStats }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const labels = stats.races.map((r) => `R${r.race.event.round}`);
    const finishes = stats.races.map((r) => (statusKind(r.result.status) === "ok" ? r.result.position : null));
    const grids = stats.races.map((r) => r.result.grid || null);
    return {
      tooltip: { trigger: "axis", ...tooltipStyle },
      legend: { top: 0, textStyle: { color: "#8d93a7" } },
      grid: { left: 36, right: 16, top: 32, bottom: 32 },
      xAxis: { type: "category", data: labels, axisLabel },
      yAxis: { type: "value", inverse: true, min: 1, max: 20, interval: 4, axisLabel, splitLine },
      series: [
        { name: "Grid", type: "line", data: grids, symbolSize: 5, lineStyle: { color: "#8d93a7", type: "dashed", width: 1.5 }, itemStyle: { color: "#8d93a7" } },
        { name: "Finish", type: "line", data: finishes, symbolSize: 7, connectNulls: false, lineStyle: { color: stats.color, width: 3 }, itemStyle: { color: stats.color } },
      ],
    };
  }, [stats]);
  return <Chart option={option} height={280} />;
}

function HeadToHead({ stats, mate, year }: { stats: DriverStats; mate: DriverStats; year: number }) {
  const h2h = headToHead(stats, mate, true);
  const bar = (label: string, pair: [number, number]) => {
    const total = pair[0] + pair[1] || 1;
    return (
      <div className="h2h">
        <div className="h2h-label">
          <span>{pair[0]}</span>
          <span className="muted">{label}</span>
          <span>{pair[1]}</span>
        </div>
        <div className="h2h-bar">
          <span style={{ width: `${(pair[0] / total) * 100}%`, background: stats.color }} />
          <span style={{ width: `${(pair[1] / total) * 100}%`, background: mate.color === stats.color ? "#8d93a7" : mate.color }} />
        </div>
      </div>
    );
  };
  return (
    <div className="h2h-block">
      <div className="h2h-names">
        <strong>{stats.driver.code}</strong>
        <Link className="link" to={`/drivers/${mate.driver.id}?season=${year}`}>{fullName(mate.driver)}</Link>
      </div>
      {bar("Qualifying", h2h.quali)}
      {bar("Race", h2h.race)}
    </div>
  );
}

function ResultsTable({ stats }: { stats: DriverStats }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Rd</th>
            <th>Race</th>
            <th className="num">Quali</th>
            <th className="num">Grid</th>
            <th className="num">Finish</th>
            <th className="num">Pts</th>
          </tr>
        </thead>
        <tbody>
          {stats.races.map((r) => {
            const kind = statusKind(r.result.status);
            return (
              <tr key={r.race.id} style={{ "--team": r.color } as CSSProperties}>
                <td>{r.race.event.round}</td>
                <td>
                  <Link className="driver-cell link" to={`/races/${r.race.id}`}>
                    <span className="team-stripe" />
                    {r.race.event.name}
                  </Link>
                </td>
                <td className="num">{r.quali ?? "—"}</td>
                <td className="num">{r.result.grid || "—"}</td>
                <td className={`num status ${kind}`}>{kind === "ok" ? r.result.position ?? "—" : r.result.status}</td>
                <td className="num" title={gapLabel(r.result, r.race.results[0]?.laps ?? null)}>
                  {r.result.points + r.sprintPoints}
                  {r.sprintPoints ? <span className="muted"> · S{r.sprintPoints}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
