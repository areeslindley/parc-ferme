import { useMemo, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { EChartsCoreOption } from "echarts/core";
import { Chart } from "../Chart";
import { axisLabel, splitLine, tooltipStyle } from "../chartStyle";
import { useDataset } from "../dataContext";
import { driverOf, raceSummary, seasonRaces } from "../stats";
import { cumulativeGaps, formatDate, gapLabel, lapTime, median, statusKind } from "../format";
import type { Driver, Result, SessionData } from "../types";

type Tab = "overview" | "pace" | "qualifying";

export function RaceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dataset = useDataset();
  const data = id ? dataset.racesById.get(id) : undefined;
  const [tab, setTab] = useState<Tab>("overview");
  const [focusByRace, setFocusByRace] = useState<Record<string, string[]>>({});

  const drivers = useMemo(() => new Map((data?.drivers ?? []).map((d) => [d.id, d])), [data]);

  if (!data) return <div className="state">Race not found. <Link to="/races">Back to races</Link></div>;

  const focus = focusByRace[data.id] ?? data.results.slice(0, 5).map((r) => r.driverId);
  const setFocus = (update: string[] | ((current: string[]) => string[])) =>
    setFocusByRace((all) => ({ ...all, [data.id]: typeof update === "function" ? update(focus) : update }));
  const toggle = (driverId: string) =>
    setFocus((current) => (current.includes(driverId) ? current.filter((d) => d !== driverId) : [...current, driverId]));

  return (
    <div>
      <div className="subbar">
        <Link className="back" to="/races">← All races</Link>
        <label className="picker">
          <span className="sr-only">Race</span>
          <select value={data.id} onChange={(e) => navigate(`/races/${e.target.value}`)}>
            {dataset.index.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.year} · R{s.round} · {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <main>
          <Hero data={data} drivers={drivers} />
          <nav className="tabs" aria-label="Views">
            {(
              [
                ["overview", "Overview"],
                ["pace", "Pace & strategy"],
                ["qualifying", "Qualifying"],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <button key={id} className={tab === id ? "tab active" : "tab"} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </nav>

          <DriverChips data={data} drivers={drivers} focus={focus} onToggle={toggle} onSet={setFocus} />

          {tab === "overview" && (
            <div className="grid">
              <Podium data={data} drivers={drivers} />
              <section className="card span-8">
                <CardHead title="Position through the race" subtitle="Finishing order by lap. Highlighted drivers are selected above." />
                <PositionChart data={data} drivers={drivers} focus={focus} />
              </section>
              <section className="card span-4">
                <CardHead title="Places gained" subtitle="Grid position minus finishing position." />
                <GainChart data={data} drivers={drivers} />
              </section>
              <section className="card span-12">
                <CardHead title="Classification" subtitle="Click a column heading to sort." />
                <Classification data={data} drivers={drivers} focus={focus} onToggle={toggle} />
              </section>
              {data.sprint?.length > 0 && (
                <section className="card span-12">
                  <CardHead title="Sprint" subtitle="Sprint result from this weekend. Sprint points count towards the championship." />
                  <SprintTable data={data} drivers={drivers} />
                </section>
              )}
            </div>
          )}

          {tab === "pace" && (
            <div className="grid">
              <section className="card span-8">
                <CardHead title="Lap times" subtitle="Selected drivers. Slow laps above 107% of the median are hidden." />
                <LapTimeChart data={data} drivers={drivers} focus={focus} />
              </section>
              <section className="card span-4">
                <CardHead title="Median pace" subtitle="Median lap time, excluding lap 1 and pit laps." />
                <PaceChart data={data} drivers={drivers} focus={focus} />
              </section>
              <section className="card span-8">
                <CardHead title="Gap to leader" subtitle="Cumulative gap at the end of each lap." />
                <GapChart data={data} drivers={drivers} focus={focus} />
              </section>
              <section className="card span-4">
                <CardHead title="Pit stops" subtitle="Stop lap and pit-lane duration." />
                <PitChart data={data} drivers={drivers} focus={focus} />
              </section>
            </div>
          )}

          {tab === "qualifying" && (
            <div className="grid">
              <section className="card span-7">
                <CardHead title="Qualifying gaps" subtitle="Gap to pole using each driver's best qualifying lap." />
                <QualiChart data={data} drivers={drivers} />
              </section>
              <section className="card span-5">
                <CardHead title="Grid to finish" subtitle="Where each driver started and finished." />
                <GridFinish data={data} drivers={drivers} />
              </section>
              <section className="card span-12">
                <CardHead title="Qualifying times" subtitle="Q1, Q2 and Q3." />
                <QualiTable data={data} drivers={drivers} />
              </section>
            </div>
          )}

          <ComingLater />
        </main>
    </div>
  );
}

export function CardHead({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="card-head">
      <h2>{title}</h2>
      <p>{subtitle}</p>
    </div>
  );
}

function Hero({ data, drivers }: { data: SessionData; drivers: Map<string, Driver> }) {
  const winner = data.results[0];
  const winnerDriver = winner ? drivers.get(winner.driverId) : undefined;
  const fastest = data.results
    .filter((r) => r.fastestLap != null)
    .sort((a, b) => (a.fastestLap ?? 0) - (b.fastestLap ?? 0))[0];
  const fastestDriver = fastest ? drivers.get(fastest.driverId) : undefined;
  const totalLaps = Math.max(0, ...data.laps.map((l) => l.lap));
  const retirements = data.results.filter((r) => statusKind(r.status) !== "ok").length;
  const pole = data.qualifying[0] ? drivers.get(data.qualifying[0].driverId) : undefined;

  return (
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow">
          Round {data.event.round} · {data.event.year}
        </div>
        <h1>{data.event.name}</h1>
        <p className="hero-sub">
          {data.event.location}, {data.event.country} · {formatDate(data.event.date)} · Race
        </p>
      </div>
      <div className="kpis">
        <Kpi label="Winner" value={winnerDriver?.code ?? "—"} detail={winnerDriver?.team ?? ""} color={winnerDriver?.color} />
        <Kpi label="Pole" value={pole?.code ?? "—"} detail={pole?.team ?? ""} color={pole?.color} />
        <Kpi label="Fastest lap" value={lapTime(fastest?.fastestLap)} detail={fastestDriver ? `${fastestDriver.code} · lap ${fastest?.fastestLapNumber}` : ""} color={fastestDriver?.color} />
        <Kpi label="Laps" value={String(totalLaps || "—")} detail={`${data.pits.length} pit stops`} />
        <Kpi label="Non-finishers" value={String(retirements)} detail="Retired or disqualified" />
      </div>
    </section>
  );
}

export function Kpi({ label, value, detail, color }: { label: string; value: string; detail: string; color?: string }) {
  return (
    <div className="kpi" style={color ? ({ "--team": color } as CSSProperties) : undefined}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      <span className="kpi-detail">{detail}</span>
    </div>
  );
}

function DriverChips({
  data,
  drivers,
  focus,
  onToggle,
  onSet,
}: {
  data: SessionData;
  drivers: Map<string, Driver>;
  focus: string[];
  onToggle: (id: string) => void;
  onSet: (ids: string[]) => void;
}) {
  return (
    <div className="chips">
      <span className="chips-label">Drivers</span>
      {data.results.map((r) => {
        const d = drivers.get(r.driverId);
        if (!d) return null;
        const active = focus.includes(d.id);
        return (
          <button
            key={d.id}
            className={active ? "chip active" : "chip"}
            style={{ "--team": d.color } as CSSProperties}
            onClick={() => onToggle(d.id)}
            aria-pressed={active}
            title={`${d.givenName} ${d.familyName}`}
          >
            <span className="dot" />
            {d.code}
          </button>
        );
      })}
      <button className="chip ghost" onClick={() => onSet(data.results.slice(0, 5).map((r) => r.driverId))}>
        Top 5
      </button>
      <button className="chip ghost" onClick={() => onSet(data.results.map((r) => r.driverId))}>
        All
      </button>
    </div>
  );
}

function Podium({ data, drivers }: { data: SessionData; drivers: Map<string, Driver> }) {
  const leaderLaps = data.results[0]?.laps ?? null;
  return (
    <section className="podium span-12">
      {data.results.slice(0, 3).map((r, i) => {
        const d = drivers.get(r.driverId)!;
        return (
          <article key={r.driverId} className={`podium-card place-${i + 1}`} style={{ "--team": d.color } as CSSProperties}>
            <span className="podium-place">{i + 1}</span>
            <div>
              <div className="podium-name">
                {d.givenName} <strong>{d.familyName}</strong>
              </div>
              <div className="podium-team">{d.team}</div>
            </div>
            <div className="podium-meta">
              <span>{gapLabel(r, leaderLaps)}</span>
              <span>{r.points} pts</span>
            </div>
          </article>
        );
      })}
    </section>
  );
}

/** Dash the second driver of each team so teammates can be told apart. */
function lineType(data: SessionData, driver: Driver): "solid" | "dashed" {
  const teammate = data.drivers.find((d) => d.teamId === driver.teamId);
  return teammate && teammate.id !== driver.id ? "dashed" : "solid";
}

function PositionChart({ data, drivers, focus }: { data: SessionData; drivers: Map<string, Driver>; focus: string[] }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const series = data.results.map((r) => {
      const d = drivers.get(r.driverId)!;
      const active = focus.includes(d.id);
      const laps = data.laps.filter((l) => l.driverId === d.id);
      const points: [number, number][] = [];
      if (r.grid) points.push([0, r.grid]);
      for (const l of laps) points.push([l.lap, l.position]);
      return {
        name: d.code,
        type: "line",
        data: points,
        showSymbol: false,
        smooth: 0.2,
        lineStyle: { width: active ? 2.6 : 1.2, color: d.color, opacity: active ? 1 : 0.18, type: lineType(data, d) },
        itemStyle: { color: d.color },
        emphasis: { focus: "series", lineStyle: { opacity: 1, width: 3 } },
        z: active ? 3 : 1,
      };
    });
    return {
      tooltip: { ...tooltipStyle, trigger: "axis", formatter: (params: { seriesName: string; value: [number, number]; color: string }[]) => {
        const lap = params[0]?.value[0];
        const rows = [...params]
          .filter((p) => focus.includes(data.drivers.find((d) => d.code === p.seriesName)?.id ?? ""))
          .sort((a, b) => a.value[1] - b.value[1])
          .map((p) => `<span style="color:${p.color}">●</span> P${p.value[1]} ${p.seriesName}`);
        return `<b>${lap === 0 ? "Grid" : `Lap ${lap}`}</b><br/>${rows.join("<br/>")}`;
      } },
      grid: { left: 36, right: 16, top: 12, bottom: 28 },
      xAxis: { type: "value", min: 0, max: Math.max(...data.laps.map((l) => l.lap)), axisLabel, splitLine, axisLine: { lineStyle: { color: "#2a2e3d" } } },
      yAxis: { type: "value", inverse: true, min: 1, max: data.results.length, interval: 1, axisLabel, splitLine },
      series,
    };
  }, [data, drivers, focus]);
  return <Chart option={option} height={380} />;
}

function GainChart({ data, drivers }: { data: SessionData; drivers: Map<string, Driver> }) {
  const rows = data.results
    .filter((r) => r.grid && r.position && statusKind(r.status) === "ok")
    .map((r) => ({ d: drivers.get(r.driverId)!, gain: (r.grid ?? 0) - (r.position ?? 0) }))
    .sort((a, b) => b.gain - a.gain);
  const shown = [...rows.slice(0, 5), ...rows.slice(-3)].filter((row, i, all) => all.indexOf(row) === i);
  const max = Math.max(1, ...shown.map((r) => Math.abs(r.gain)));
  return (
    <ul className="bars">
      {shown.map(({ d, gain }) => (
        <li key={d.id}>
          <span className="bar-code" style={{ color: d.color }}>{d.code}</span>
          <span className="bar-track">
            <span className={gain >= 0 ? "bar gain" : "bar loss"} style={{ width: `${(Math.abs(gain) / max) * 50}%` }} />
          </span>
          <span className={gain >= 0 ? "delta up" : "delta down"}>{gain > 0 ? `+${gain}` : gain}</span>
        </li>
      ))}
    </ul>
  );
}

type SortKey = "position" | "grid" | "gain" | "points" | "fastestLap";

function Classification({
  data,
  drivers,
  focus,
  onToggle,
}: {
  data: SessionData;
  drivers: Map<string, Driver>;
  focus: string[];
  onToggle: (id: string) => void;
}) {
  const [sort, setSort] = useState<SortKey>("position");
  const [asc, setAsc] = useState(true);
  const leaderLaps = data.results[0]?.laps ?? null;
  const fastestId = data.results.filter((r) => r.fastestLap != null).sort((a, b) => a.fastestLap! - b.fastestLap!)[0]?.driverId;

  const gain = (r: Result) => (r.grid && r.position && statusKind(r.status) === "ok" ? r.grid - r.position : null);
  const rows = [...data.results].sort((a, b) => {
    const value = (r: Result) => {
      if (sort === "gain") return gain(r) ?? -99;
      if (sort === "fastestLap") return r.fastestLap ?? 9999;
      return r[sort] ?? 99;
    };
    return asc ? value(a) - value(b) : value(b) - value(a);
  });

  const head = (key: SortKey, label: string) => (
    <th>
      <button
        className="th-btn"
        onClick={() => {
          if (sort === key) setAsc(!asc);
          else {
            setSort(key);
            setAsc(key !== "points" && key !== "gain");
          }
        }}
      >
        {label}
        {sort === key ? (asc ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {head("position", "Pos")}
            <th>Driver</th>
            <th className="hide-sm">Team</th>
            {head("grid", "Grid")}
            {head("gain", "+/−")}
            <th>Time / status</th>
            {head("fastestLap", "Best lap")}
            {head("points", "Pts")}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const d = drivers.get(r.driverId)!;
            const g = gain(r);
            return (
              <tr key={r.driverId} className={focus.includes(d.id) ? "focused" : ""} onClick={() => onToggle(d.id)}>
                <td className="num">{r.position}</td>
                <td>
                  <span className="driver-cell" style={{ "--team": d.color } as CSSProperties}>
                    <span className="team-stripe" />
                    <strong>{d.code}</strong>
                    <span className="muted hide-sm">{d.givenName} {d.familyName}</span>
                  </span>
                </td>
                <td className="hide-sm muted">{d.team}</td>
                <td className="num">{r.grid || "PL"}</td>
                <td className="num">{g == null ? "—" : <span className={g > 0 ? "delta up" : g < 0 ? "delta down" : "delta"}>{g > 0 ? `▲ ${g}` : g < 0 ? `▼ ${-g}` : "–"}</span>}</td>
                <td>
                  <span className={`status ${statusKind(r.status)}`}>{gapLabel(r, leaderLaps)}</span>
                </td>
                <td className={r.driverId === fastestId ? "num fastest" : "num"}>{lapTime(r.fastestLap)}</td>
                <td className="num">{r.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LapTimeChart({ data, drivers, focus }: { data: SessionData; drivers: Map<string, Driver>; focus: string[] }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const all = data.laps.filter((l) => l.lap > 1 && l.time != null).map((l) => l.time!);
    const limit = (median(all) ?? 0) * 1.07;
    const pitLaps = new Set(data.pits.map((p) => `${p.driverId}:${p.lap}`));
    const series = focus.map((id) => {
      const d = drivers.get(id)!;
      return {
        name: d.code,
        type: "line",
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 2, color: d.color, type: lineType(data, d) },
        itemStyle: { color: d.color },
        data: data.laps
          .filter((l) => l.driverId === id)
          .map((l) => [l.lap, l.lap > 1 && l.time != null && l.time <= limit && !pitLaps.has(`${id}:${l.lap}`) ? l.time : null]),
      };
    });
    return {
      tooltip: { ...tooltipStyle, trigger: "axis", valueFormatter: (v: number | null) => lapTime(v) },
      grid: { left: 56, right: 16, top: 12, bottom: 28 },
      xAxis: { type: "value", min: 1, axisLabel, splitLine },
      yAxis: { type: "value", scale: true, axisLabel: { ...axisLabel, formatter: (v: number) => lapTime(v).slice(0, -1) }, splitLine },
      series,
    };
  }, [data, drivers, focus]);
  return <Chart option={option} height={340} />;
}

function PaceChart({ data, drivers, focus }: { data: SessionData; drivers: Map<string, Driver>; focus: string[] }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const pitLaps = new Set(data.pits.flatMap((p) => [`${p.driverId}:${p.lap}`, `${p.driverId}:${p.lap + 1}`]));
    const rows = data.results
      .map((r) => {
        const times = data.laps
          .filter((l) => l.driverId === r.driverId && l.lap > 1 && l.time != null && !pitLaps.has(`${r.driverId}:${l.lap}`))
          .map((l) => l.time!);
        return { d: drivers.get(r.driverId)!, pace: median(times) };
      })
      .filter((r) => r.pace != null)
      .sort((a, b) => a.pace! - b.pace!);
    const best = rows[0]?.pace ?? 0;
    return {
      tooltip: { ...tooltipStyle, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => `+${v.toFixed(3)}s` },
      grid: { left: 44, right: 24, top: 8, bottom: 24 },
      xAxis: { type: "value", axisLabel: { ...axisLabel, formatter: (v: number) => `+${v.toFixed(1)}` }, splitLine },
      yAxis: { type: "category", inverse: true, data: rows.map((r) => r.d.code), axisLabel: { ...axisLabel, color: "#c9cddb" } },
      series: [
        {
          type: "bar",
          data: rows.map((r) => ({
            value: Number((r.pace! - best).toFixed(3)),
            itemStyle: { color: r.d.color, opacity: focus.includes(r.d.id) ? 1 : 0.35, borderRadius: [0, 6, 6, 0] },
          })),
          barWidth: "62%",
        },
      ],
    };
  }, [data, drivers, focus]);
  return <Chart option={option} height={340} />;
}

function GapChart({ data, drivers, focus }: { data: SessionData; drivers: Map<string, Driver>; focus: string[] }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const gaps = cumulativeGaps(data);
    return {
      tooltip: { ...tooltipStyle, trigger: "axis", valueFormatter: (v: number) => `+${v.toFixed(1)}s` },
      grid: { left: 52, right: 16, top: 12, bottom: 28 },
      xAxis: { type: "value", min: 1, axisLabel, splitLine },
      yAxis: { type: "value", inverse: true, axisLabel: { ...axisLabel, formatter: (v: number) => `+${v}s` }, splitLine },
      series: focus.map((id) => {
        const d = drivers.get(id)!;
        return { name: d.code, type: "line", showSymbol: false, smooth: 0.2, lineStyle: { width: 2, color: d.color, type: lineType(data, d) }, itemStyle: { color: d.color }, data: gaps.get(id) ?? [] };
      }),
    };
  }, [data, drivers, focus]);
  return <Chart option={option} height={320} />;
}

function PitChart({ data, drivers, focus }: { data: SessionData; drivers: Map<string, Driver>; focus: string[] }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const order = data.results.map((r) => r.driverId);
    const total = Math.max(...data.laps.map((l) => l.lap));
    return {
      tooltip: {
        ...tooltipStyle,
        formatter: (p: { data: { value: [number, number, number | null] } }) => {
          const [lap, idx, duration] = p.data.value;
          const d = drivers.get(order[idx]);
          return `<b>${d?.code}</b> lap ${lap}<br/>${duration == null ? "" : `${duration.toFixed(1)}s in the pits`}`;
        },
      },
      grid: { left: 44, right: 16, top: 8, bottom: 24 },
      xAxis: { type: "value", min: 0, max: total, axisLabel, splitLine },
      yAxis: { type: "category", inverse: true, data: order.map((id) => drivers.get(id)!.code), axisLabel: { ...axisLabel, color: "#c9cddb" } },
      series: [
        {
          type: "scatter",
          symbolSize: 11,
          data: data.pits.map((p) => {
            const d = drivers.get(p.driverId)!;
            return { value: [p.lap, order.indexOf(p.driverId), p.duration], itemStyle: { color: d.color, opacity: focus.includes(d.id) ? 1 : 0.4 } };
          }),
        },
      ],
    };
  }, [data, drivers, focus]);
  return <Chart option={option} height={320} />;
}

