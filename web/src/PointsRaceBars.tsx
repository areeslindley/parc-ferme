import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useDataset } from "./dataContext";
import { fullName, type DriverStats } from "./stats";
import type { SeasonStandings } from "./types";

const ROUND_MS = 850;

interface StandingRow {
  driverId: string;
  points: number;
  position: number;
}

function rowsAt(standings: SeasonStandings, time: number): StandingRow[] {
  const last = standings.rounds.length - 1;
  const clamped = Math.max(0, Math.min(last, time));
  const index = Math.floor(clamped);
  const frac = clamped - index;
  const from = standings.rounds[index];
  const to = standings.rounds[Math.min(index + 1, last)];
  const ids = new Set([...from.drivers, ...to.drivers].map((row) => row.driverId));
  const rows = [...ids].map((driverId) => {
    const start = from.drivers.find((row) => row.driverId === driverId);
    const end = to.drivers.find((row) => row.driverId === driverId);
    const startPoints = start?.points ?? 0;
    const endPoints = end?.points ?? startPoints;
    return {
      driverId,
      points: startPoints + (endPoints - startPoints) * frac,
      position: (frac < 0.5 ? start?.position : end?.position) ?? 99,
    };
  });
  rows.sort((a, b) => b.points - a.points || a.position - b.position || a.driverId.localeCompare(b.driverId));
  return rows;
}

function niceMax(value: number): number {
  if (value <= 0) return 10;
  const step = value > 200 ? 50 : value > 80 ? 25 : 10;
  return Math.ceil(value / step) * step;
}

export function PointsRaceBars({ standings, stats }: { standings: SeasonStandings; stats: DriverStats[] }) {
  const dataset = useDataset();
  const last = standings.rounds.length - 1;
  const [limit, setLimit] = useState<6 | 8>(8);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const timeRef = useRef(0);
  const frame = useRef(0);
  const started = useRef(false);
  const root = useRef<HTMLDivElement>(null);

  const scale = useMemo(() => {
    const peak = Math.max(...standings.rounds.flatMap((round) => round.drivers.slice(0, 8).map((row) => row.points)), 1);
    return niceMax(peak);
  }, [standings]);

  const ticks = useMemo(() => {
    const step = scale > 200 ? 100 : scale > 80 ? 50 : 25;
    const values: number[] = [];
    for (let value = 0; value <= scale; value += step) values.push(value);
    if (values[values.length - 1] !== scale) values.push(scale);
    return values;
  }, [scale]);

  useEffect(() => {
    timeRef.current = time;
  }, [time]);

  useEffect(() => {
    setTime(0);
    setPlaying(false);
    started.current = false;
  }, [standings.year]);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setTime(last);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || started.current) return;
        started.current = true;
        setTime(0);
        setPlaying(true);
      },
      { threshold: 0.2 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [last, standings.year]);

  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = now - previous;
      previous = now;
      const next = Math.min(last, timeRef.current + delta / ROUND_MS);
      timeRef.current = next;
      setTime(next);
      if (next >= last) {
        setPlaying(false);
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [playing, last]);

  const rows = rowsAt(standings, time);
  const shown = rows.slice(0, limit);
  const visibleIds = new Set(shown.map((row) => row.driverId));
  const exiting = rows.filter((row) => !visibleIds.has(row.driverId)).slice(0, 2);
  const leader = shown[0];
  const roundIndex = Math.min(last, Math.round(time));
  const round = standings.rounds[roundIndex];
  const race = dataset.racesById.get(round.raceId);
  const leaderStats = stats.find((item) => item.driver.id === leader?.driverId);
  const leaderName = leaderStats ? fullName(leaderStats.driver) : leader?.driverId ?? "—";

  const play = () => {
    if (time >= last) {
      timeRef.current = 0;
      setTime(0);
    }
    started.current = true;
    setPlaying(true);
  };

  return (
    <div className="bar-race" ref={root}>
      <div className="bar-race-toolbar">
        <div className="bar-race-controls">
          {playing ? (
            <button type="button" className="btn" onClick={() => setPlaying(false)}>Pause</button>
          ) : (
            <button type="button" className="btn primary" onClick={play}>{time >= last ? "Replay" : "Play"}</button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPlaying(false);
              timeRef.current = 0;
              setTime(0);
            }}
          >
            Reset
          </button>
          <div className="bar-race-limit" role="group" aria-label="Drivers shown">
            {([6, 8] as const).map((count) => (
              <button
                key={count}
                type="button"
                className={limit === count ? "tab active" : "tab"}
                onClick={() => setLimit(count)}
              >
                Top {count}
              </button>
            ))}
          </div>
        </div>
        <label className="bar-race-scrub">
          <span className="sr-only">Round</span>
          <input
            type="range"
            min={0}
            max={last}
            step={0.01}
            value={time}
            onPointerDown={() => {
              setPlaying(false);
              setScrubbing(true);
            }}
            onPointerUp={() => setScrubbing(false)}
            onChange={(event) => {
              const next = Number(event.target.value);
              timeRef.current = next;
              setTime(next);
            }}
          />
        </label>
      </div>

      <div className="bar-race-stage">
        <div className="bar-race-meta">
          <div>
            <div className="eyebrow">Championship leader</div>
            <strong style={{ "--team": leaderStats?.color } as CSSProperties}>{leaderName}</strong>
            <span className="muted">{leader ? `${Math.round(leader.points)} pts` : "—"}</span>
          </div>
          <div className="bar-race-round" aria-live="polite">
            <span>Round</span>
            <b>{round.round}</b>
            <em>{race?.event.name ?? `Round ${round.round}`}</em>
          </div>
        </div>

        <div className={`bar-race-chart${scrubbing ? " is-scrubbing" : ""}`} style={{ "--rows": limit } as CSSProperties}>
          {[...shown, ...exiting].map((row) => {
            const rank = rows.findIndex((item) => item.driverId === row.driverId);
            const visible = rank >= 0 && rank < limit;
            const driver = stats.find((item) => item.driver.id === row.driverId);
            const profile = dataset.drivers.get(row.driverId);
            const width = Math.max(0, (row.points / scale) * 100);
            const leading = visible && row.driverId === leader?.driverId;
            return (
              <div
                key={row.driverId}
                className={`bar-race-row${leading ? " is-leader" : ""}${visible ? "" : " is-out"}`}
                style={{
                  "--team": driver?.color ?? "#8d93a7",
                  transform: `translateY(${(visible ? rank : limit) * 100}%)`,
                  opacity: visible ? 1 : 0,
                } as CSSProperties}
              >
                <div className="bar-race-name">
                  <span className="bar-race-pos">{visible ? rank + 1 : ""}</span>
                  <span className="team-stripe" />
                  <span className="bar-race-driver">{profile?.familyName ?? row.driverId}</span>
                  <span className="bar-race-code">{profile?.code ?? ""}</span>
                </div>
                <div className="bar-race-track">
                  <div className="bar-race-fill" style={{ width: `${width}%` }}>
                    <div className="bar-race-bar" />
                    <span className="bar-race-pts">{Math.round(row.points)}</span>
                    {leading && <span className="bar-race-lead">Lead</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="bar-race-axis" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} style={{ left: `${(tick / scale) * 100}%` }}>{tick}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
