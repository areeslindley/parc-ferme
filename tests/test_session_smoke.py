"""Smoke test for loading one FastF1 session.

Needs network access on the first run, when FastF1 downloads session data.
Later runs can reuse the local cache in ./cache.

Without F1TV credentials, results, lap times, and pit stops come from
FastF1's Jolpica-F1 interface. session.laps, weather, and telemetry are
checked only when those tables actually loaded.
"""

from __future__ import annotations

import pandas as pd
import pytest

from explore_session import (
    DEFAULT_EVENT,
    DEFAULT_SESSION,
    DEFAULT_YEAR,
    configure_cache,
    f1_auth_configured,
    load_session,
)


@pytest.fixture(scope="module")
def data():
    configure_cache()
    return load_session(DEFAULT_YEAR, DEFAULT_EVENT, DEFAULT_SESSION)


@pytest.mark.network
def test_results_are_non_empty(data) -> None:
    assert isinstance(data.results, pd.DataFrame)
    assert not data.results.empty
    assert {"Position", "Abbreviation", "TeamName", "Points", "Status"} <= set(data.results.columns)


@pytest.mark.network
def test_laps_weather_and_telemetry(data) -> None:
    if f1_auth_configured():
        for frame in (data.laps, data.weather, data.telemetry):
            assert isinstance(frame, pd.DataFrame)
            assert not frame.empty
    else:
        for frame in (data.jolpica_laps, data.jolpica_pits):
            assert isinstance(frame, pd.DataFrame)
            assert not frame.empty
        assert data.laps is None
        assert data.weather is None
        assert data.telemetry is None