function QualiChart({ data, drivers }: { data: SessionData; drivers: Map<string, Driver> }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const rows = data.qualifying
      .map((q) => ({ d: drivers.get(q.driverId)!, best: q.q3 ?? q.q2 ?? q.q1 }))
      .filter((r) => r.d && r.best != null)
      .sort((a, b) => a.best! - b.best!);
    const pole = rows[0]?.best ?? 0;
    return {
      tooltip: { ...tooltipStyle, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => `+${v.toFixed(3)}s` },
      grid: { left: 44, right: 24, top: 8, bottom: 24 },
      xAxis: { type: "value", axisLabel: { ...axisLabel, formatter: (v: number) => `+${v.toFixed(1)}` }, splitLine },
      yAxis: { type: "category", inverse: true, data: rows.map((r) => r.d.code), axisLabel: { ...axisLabel, color: "#c9cddb" } },
      series: [{ type: "bar", barWidth: "62%", data: rows.map((r) => ({ value: Number((r.best! - pole).toFixed(3)), itemStyle: { color: r.d.color, borderRadius: [0, 6, 6, 0] } })) }],
    };
  }, [data, drivers]);
  return <Chart option={option} height={420} />;
}

function GridFinish({ data, drivers }: { data: SessionData; drivers: Map<string, Driver> }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const rows = data.results.filter((r) => r.grid && r.position);
    return {
      tooltip: { ...tooltipStyle, formatter: (p: { data: { code: string; value: [number, number] } }) => `${p.data.code}<br/>Grid ${p.data.value[0]} → Finish ${p.data.value[1]}` },
      grid: { left: 40, right: 16, top: 12, bottom: 36 },
      xAxis: { type: "value", min: 1, max: data.results.length, name: "Grid", nameLocation: "middle", nameGap: 22, nameTextStyle: { color: "#8d93a7" }, axisLabel, splitLine },
      yAxis: { type: "value", min: 1, max: data.results.length, inverse: true, axisLabel, splitLine },
      series: [
        {
          type: "scatter",
          symbolSize: 14,
          data: rows.map((r) => ({ code: drivers.get(r.driverId)!.code, value: [r.grid, r.position], itemStyle: { color: drivers.get(r.driverId)!.color } })),
          markLine: { silent: true, symbol: "none", lineStyle: { color: "rgba(255,255,255,.25)", type: "dashed" }, data: [[{ coord: [1, 1] }, { coord: [data.results.length, data.results.length] }]] },
        },
      ],
    };
  }, [data, drivers]);
  return <Chart option={option} height={420} />;
}

