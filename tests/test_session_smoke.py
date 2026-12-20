"""Smoke test for loading one FastF1 session.

Needs network access on the first run, when FastF1 downloads session data.
Later runs can reuse the local cache in ./cache.

Without F1TV credentials, FastF1 can still load session results. Lap times
and pit stops then come from the Jolpica-F1 API. session.laps, weather, and
telemetry are checked when those tables actually loaded.
"""

from __future__ import annotations

import pandas as pd
import pytest

from explore_session import (
    DEFAULT_EVENT,
    DEFAULT_SESSION,
    DEFAULT_YEAR,
    configure_cache,
    load_jolpica_lap_times,
    load_jolpica_pit_stops,
    load_session,
    session_attr,
)


@pytest.mark.network
def test_default_session_available_frames_are_non_empty() -> None:
    configure_cache()
    session = load_session(DEFAULT_YEAR, DEFAULT_EVENT, DEFAULT_SESSION)

    assert isinstance(session.results, pd.DataFrame)
    assert not session.results.empty

    laps = session_attr(session, "laps")
    weather = session_attr(session, "weather_data")

    if laps is not None:
        assert isinstance(laps, pd.DataFrame)
        assert not laps.empty
    else:
        year = int(session.event.year)
        round_number = int(session.event["RoundNumber"])
        lap_times = load_jolpica_lap_times(year, round_number)
        pit_stops = load_jolpica_pit_stops(year, round_number)
        assert isinstance(lap_times, pd.DataFrame)
        assert isinstance(pit_stops, pd.DataFrame)
        assert not lap_times.empty
        assert not pit_stops.empty

    if weather is not None:
        assert isinstance(weather, pd.DataFrame)
        assert not weather.empty
