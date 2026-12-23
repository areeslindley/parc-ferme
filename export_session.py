"""Export race sessions as JSON for the web dashboard.

Uses only FastF1's Jolpica-F1 interface, so no F1TV account is needed.
Team colours come from the constants bundled with FastF1.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import unicodedata
from importlib.resources import files
from pathlib import Path

import fastf1
import pandas as pd

from fastf1.ergast import Ergast

from explore_session import (
    DEFAULT_EVENT,
    DEFAULT_YEAR,
    JOLPICA_PAGE_SIZE,
    _pages_to_frame,
    _retry,
    configure_cache,
    load_jolpica_lap_times,
    load_jolpica_pit_stops,
    load_jolpica_results,
)

DATA_DIR = Path(__file__).resolve().parent / "web" / "public" / "data"
FALLBACK_COLOR = "#8a8f98"

# Jolpica constructor ids mapped onto FastF1's bundled team names.
TEAM_KEYS = {
    "alpine": "alpine",
    "aston_martin": "aston martin",
    "ferrari": "ferrari",
    "haas": "haas",
    "mclaren": "mclaren",
    "mercedes": "mercedes",
    "rb": "racing bulls",
    "red_bull": "red bull",
    "sauber": "kick sauber",
    "williams": "williams",
}


def _team_colors(year: int) -> dict[str, str]:
    constants = json.loads(files("fastf1.plotting").joinpath("constants.json").read_text())
    season = constants.get(str(year), {}).get("teams", {})
    colors = {}
    for constructor_id, key in TEAM_KEYS.items():
        team = season.get(key)
        if team:
            colors[constructor_id] = team["colors"].get("official") or team["colors"]["fastf1"]
    return colors


def _seconds(value) -> float | None:
    if value is None or pd.isna(value):
        return None
    if isinstance(value, pd.Timedelta):
        return round(value.total_seconds(), 3)
    number = float(value)
    return None if math.isnan(number) else round(number, 3)


def _int(value) -> int | None:
    if value is None or pd.isna(value):
        return None
    return int(value)


def _slug(text: str) -> str:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")


def export_race(year: int, event: pd.Series, colors: dict[str, str]) -> dict | None:
    round_number = int(event["RoundNumber"])
    results = load_jolpica_results(year, round_number, "Race")
    if results.empty:
        return None
    qualifying = load_jolpica_results(year, round_number, "Qualifying")
    laps = load_jolpica_lap_times(year, round_number)
    pits = load_jolpica_pit_stops(year, round_number)
    sprint_rows = export_sprint(year, event)

    drivers = []
    for row in results.itertuples(index=False):
        drivers.append(
            {
                "id": row.driverId,
                "code": row.Abbreviation,
                "number": _int(row.driverNumber),
                "givenName": row.givenName,
                "familyName": row.familyName,
                "nationality": row.driverNationality,
                "teamId": row.constructorId,
                "team": row.TeamName,
                "color": colors.get(row.constructorId, FALLBACK_COLOR),
            }
        )

    result_rows = []
    for index, row in enumerate(results.itertuples(index=False)):
        # Jolpica stores the winner's race time and everyone else's gap in
        # the same column.
        total = _seconds(row.totalRaceTime)
        result_rows.append(
            {
                "driverId": row.driverId,
                "position": _int(row.Position),
                "positionText": str(row.positionText),
                "grid": _int(row.GridPosition),
                "points": float(row.Points),
                "laps": _int(row.Laps),
                "status": str(row.Status),
                "raceTime": total if index == 0 else None,
                "gap": 0.0 if index == 0 else total,
                "fastestLap": _seconds(row.fastestLapTime),
                "fastestLapNumber": _int(row.fastestLapNumber),
            }
        )

    quali_rows = []
    for row in qualifying.itertuples(index=False):
        quali_rows.append(
            {
                "driverId": row.driverId,
                "position": _int(row.Position),
                "q1": _seconds(row.Q1),
                "q2": _seconds(row.Q2),
                "q3": _seconds(row.Q3),
            }
        )

    lap_rows = [
        {
            "driverId": row.driverId,
            "lap": int(row.number),
            "position": int(row.position),
            "time": _seconds(row.time),
        }
        for row in laps.itertuples(index=False)
    ]
    pit_rows = [
        {
            "driverId": row.driverId,
            "stop": int(row.stop),
            "lap": int(row.lap),
            "duration": _seconds(row.duration),
        }
        for row in pits.itertuples(index=False)
    ]

    return {
        "id": f"{year}-{round_number:02d}-{_slug(event['Location'])}",
        "event": {
            "year": year,
            "round": round_number,
            "name": str(event["EventName"]),
            "officialName": str(event["OfficialEventName"]),
            "location": str(event["Location"]),
            "country": str(event["Country"]),
            "date": pd.Timestamp(event["EventDate"]).strftime("%Y-%m-%d"),
            "format": str(event["EventFormat"]),
        },
        "drivers": drivers,
        "results": result_rows,
        "qualifying": quali_rows,
        "sprint": sprint_rows,
        "laps": lap_rows,
        "pits": pit_rows,
        "availability": {"sectors": False, "tyres": False, "weather": False, "telemetry": False},
    }


def export_sprint(year: int, event: pd.Series) -> list[dict]:
    sessions = [str(event.get(f"Session{i}", "")) for i in range(1, 6)]
    if "Sprint" not in sessions:
        return []
    sprint = load_jolpica_results(year, int(event["RoundNumber"]), "Sprint")
    return [
        {
            "driverId": row.driverId,
            "position": _int(row.Position),
            "grid": _int(row.GridPosition),
            "points": float(row.Points),
            "status": str(row.Status),
        }
        for row in sprint.itertuples(index=False)
    ]


def _race_files(year: int) -> list[Path]:
    return sorted(DATA_DIR.glob(f"{year}-*.json"))


def add_missing_sprints(year: int) -> None:
    """Add sprint results to race exports written before sprints were included."""
    schedule = fastf1.get_event_schedule(year, include_testing=False)
    by_round = {int(event["RoundNumber"]): event for _, event in schedule.iterrows()}
    for path in _race_files(year):
        payload = json.loads(path.read_text())
        if "sprint" in payload:
            continue
        payload["sprint"] = export_sprint(year, by_round[payload["event"]["round"]])
        path.write_text(json.dumps(payload, separators=(",", ":")))
        print(f"added sprint to {path.name}: {len(payload['sprint'])} rows")


def export_standings(year: int) -> None:
    ergast = Ergast(limit=JOLPICA_PAGE_SIZE)
    colors = _team_colors(year)
    rounds = []
    for path in _race_files(year):
        payload = json.loads(path.read_text())
        round_number = payload["event"]["round"]
        driver_standings = _pages_to_frame(_retry(lambda: ergast.get_driver_standings(season=year, round=round_number)))
        team_standings = _pages_to_frame(_retry(lambda: ergast.get_constructor_standings(season=year, round=round_number)))
        rounds.append(
            {
                "round": round_number,
                "raceId": payload["id"],
                "drivers": [
                    {
                        "driverId": row.driverId,
                        "position": _int(row.position),
                        "points": float(row.points),
                        "wins": _int(row.wins),
                    }
                    for row in driver_standings.itertuples(index=False)
                ],
                "constructors": [
                    {
                        "teamId": row.constructorId,
                        "team": str(row.constructorName),
                        "position": _int(row.position),
                        "points": float(row.points),
                        "wins": _int(row.wins),
                        "color": colors.get(row.constructorId, FALLBACK_COLOR),
                    }
                    for row in team_standings.itertuples(index=False)
                ],
            }
        )
    season_dir = DATA_DIR / "seasons"
    season_dir.mkdir(parents=True, exist_ok=True)
    (season_dir / f"{year}.json").write_text(json.dumps({"year": year, "rounds": rounds}, separators=(",", ":")))
    print(f"wrote seasons/{year}.json: {len(rounds)} rounds")


def export_drivers() -> None:
    ergast = Ergast(limit=JOLPICA_PAGE_SIZE)
    profiles: dict[str, dict] = {}
    years = sorted({int(path.name[:4]) for path in DATA_DIR.glob("[0-9][0-9][0-9][0-9]-*.json")})
    for year in years:
        info = _retry(lambda: ergast.get_driver_info(season=year))
        info_by_id = {row.driverId: row for row in info.itertuples(index=False)}
        for path in _race_files(year):
            payload = json.loads(path.read_text())
            for driver in payload["drivers"]:
                profile = profiles.get(driver["id"])
                if profile is None:
                    row = info_by_id.get(driver["id"])
                    dob = getattr(row, "dateOfBirth", None) if row is not None else None
                    profile = {
                        "id": driver["id"],
                        "code": driver["code"],
                        "number": driver["number"],
                        "givenName": driver["givenName"],
                        "familyName": driver["familyName"],
                        "nationality": driver["nationality"],
                        "dateOfBirth": pd.Timestamp(dob).strftime("%Y-%m-%d") if dob is not None and not pd.isna(dob) else None,
                        "seasons": [],
                        "teams": [],
                    }
                    profiles[driver["id"]] = profile
                if year not in profile["seasons"]:
                    profile["seasons"].append(year)
                team = {"year": year, "teamId": driver["teamId"], "team": driver["team"], "color": driver["color"]}
                if team not in profile["teams"]:
                    profile["teams"].append(team)
    ordered = sorted(profiles.values(), key=lambda p: (p["familyName"], p["givenName"]))
    (DATA_DIR / "drivers.json").write_text(json.dumps({"drivers": ordered}, separators=(",", ":")))
    print(f"wrote drivers.json: {len(ordered)} drivers")


def export_season(year: int, events: list[str] | None = None) -> list[dict]:
    schedule = fastf1.get_event_schedule(year, include_testing=False)
    colors = _team_colors(year)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    index = []
    for _, event in schedule.iterrows():
        if events and not any(
            name.lower() in str(event["EventName"]).lower()
            or name.lower() in str(event["Location"]).lower()
            for name in events
        ):
            continue
        existing = DATA_DIR / f"{year}-{int(event['RoundNumber']):02d}-{_slug(event['Location'])}.json"
        if existing.exists() and not events:
            print(f"keep {existing.name}")
            continue
        payload = export_race(year, event, colors)
        if payload is None:
            print(f"skip {year} round {event['RoundNumber']} {event['EventName']}: no results")
            continue
        path = DATA_DIR / f"{payload['id']}.json"
        path.write_text(json.dumps(payload, separators=(",", ":")))
        print(f"wrote {path.name}: {len(payload['results'])} results, {len(payload['laps'])} laps")
        index.append({"id": payload["id"], **payload["event"]})
    return index


def write_index() -> None:
    entries = []
    for path in sorted(DATA_DIR.glob("*.json")):
        if path.name in ("index.json", "drivers.json"):
            continue
        payload = json.loads(path.read_text())
        entries.append({"id": payload["id"], **payload["event"]})
    default = next(
        (entry["id"] for entry in entries if entry["year"] == DEFAULT_YEAR and DEFAULT_EVENT.lower() in entry["location"].lower()),
        entries[-1]["id"] if entries else None,
    )
    seasons = sorted(int(path.stem) for path in (DATA_DIR / "seasons").glob("*.json")) if (DATA_DIR / "seasons").exists() else []
    (DATA_DIR / "index.json").write_text(json.dumps({"default": default, "seasons": seasons, "sessions": entries}, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description="Export FastF1 race data for the web dashboard.")
    parser.add_argument("--year", type=int, default=DEFAULT_YEAR)
    parser.add_argument("--event", action="append", help="Event or location filter; repeatable. Default: whole season.")
    args = parser.parse_args()

    configure_cache()
    export_season(args.year, args.event)
    add_missing_sprints(args.year)
    export_standings(args.year)
    export_drivers()
    write_index()


if __name__ == "__main__":
    main()
