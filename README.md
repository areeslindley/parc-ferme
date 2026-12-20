# F1 data starter

Small Python project for exploring Formula 1 sessions with [FastF1](https://docs.fastf1.dev) and Pandas.

FastF1 is unofficial and is not associated with the Formula 1 companies.

## Setup

Requires Python 3.10 or newer.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Current FastF1 releases need an active F1TV Access/Pro/Premium subscription for timing, weather, and telemetry. Without those credentials, this starter still loads:

- `session.results` from FastF1
- lap times and pit stops from FastF1's Jolpica-F1 interface

To enable the full session tables later, set credentials in the environment. Do not put them in this repository:

```bash
export F1_USERNAME="your F1 account email"
export F1_PASSWORD="your F1 account password"
```

Details: [F1TV Account Authentication](https://docs.fastf1.dev/api_reference/accounts_auth.html).

## Run

From this directory, with the virtual environment activated:

```bash
python explore_session.py
```

Defaults load the **2025 Las Vegas Grand Prix race**. Override with:

```bash
python explore_session.py --year 2025 --event "Las Vegas" --session R
```

The script prints session results, then either FastF1 laps / weather / telemetry or the Jolpica lap-time and pit-stop tables that are available without F1TV. Without F1TV credentials it loads results only from the session object, then fills lap times and pit stops from Jolpica-F1.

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