function QualiTable({ data, drivers }: { data: SessionData; drivers: Map<string, Driver> }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pos</th>
            <th>Driver</th>
            <th>Q1</th>
            <th>Q2</th>
            <th>Q3</th>
          </tr>
        </thead>
        <tbody>
          {data.qualifying.map((q) => {
            const d = drivers.get(q.driverId);
            if (!d) return null;
            return (
              <tr key={q.driverId}>
                <td className="num">{q.position}</td>
                <td>
                  <span className="driver-cell" style={{ "--team": d.color } as CSSProperties}>
                    <span className="team-stripe" />
                    <strong>{d.code}</strong>
                    <span className="muted hide-sm">{d.familyName}</span>
                  </span>
                </td>
                <td className="num">{lapTime(q.q1)}</td>
                <td className="num">{lapTime(q.q2)}</td>
                <td className="num">{lapTime(q.q3)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SprintTable({ data, drivers }: { data: SessionData; drivers: Map<string, Driver> }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pos</th>
            <th>Driver</th>
            <th className="num">Grid</th>
            <th className="num">Pts</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {data.sprint.map((s) => {
            const d = drivers.get(s.driverId);
            return (
              <tr key={s.driverId} style={{ "--team": d?.color } as CSSProperties}>
                <td>{s.position ?? "—"}</td>
                <td>
                  <Link className="driver-cell link" to={`/drivers/${s.driverId}`}>
                    <span className="team-stripe" />
                    {d ? `${d.givenName} ${d.familyName}` : s.driverId}
                  </Link>
                </td>
                <td className="num">{s.grid || "—"}</td>
                <td className="num">{s.points}</td>
                <td className={`status ${statusKind(s.status)}`}>{s.status}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function RacesPage() {
  const dataset = useDataset();
  const [params, setParams] = useSearchParams();
  const seasons = dataset.index.seasons?.length ? dataset.index.seasons : [...new Set(dataset.races.map((r) => r.event.year))];
  const requested = Number(params.get("season"));
  const year = seasons.includes(requested) ? requested : seasons[seasons.length - 1];
  const races = seasonRaces(dataset, year);
  const winners = new Set(races.map((r) => r.results[0]?.driverId).filter(Boolean));

  return (
    <main>
      <section className="page-head">
        <div>
          <div className="eyebrow">Races · {year}</div>
          <h1>Race calendar</h1>
          <p className="hero-sub">
            {races.length} grands prix · {winners.size} different winners. Open a race for lap-by-lap analysis.
          </p>
        </div>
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
      </section>
      <div className="calendar">
        {races.map((race) => {
          const { winner, pole } = raceSummary(race);
          const winnerDriver = driverOf(race, winner?.driverId);
          const poleDriver = driverOf(race, pole?.driverId);
          return (
            <Link
              key={race.id}
              className="race-card"
              to={`/races/${race.id}`}
              style={{ "--team": winnerDriver?.color ?? "var(--accent)" } as CSSProperties}
            >
              <div className="race-card-top">
                <span className="round-badge">R{race.event.round}</span>
                <span className="muted">{formatDate(race.event.date)}</span>
                {race.sprint?.length > 0 && <span className="sprint-badge">Sprint</span>}
              </div>
              <h2>{race.event.name}</h2>
              <p className="muted race-place">{race.event.location}, {race.event.country}</p>
              <div className="race-winner">
                <span className="race-winner-code">{winnerDriver?.code ?? "—"}</span>
                <span>
                  <strong>{winnerDriver ? `${winnerDriver.givenName} ${winnerDriver.familyName}` : "—"}</strong>
                  <span className="muted block">{winnerDriver?.team}</span>
                </span>
              </div>
              <ol className="mini-podium">
                {race.results.slice(0, 3).map((r, i) => {
                  const d = driverOf(race, r.driverId);
                  return (
                    <li key={r.driverId} style={{ "--team": d?.color } as CSSProperties}>
                      <span className="mini-pos">{i + 1}</span>
                      <span className="team-stripe" />
                      {d?.familyName ?? r.driverId}
                    </li>
                  );
                })}
              </ol>
              <div className="race-foot muted">Pole · {poleDriver?.familyName ?? "—"}</div>
            </Link>
          );
        })}
      </div>
    </main>
  );
}

function ComingLater() {
  const items = [
    ["Tyre strategy", "Compounds and stint lengths"],
    ["Weather", "Track and air temperature, wind, rain"],
    ["Telemetry", "Speed, throttle, brake and gear per lap"],
  ];
  return (
    <section className="later">
      {items.map(([title, detail]) => (
        <div key={title} className="later-card">
          <span className="later-badge">Needs F1TV</span>
          <h3>{title}</h3>
          <p>{detail}</p>
        </div>
      ))}
    </section>
  );
}
