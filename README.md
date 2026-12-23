# Parc Fermé

Parc Fermé is an F1 data visualisation web app, published at [https://areeslindley.github.io/parc-ferme/](https://areeslindley.github.io/parc-ferme/).

Small Python project for exploring Formula 1 sessions with [FastF1](https://docs.fastf1.dev) and Pandas.

FastF1 is unofficial and is not associated with the Formula 1 companies.

## Setup

Requires Python 3.10 or newer.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Current FastF1 releases need an active F1TV Access/Pro/Premium subscription for timing, weather, and telemetry. Without those credentials, the script does not contact the F1 live timing API and does not ask for a login. It uses FastF1's Jolpica-F1 interface instead, which provides:

- race, sprint, and qualifying results
- lap times and pit stops for races

To enable the full session tables later, set credentials in the environment. Do not put them in this repository:

```bash
export F1_USERNAME="your F1 account email"
export F1_PASSWORD="your F1 account password"
```

Details: [F1TV Account Authentication](https://docs.fastf1.dev/api_reference/accounts_auth.html).

## Run

From the `f1-data/` directory, with the virtual environment activated:

```bash
cd f1-data
source .venv/bin/activate
python explore_session.py
```

Defaults load the **2025 Las Vegas Grand Prix race**. Override with:

```bash
python explore_session.py --year 2025 --event "Las Vegas" --session R
```

The script prints session results, then either FastF1 laps / weather / telemetry or the Jolpica lap-time and pit-stop tables that are available without F1TV.

## Web app

`export_session.py` writes race data, sprint results, season standings and driver profiles to `web/public/data/`, and the React app in `web/` visualises it.

```bash
python export_session.py            # export the 2025 season
python export_session.py --event "Las Vegas"
cd web
npm install
npm run dev
```

Open the local address Vite prints. The home page leads to three sections:

- **Races** (`#/races`): the season calendar and a race dashboard with results, positions through the race, lap times, pit stops and qualifying.
- **Drivers** (`#/drivers`): driver profiles, teammate head-to-heads and a two-driver comparison.
- **Seasons** (`#/seasons`): championship standings, points progression, round-by-round results and season records.

Pushes to `main` publish the built app to GitHub Pages at [https://areeslindley.github.io/parc-ferme/](https://areeslindley.github.io/parc-ferme/).

## Cache

Downloaded data is stored in `./cache`. The first load of a session can take a minute. Later runs reuse that local cache and are faster. The cache directory is created automatically and is not tracked by git.

## Tests

```bash
pytest
```

The smoke test is marked `network`. The first run needs internet access. After that, it can use the local cache.

## Docs

- FastF1: [https://docs.fastf1.dev](https://docs.fastf1.dev)
- Jolpica-F1 interface: [https://docs.fastf1.dev/api_reference/jolpica.html](https://docs.fastf1.dev/api_reference/jolpica.html)
