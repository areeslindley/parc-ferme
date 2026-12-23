import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { useDataset } from "../dataContext";
import { formatDate, raceTime } from "../format";
import { allDriverStats, driverOf, fullName, latestSeason, raceSummary, seasonRaces, seasonYears, type DriverStats } from "../stats";
import { Kpi } from "./RacesPage";

function leaders(stats: DriverStats[], key: "wins" | "poles"): DriverStats[] {
  const best = Math.max(0, ...stats.map((s) => s[key]));
  return stats.filter((s) => s[key] === best);
}

function names(stats: DriverStats[]): string {
  return stats.map((s) => s.driver.familyName).join(" & ");
}

export default function HomePage() {
  const dataset = useDataset();
  const year = latestSeason(dataset);
  const races = seasonRaces(dataset, year);
  const latest = races[races.length - 1];
  const stats = allDriverStats(dataset, year);
  const standings = dataset.seasons.get(year)?.rounds.at(-1);
  const champion = standings?.drivers[0];
  const championStats = stats.find((s) => s.driver.id === champion?.driverId) ?? stats[0];
  const constructor = standings?.constructors[0];
  const mostWins = leaders(stats, "wins");
  const mostPoles = leaders(stats, "poles");
  const summary = latest ? raceSummary(latest) : null;
  const winner = latest ? driverOf(latest, summary?.winner?.driverId) : undefined;
  const podium = latest?.results.slice(0, 3) ?? [];
  const teams = new Set(stats.flatMap((s) => s.races.map((r) => r.teamId)));
  const retirements = races.reduce((sum, r) => sum + raceSummary(r).retirements, 0);

  return (
    <main>
      <section className="hero home-hero" style={{ "--team": winner?.color ?? "var(--accent)" } as CSSProperties}>
        <div className="hero-copy">
          <div className="eyebrow">Latest race · {year}{latest ? ` · Round ${latest.event.round}` : ""}</div>
          <h1>{winner ? `${winner.familyName} wins ${latest.event.name.replace(/ Grand Prix$/, "")}` : "Parc Fermé"}</h1>
          <p className="hero-sub">
            {latest ? `${latest.event.location}, ${latest.event.country} · ${formatDate(latest.event.date)}` : "No races exported yet."}
          </p>
          {latest && (
            <div className="hero-actions">
              <Link className="btn primary" to={`/races/${latest.id}`}>Open the race</Link>
              {winner && <Link className="btn" to={`/drivers/${winner.id}`}>Meet {winner.givenName}</Link>}
            </div>
          )}
        </div>
        {latest && (
          <div className="home-podium">
            {podium.map((r, i) => {
              const d = driverOf(latest, r.driverId);
              return (
                <Link key={r.driverId} className="home-podium-row" to={`/drivers/${r.driverId}`} style={{ "--team": d?.color } as CSSProperties}>
                  <span className="podium-place">{i + 1}</span>
                  <span>
                    <strong>{d ? fullName(d) : r.driverId}</strong>
                    <span className="muted block">{d?.team}</span>
                  </span>
                  <span className="muted home-podium-time">{i === 0 ? raceTime(r.raceTime) : r.gap != null ? `+${r.gap.toFixed(3)}s` : r.status}</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="section-cards">
        <Link className="section-card" to="/races">
          <span className="eyebrow">01 · Races</span>
          <h2>Every grand prix</h2>
          <p className="muted">Lap-by-lap positions, pace, pit stops and qualifying for each round.</p>
          <div className="teaser">
            <span><strong>{races.length}</strong> races</span>
            <span><strong>{new Set(races.map((r) => r.results[0]?.driverId)).size}</strong> winners</span>
            <span><strong>{retirements}</strong> retirements</span>
          </div>
          <span className="section-go">Browse races →</span>
        </Link>
        <Link className="section-card" to="/drivers">
          <span className="eyebrow">02 · Drivers</span>
          <h2>The drivers</h2>
          <p className="muted">Season profiles, teammate battles and head-to-head comparisons.</p>
          <div className="teaser">
            <span><strong>{stats.length}</strong> drivers</span>
            <span><strong>{teams.size}</strong> teams</span>
            <span><strong>{stats.filter((s) => s.podiums > 0).length}</strong> podium finishers</span>
          </div>
          <span className="section-go">Explore drivers →</span>
        </Link>
        <Link className="section-card" to={`/seasons/${year}`}>
          <span className="eyebrow">03 · Seasons</span>
          <h2>The championship</h2>
          <p className="muted">Standings, the points race and the records that shaped the season.</p>
          <div className="teaser">
            <span><strong>{seasonYears(dataset).length}</strong> season{seasonYears(dataset).length === 1 ? "" : "s"}</span>
            <span><strong>{races.filter((r) => r.sprint?.length).length}</strong> sprints</span>
            <span><strong>{constructor?.points ?? "—"}</strong> top team pts</span>
          </div>
          <span className="section-go">View standings →</span>
        </Link>
      </section>

      <section className="snapshot">
        <div className="card-head">
          <h2>{year} season snapshot</h2>
          <p>Championship picture after round {standings?.round ?? latest?.event.round ?? "—"}.</p>
        </div>
        <div className="kpis kpis-4">
          <Kpi
            label="Championship leader"
            value={championStats?.driver.code ?? "—"}
            detail={championStats ? `${fullName(championStats.driver)} · ${championStats.points} pts` : ""}
            color={championStats?.color}
          />
          <Kpi label="Constructor leader" value={constructor?.team ?? "—"} detail={constructor ? `${constructor.points} pts` : ""} color={constructor?.color} />
          <Kpi
            label="Most wins"
            value={String(mostWins[0]?.wins ?? "—")}
            detail={names(mostWins)}
            color={mostWins[0]?.color}
          />
          <Kpi
            label="Most poles"
            value={String(mostPoles[0]?.poles ?? "—")}
            detail={names(mostPoles)}
            color={mostPoles[0]?.color}
          />
        </div>
      </section>
    </main>
  );
}
