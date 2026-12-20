"""Load one FastF1 session and print results, laps, weather, and lap telemetry."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

import fastf1
import pandas as pd
import platformdirs
from fastf1.ergast import Ergast
from fastf1.exceptions import DataNotLoadedError

CACHE_DIR = Path(__file__).resolve().parent / "cache"
DEFAULT_YEAR = 2025
DEFAULT_EVENT = "Las Vegas"
DEFAULT_SESSION = "R"
JOLPICA_PAGE_SIZE = 100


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


def load_session(year: int, event: str, session_type: str) -> fastf1.core.Session:
    session = fastf1.get_session(year, event, session_type)
    if f1_auth_configured():
        session.load()
    else:
        # Timing, weather, and telemetry currently need F1TV. Results still load.
        session.load(laps=False, telemetry=False, weather=False, messages=False)
    results = session_attr(session, "results")
    if results is None or results.empty:
        raise SystemExit("FastF1 did not load session results.")
    return session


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
            page = page.get_next_result_page()
        except ValueError:
            break
    if not frames:
        return pd.DataFrame()
    return pd.concat(frames, ignore_index=True)


def load_jolpica_lap_times(year: int, round_number: int) -> pd.DataFrame:
    ergast = Ergast(limit=JOLPICA_PAGE_SIZE)
    return _pages_to_frame(ergast.get_lap_times(season=year, round=round_number))


def load_jolpica_pit_stops(year: int, round_number: int) -> pd.DataFrame:
    ergast = Ergast(limit=JOLPICA_PAGE_SIZE)
    return _pages_to_frame(ergast.get_pit_stops(season=year, round=round_number))


def pick_winner_fastest_lap(session: fastf1.core.Session) -> fastf1.core.Lap | None:
    winner = session.results.iloc[0]["Abbreviation"]
    return session.laps.pick_drivers(winner).pick_fastest()


def _print_frame(title: str, frame: pd.DataFrame, columns: list[str] | None = None) -> None:
    print(f"\n{title}")
    print("-" * len(title))
    view = frame.loc[:, columns] if columns else frame
    print(view.to_string(index=False))


def _print_unavailable(name: str) -> None:
    print(f"\n{name}")
    print("-" * len(name))
    print(
        "Not loaded. Current FastF1 releases need an F1TV Access/Pro/Premium "
        "subscription for this data. Set F1_USERNAME and F1_PASSWORD in the "
        "environment to enable it."
    )


def print_summary(session: fastf1.core.Session) -> None:
    event_name = session.event["EventName"]
    year = int(session.event.year)
    round_number = int(session.event["RoundNumber"])
    print(f"{year} {event_name} — {session.name}")

    result_cols = ["Position", "Abbreviation", "TeamName", "Points", "Status"]
    available_result_cols = [col for col in result_cols if col in session.results.columns]
    _print_frame("Results (top 10)", session.results.head(10), available_result_cols)

    laps = session_attr(session, "laps")
    weather = session_attr(session, "weather_data")

    if laps is not None and not laps.empty:
        driver_count = laps["Driver"].nunique()
        print(f"\nLaps: {len(laps)} rows, {driver_count} drivers")
        print(f"Lap columns: {list(laps.columns)}")
    else:
        lap_times = load_jolpica_lap_times(year, round_number)
        pit_stops = load_jolpica_pit_stops(year, round_number)
        print(
            f"\nJolpica lap times: {len(lap_times)} rows, "
            f"{lap_times['driverId'].nunique()} drivers, "
            f"{lap_times['number'].nunique()} laps"
        )
        print(f"Lap-time columns: {list(lap_times.columns)}")
        _print_frame("Lap times (first 8 rows)", lap_times.head(8))
        _print_frame("Pit stops (first 8 rows)", pit_stops.head(8))
        _print_unavailable("FastF1 session.laps (sector times, compounds, tyre life)")

    if weather is not None and not weather.empty:
        _print_frame(
            "Weather data (first 5 samples; sampled over time, not one row per lap)",
            weather.head(5),
        )
    else:
        _print_unavailable("Weather data")

    if laps is None or laps.empty:
        _print_unavailable("Lap telemetry")
        return

    lap = pick_winner_fastest_lap(session)
    if lap is None:
        print("\nNo fastest lap found for the race winner.")
        return

    telemetry = lap.get_telemetry()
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
    session = load_session(args.year, args.event, args.session)
    print_summary(session)


if __name__ == "__main__":
    main()
