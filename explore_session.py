"""Load one FastF1 session and print results, laps, weather, and lap telemetry.

Without F1TV credentials, only FastF1's Jolpica-F1 interface is used, which
provides results, lap times, and pit stops. With F1TV credentials, the full
FastF1 session (laps, weather, telemetry) is loaded.
"""

from __future__ import annotations

import argparse
import os
import time
from dataclasses import dataclass
from pathlib import Path

import fastf1
import pandas as pd
import platformdirs
import requests
from fastf1.ergast import Ergast
from fastf1.exceptions import DataNotLoadedError, ErgastError

CACHE_DIR = Path(__file__).resolve().parent / "cache"
DEFAULT_YEAR = 2025
DEFAULT_EVENT = "Las Vegas"
DEFAULT_SESSION = "R"
JOLPICA_PAGE_SIZE = 100

F1TV_NOTE = (
    "Needs an F1TV Access/Pro/Premium subscription. Set F1_USERNAME and "
    "F1_PASSWORD in the environment to enable it."
)


@dataclass
class SessionData:
    """Everything this script loads for one session.

    ``laps``, ``weather`` and ``telemetry`` are only filled when the full
    FastF1 session was loaded. ``jolpica_laps`` and ``jolpica_pits`` are the
    fallback lap data used without F1TV credentials.
    """

    session: fastf1.core.Session
    results: pd.DataFrame
    laps: pd.DataFrame | None = None
    weather: pd.DataFrame | None = None
    telemetry: pd.DataFrame | None = None
    telemetry_lap: fastf1.core.Lap | None = None
    jolpica_laps: pd.DataFrame | None = None
    jolpica_pits: pd.DataFrame | None = None


def configure_cache(cache_dir: Path = CACHE_DIR) -> Path:
    """Point FastF1 at a project-local cache directory.

    FastF1 enables caching by default. The cache directory must already exist
    before Cache.configure() is called.
    """
    cache_dir.mkdir(parents=True, exist_ok=True)
    fastf1.Cache.configure(cache_dir=str(cache_dir))
    return cache_dir


def session_attr(session: fastf1.core.Session, name: str):
    """Return a session attribute, or None if Session.load() could not fill it."""
    try:
        return getattr(session, name)
    except DataNotLoadedError:
        return None


def f1_auth_configured() -> bool:
    """True when FastF1 can sign in or reuse a stored F1TV token."""
    if os.environ.get("F1_USERNAME") and os.environ.get("F1_PASSWORD"):
        return True
    token_path = Path(platformdirs.user_data_dir("fastf1")) / "f1auth_token.json"
    return token_path.exists()


def _retry(call, attempts: int = 6):
    """Call a Jolpica-F1 request, backing off when the API rate-limits it."""
    delay = 2.0
    for attempt in range(attempts):
        try:
            return call()
        except (ErgastError, requests.RequestException):
            if attempt == attempts - 1:
                raise
            time.sleep(delay)
            delay = min(delay * 2, 30)


def _pages_to_frame(response) -> pd.DataFrame:
    frames: list[pd.DataFrame] = []
    page = response
    collected = 0
    while True:
        content = page.content
        page_frames = content if isinstance(content, list) else [content]
        frames.extend(page_frames)
        collected += sum(len(frame) for frame in page_frames)
        if collected >= page.total_results:
            break
        try:
            page = _retry(page.get_next_result_page)
        except ValueError:
            break
    if not frames:
        return pd.DataFrame()
    return pd.concat(frames, ignore_index=True)


def load_jolpica_results(year: int, round_number: int, session_name: str) -> pd.DataFrame:
    """Load results from Jolpica-F1, renamed to FastF1's session.results columns."""
    ergast = Ergast(limit=JOLPICA_PAGE_SIZE)
    fetchers = {
        "Race": ergast.get_race_results,
        "Sprint": ergast.get_sprint_results,
        "Qualifying": ergast.get_qualifying_results,
    }
    fetch = fetchers.get(session_name)
    if fetch is None:
        return pd.DataFrame()
    raw = _pages_to_frame(_retry(lambda: fetch(season=year, round=round_number)))
    if raw.empty:
        return raw
    raw = raw.rename(
        columns={
            "position": "Position",
            "driverCode": "Abbreviation",
            "constructorName": "TeamName",
            "points": "Points",
            "status": "Status",
            "grid": "GridPosition",
            "laps": "Laps",
        }
    )
    return raw.sort_values("Position").reset_index(drop=True)


def load_jolpica_lap_times(year: int, round_number: int) -> pd.DataFrame:
    ergast = Ergast(limit=JOLPICA_PAGE_SIZE)
    return _pages_to_frame(_retry(lambda: ergast.get_lap_times(season=year, round=round_number)))


def load_jolpica_pit_stops(year: int, round_number: int) -> pd.DataFrame:
    ergast = Ergast(limit=JOLPICA_PAGE_SIZE)
    return _pages_to_frame(_retry(lambda: ergast.get_pit_stops(season=year, round=round_number)))


