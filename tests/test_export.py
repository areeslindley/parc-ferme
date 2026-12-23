"""Checks for the JSON exported to the web dashboard.

These tests read the committed export files and do not need network access.
"""

from __future__ import annotations

import json

from export_session import DATA_DIR


def test_index_default_is_las_vegas() -> None:
    index = json.loads((DATA_DIR / "index.json").read_text())
    assert index["default"] == "2025-22-las-vegas"
    assert any(entry["id"] == index["default"] for entry in index["sessions"])


def test_las_vegas_export_has_race_data() -> None:
    payload = json.loads((DATA_DIR / "2025-22-las-vegas.json").read_text())
    assert payload["results"]
    assert payload["qualifying"]
    assert payload["laps"]
    assert payload["pits"]
    winner, second = payload["results"][0], payload["results"][1]
    assert winner["raceTime"] > 0
    assert 0 < second["gap"] < 120


def _races(year: int) -> list[dict]:
    return [json.loads(path.read_text()) for path in sorted(DATA_DIR.glob(f"{year}-*.json"))]


def test_index_lists_exported_seasons() -> None:
    index = json.loads((DATA_DIR / "index.json").read_text())
    assert 2025 in index["seasons"]
    assert all(entry["id"] != "drivers" for entry in index["sessions"])


def test_season_standings_follow_each_round() -> None:
    season = json.loads((DATA_DIR / "seasons" / "2025.json").read_text())
    races = _races(2025)
    assert season["year"] == 2025
    assert [r["round"] for r in season["rounds"]] == [race["event"]["round"] for race in races]
    assert [r["raceId"] for r in season["rounds"]] == [race["id"] for race in races]
    for round_ in season["rounds"]:
        assert round_["drivers"][0]["position"] == 1
        assert round_["constructors"][0]["position"] == 1
        points = [d["points"] for d in round_["drivers"]]
        assert points == sorted(points, reverse=True)
    final = season["rounds"][-1]
    assert final["drivers"][0]["driverId"] == "norris"
    assert final["constructors"][0]["teamId"] == "mclaren"
    assert all(c["color"].startswith("#") for c in final["constructors"])


def test_driver_profiles_cover_every_race_driver() -> None:
    profiles = {d["id"]: d for d in json.loads((DATA_DIR / "drivers.json").read_text())["drivers"]}
    for race in _races(2025):
        for driver in race["drivers"]:
            profile = profiles[driver["id"]]
            assert profile["givenName"] and profile["familyName"]
            assert profile["nationality"]
            assert profile["dateOfBirth"]
            assert 2025 in profile["seasons"]
            assert any(t["teamId"] == driver["teamId"] and t["year"] == 2025 for t in profile["teams"])


def test_sprint_results_on_sprint_weekends() -> None:
    races = _races(2025)
    assert all("sprint" in race for race in races)
    sprints = [race for race in races if race["sprint"]]
    assert len(sprints) == 6
    shanghai = json.loads((DATA_DIR / "2025-02-shanghai.json").read_text())
    assert shanghai["sprint"][0]["driverId"] == "hamilton"
    assert shanghai["sprint"][0]["position"] == 1
    assert shanghai["sprint"][0]["points"] == 8


def test_standings_include_sprint_points() -> None:
    season = json.loads((DATA_DIR / "seasons" / "2025.json").read_text())
    races = _races(2025)
    final = {d["driverId"]: d["points"] for d in season["rounds"][-1]["drivers"]}
    totals: dict[str, float] = {}
    for race in races:
        for row in race["results"] + race["sprint"]:
            totals[row["driverId"]] = totals.get(row["driverId"], 0) + row["points"]
    for driver_id, points in final.items():
        assert points == totals.get(driver_id, 0)
