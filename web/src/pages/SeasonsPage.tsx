import { useMemo, type CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { EChartsCoreOption } from "echarts/core";
import { Chart } from "../Chart";
import { axisLabel, splitLine, tooltipStyle } from "../chartStyle";
import { useDataset } from "../dataContext";
import { formatDate, lapTime, statusKind } from "../format";
import { allDriverStats, driverOf, fullName, raceSummary, seasonRaces, seasonYears, type DriverStats } from "../stats";
import type { SeasonStandings } from "../types";
import { PointsRaceBars } from "../PointsRaceBars";
import { CardHead, Kpi } from "./RacesPage";

const TODAY = new Date().toISOString().slice(0, 10);

function best<T>(items: T[], value: (item: T) => number): T[] {
  if (!items.length) return [];
  const top = Math.max(...items.map(value));
  return items.filter((item) => value(item) === top);
}

export default function SeasonsPage() {
  const { year: yearParam } = useParams();
  const navigate = useNavigate();
  const dataset = useDataset();
  const years = seasonYears(dataset);
  const year = Number(yearParam);
  const standings = dataset.seasons.get(year);
  const races = useMemo(() => seasonRaces(dataset, year), [dataset, year]);
  const stats = useMemo(() => allDriverStats(dataset, year), [dataset, year]);

  if (!standings || !races.length) {
    return <div className="state">Season not found. <Link to="/seasons">Back to seasons</Link></div>;
  }

  const final = standings.rounds[standings.rounds.length - 1];
  const champion = final.drivers[0];
  const championStats = stats.find((s) => s.driver.id === champion?.driverId);
  const constructor = final.constructors[0];
  const complete = races[races.length - 1].event.date < TODAY;
  const mostWins = best(stats, (s) => s.wins);
  const mostPoles = best(stats, (s) => s.poles);
  const mostRetirements = best(stats, (s) => s.dnfs);

  const gains = races.flatMap((race) =>
    race.results
      .filter((r) => r.grid && r.position && statusKind(r.status) === "ok")
      .map((r) => ({ race, result: r, gain: (r.grid ?? 0) - (r.position ?? 0) })),
  );
  const biggest = best(gains, (g) => g.gain)[0];
  const biggestDriver = biggest ? driverOf(biggest.race, biggest.result.driverId) : undefined;

  const record = (list: DriverStats[]) => list.map((s) => s.driver.familyName).join(" & ") || "—";

  return (
    <main>
      <section className="page-head">
        <div>
          <div className="eyebrow">Seasons · {year}</div>
          <h1>{year} season</h1>
          <p className="hero-sub">{races.length} rounds · {stats.length} drivers · {final.constructors.length} constructors</p>
        </div>
        <label className="picker">
          <span className="sr-only">Season</span>
          <select value={year} onChange={(e) => navigate(`/seasons/${e.target.value}`)}>
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="season-leaders">
        <Link className="leader-card" to={`/drivers/${champion?.driverId}?season=${year}`} style={{ "--team": championStats?.color } as CSSProperties}>
          <span className="eyebrow">{complete ? "Drivers' champion" : "Drivers' leader"}</span>
          <strong>{championStats ? fullName(championStats.driver) : "—"}</strong>
          <span className="muted">{championStats?.team} · {champion?.points ?? "—"} pts · {champion?.wins ?? 0} wins</span>
        </Link>
        <Link className="leader-card" to={`/drivers?season=${year}`} style={{ "--team": constructor?.color } as CSSProperties}>
          <span className="eyebrow">{complete ? "Constructors' champion" : "Constructors' leader"}</span>
          <strong>{constructor?.team ?? "—"}</strong>
          <span className="muted">{constructor?.points ?? "—"} pts · {constructor?.wins ?? 0} wins</span>
        </Link>
      </section>

      <div className="grid">
        <section className="card span-7">
          <CardHead title="Championship points race" subtitle="Official driver standings after each round." />
          <PointsRace standings={standings} stats={stats} kind="drivers" />
        </section>
        <section className="card span-5">
          <CardHead title="Constructor points" subtitle="Official constructor standings after each round." />
          <PointsRace standings={standings} stats={stats} kind="constructors" />
        </section>

        <section className="card span-12">
          <CardHead title="Points race, round by round" subtitle="Top drivers by championship points as each round is completed. The leader is highlighted." />
          <PointsRaceBars standings={standings} stats={stats} />
        </section>

        <section className="card span-6">
          <CardHead title="Driver standings" subtitle="Final classification for the season." />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pos</th>
                  <th>Driver</th>
                  <th className="num">Wins</th>
                  <th className="num">Pts</th>
                </tr>
              </thead>
              <tbody>
                {final.drivers.map((row) => {
                  const s = stats.find((x) => x.driver.id === row.driverId);
                  const profile = dataset.drivers.get(row.driverId);
                  return (
                    <tr key={row.driverId} style={{ "--team": s?.color } as CSSProperties}>
                      <td>{row.position ?? "—"}</td>
                      <td>
                        <Link className="driver-cell link" to={`/drivers/${row.driverId}?season=${year}`}>
                          <span className="team-stripe" />
                          {profile ? fullName(profile) : row.driverId}
                        </Link>
                      </td>
                      <td className="num">{row.wins ?? s?.wins ?? 0}</td>
                      <td className="num">{row.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card span-6">
          <CardHead title="Constructor standings" subtitle="Final classification for the season." />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pos</th>
                  <th>Constructor</th>
                  <th className="num">Wins</th>
                  <th className="num">Pts</th>
                </tr>
              </thead>
              <tbody>
                {final.constructors.map((row) => (
                  <tr key={row.teamId} style={{ "--team": row.color } as CSSProperties}>
                    <td>{row.position ?? "—"}</td>
                    <td>
                      <span className="driver-cell">
                        <span className="team-stripe" />
                        {row.team}
                      </span>
                    </td>
                    <td className="num">{row.wins ?? 0}</td>
                    <td className="num">{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card span-12">
          <CardHead title="Round by round" subtitle="Winner, pole, fastest lap and retirements for each round." />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Rd</th>
                  <th>Race</th>
                  <th className="hide-sm">Date</th>
                  <th>Winner</th>
                  <th>Pole</th>
                  <th className="hide-sm">Fastest lap</th>
                  <th className="num">Retirements</th>
                </tr>
              </thead>
              <tbody>
                {races.map((race) => {
                  const { winner, pole, fastest, retirements } = raceSummary(race);
                  const w = driverOf(race, winner?.driverId);
                  const p = driverOf(race, pole?.driverId);
                  const f = driverOf(race, fastest?.driverId);
                  return (
                    <tr key={race.id}>
                      <td>{race.event.round}</td>
                      <td><Link className="link" to={`/races/${race.id}`}>{race.event.name}</Link></td>
                      <td className="hide-sm muted">{formatDate(race.event.date)}</td>
                      <td style={{ "--team": w?.color } as CSSProperties}>
                        <Link className="driver-cell link" to={`/drivers/${w?.id}?season=${year}`}>
                          <span className="team-stripe" />
                          {w?.familyName ?? "—"}
                        </Link>
                      </td>
                      <td style={{ "--team": p?.color } as CSSProperties}>
                        <span className="driver-cell"><span className="team-stripe" />{p?.familyName ?? "—"}</span>
                      </td>
                      <td className="hide-sm">
                        {f ? <span className="fastest">{f.code} {lapTime(fastest?.fastestLap)}</span> : "—"}
                      </td>
                      <td className="num">{retirements}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card span-12">
          <CardHead title="Season records" subtitle="Standout performances across the season." />
          <div className="kpis kpis-4">
            <Kpi label="Most wins" value={String(mostWins[0]?.wins ?? "—")} detail={record(mostWins)} color={mostWins[0]?.color} />
            <Kpi label="Most poles" value={String(mostPoles[0]?.poles ?? "—")} detail={record(mostPoles)} color={mostPoles[0]?.color} />
            <Kpi
              label="Biggest gain"
              value={biggest ? `+${biggest.gain}` : "—"}
              detail={biggest && biggestDriver ? `${biggestDriver.familyName} · R${biggest.race.event.round} P${biggest.result.grid}→P${biggest.result.position}` : ""}
              color={biggestDriver?.color}
            />
            <Kpi label="Most retirements" value={String(mostRetirements[0]?.dnfs ?? "—")} detail={record(mostRetirements)} color={mostRetirements[0]?.color} />
          </div>
        </section>
      </div>
    </main>
  );
}

function PointsRace({ standings, stats, kind }: { standings: SeasonStandings; stats: DriverStats[]; kind: "drivers" | "constructors" }) {
  const dataset = useDataset();
  const option = useMemo<EChartsCoreOption>(() => {
    const labels = standings.rounds.map((r) => `R${r.round}`);
    const final = standings.rounds[standings.rounds.length - 1];
    const series =
      kind === "drivers"
        ? final.drivers.slice(0, 8).map((leader, i) => {
            const s = stats.find((x) => x.driver.id === leader.driverId);
            const code = dataset.drivers.get(leader.driverId)?.code ?? leader.driverId;
            const color = s?.color ?? "#8d93a7";
            const sameTeamAhead = final.drivers.slice(0, i).some((other) => stats.find((x) => x.driver.id === other.driverId)?.teamId === s?.teamId);
            return {
              name: code,
              type: "line",
              smooth: true,
              symbolSize: 5,
              lineStyle: { color, width: 2.5, type: sameTeamAhead ? "dashed" : "solid" },
              itemStyle: { color },
              data: standings.rounds.map((r) => r.drivers.find((d) => d.driverId === leader.driverId)?.points ?? null),
            };
          })
        : final.constructors.map((leader) => ({
            name: leader.team,
            type: "line",
            smooth: true,
            symbolSize: 5,
            lineStyle: { color: leader.color, width: 2.5 },
            itemStyle: { color: leader.color },
            data: standings.rounds.map((r) => r.constructors.find((c) => c.teamId === leader.teamId)?.points ?? null),
          }));
    return {
      tooltip: { trigger: "axis", ...tooltipStyle },
      legend: { top: 0, type: "scroll", textStyle: { color: "#8d93a7" } },
      grid: { left: 44, right: 16, top: 40, bottom: 32 },
      xAxis: { type: "category", data: labels, axisLabel },
      yAxis: { type: "value", axisLabel, splitLine },
      series,
    };
  }, [dataset, standings, stats, kind]);
  return <Chart option={option} height={320} />;
}