def pick_winner_fastest_lap(session: fastf1.core.Session) -> fastf1.core.Lap | None:
    winner = session.results.iloc[0]["Abbreviation"]
    return session.laps.pick_drivers(winner).pick_fastest()


def load_session(year: int, event: str, session_type: str) -> SessionData:
    session = fastf1.get_session(year, event, session_type)
    round_number = int(session.event["RoundNumber"])

    if not f1_auth_configured():
        # Session.load() always contacts the F1 live timing API, which needs
        # F1TV and would otherwise prompt for an F1 account login.
        results = load_jolpica_results(year, round_number, session.name)
        data = SessionData(session=session, results=results)
        if session.name == "Race":
            data.jolpica_laps = load_jolpica_lap_times(year, round_number)
            data.jolpica_pits = load_jolpica_pit_stops(year, round_number)
        return data

    session.load()
    results = session_attr(session, "results")
    if results is None or results.empty:
        raise SystemExit("FastF1 did not load session results.")
    data = SessionData(
        session=session,
        results=results,
        laps=session_attr(session, "laps"),
        weather=session_attr(session, "weather_data"),
    )
    if data.laps is not None and not data.laps.empty:
        lap = pick_winner_fastest_lap(session)
        if lap is not None:
            data.telemetry_lap = lap
            data.telemetry = lap.get_telemetry()
    return data


def _print_frame(title: str, frame: pd.DataFrame, columns: list[str] | None = None) -> None:
    print(f"\n{title}")
    print("-" * len(title))
    view = frame.loc[:, columns] if columns else frame
    print(view.to_string(index=False))


def _print_unavailable(name: str, reason: str = F1TV_NOTE) -> None:
    print(f"\n{name}")
    print("-" * len(name))
    print(f"Not loaded. {reason}")


def print_summary(data: SessionData) -> None:
    session = data.session
    print(f"{session.event.year} {session.event['EventName']} — {session.name}")

    if data.results.empty:
        _print_unavailable(
            "Results",
            f"Jolpica-F1 has no results for a {session.name} session. {F1TV_NOTE}",
        )
    else:
        result_cols = ["Position", "Abbreviation", "TeamName", "Points", "Status", "Q3"]
        available = [col for col in result_cols if col in data.results.columns]
        _print_frame("Results (top 10)", data.results.head(10), available)

    if data.laps is not None and not data.laps.empty:
        driver_count = data.laps["Driver"].nunique()
        print(f"\nLaps: {len(data.laps)} rows, {driver_count} drivers")
        print(f"Lap columns: {list(data.laps.columns)}")
    elif data.jolpica_laps is not None and not data.jolpica_laps.empty:
        lap_times = data.jolpica_laps
        print(
            f"\nJolpica lap times: {len(lap_times)} rows, "
            f"{lap_times['driverId'].nunique()} drivers, "
            f"{lap_times['number'].nunique()} laps"
        )
        print(f"Lap-time columns: {list(lap_times.columns)}")
        _print_frame("Lap times (first 8 rows)", lap_times.head(8))
        if data.jolpica_pits is not None and not data.jolpica_pits.empty:
            _print_frame("Pit stops (first 8 rows)", data.jolpica_pits.head(8))
        _print_unavailable("FastF1 session.laps (sector times, compounds, tyre life)")
    else:
        _print_unavailable("Laps")

    if data.weather is not None and not data.weather.empty:
        _print_frame(
            "Weather data (first 5 samples; sampled over time, not one row per lap)",
            data.weather.head(5),
        )
    else:
        _print_unavailable("Weather data")

    if data.telemetry is None or data.telemetry.empty:
        _print_unavailable("Lap telemetry")
        return

    lap = data.telemetry_lap
    telemetry = data.telemetry
    print(
        f"\nTelemetry for {lap['Driver']} fastest lap "
        f"(lap {int(lap['LapNumber'])}, {lap['LapTime']})"
    )
    print(f"Telemetry columns: {list(telemetry.columns)}")
    preview_cols = [
        col
        for col in ["Time", "Speed", "RPM", "nGear", "Throttle", "Brake", "X", "Y"]
        if col in telemetry.columns
    ]
    print(telemetry.loc[:, preview_cols].head(8).to_string(index=False))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Load a FastF1 session and print a short Pandas summary."
    )
    parser.add_argument("--year", type=int, default=DEFAULT_YEAR)
    parser.add_argument("--event", default=DEFAULT_EVENT, help="Event name, country, location, or round")
    parser.add_argument(
        "--session",
        default=DEFAULT_SESSION,
        help="Session identifier such as R, Race, Q, FP1",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    cache_dir = configure_cache()
    print(f"Cache directory: {cache_dir}")
    if not f1_auth_configured():
        print("F1TV credentials not set; using Jolpica-F1 data only.")
    data = load_session(args.year, args.event, args.session)
    print_summary(data)


if __name__ == "__main__":
    main()
