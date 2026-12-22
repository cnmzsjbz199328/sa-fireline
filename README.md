# SA Fireline — South Australia Wildfire Defense

An experimental browser-based wildfire simulation and strategy game set in South Australia. Protect towns, manage a limited budget and deploy firefighting resources against simulated bushfires.

**Status:** Architecture preview (v0.2.0-alpha; development branch). Intended for non-commercial demonstration and feedback; not an official release.

## Play locally

Run `python3 -m http.server 8000` from the repository root and open `http://localhost:8000` in a modern browser. ES modules require HTTP hosting rather than opening the file directly. No build step, package manager, API key or application backend is required. Internet access is needed only for live weather; offline presets are available.

## Gameplay

- Click or tap the opening screen to begin. Select a resource on the bottom toolbar, then place it on the map.
- Deploy tankers, volunteers, dozer firebreaks, water bombers and reconnaissance drones; upgrade water capacity as needed.
- Manage the budget, monitor town health, and contain the simulated fire before time runs out.
- Select a campaign stage via the stage badge: Adelaide Foothills, Barossa Valley, Fleurieu Peninsula, Kangaroo Island and Extreme Fire Day.
- Pan and zoom using the map controls. Use Layers to toggle risk, moisture, wind alerts and town labels, or switch weather modes.
- Pause, toggle audio or hide the HUD for a clean map view.

## Implementation

The original self-contained prototype remains on the stable main branch. This architecture preview separates HTML, CSS, embedded artwork, terrain, scenario configuration, and the weather request service. The remaining gameplay orchestration, simulation and rendering still share game.mjs to preserve existing behavior. Canvas renders a 96 × 54 cellular simulation with fuel, elevation, moisture and weather effects. Sound effects are synthesized using Web Audio.

## Data attribution and limitations

Weather data: [Open-Meteo](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Forecast values are interpreted and transformed into simplified game simulation parameters. The prototype requests the forecast API with `models=best_match`, which automatically chooses a model; the interface now reflects automatic model selection. See the [data licence](https://open-meteo.com/en/license) and [API terms](https://open-meteo.com/en/terms). The free endpoint is for non-commercial use and subject to usage limits; review the terms before commercial deployment.

The embedded map and five unit sprites are supplied with permission for public publication, confirmed by the project owner. Individual asset provenance and any further redistribution rights have not been independently verified. The terrain grid is an approximation calibrated from the embedded map, not a validated elevation or emergency-services dataset.

**Disclaimer:** Entertainment and experimental simulation only. Not a fire forecast, evacuation guide, emergency management tool or official representation of the South Australian Country Fire Service (CFS) or Bureau of Meteorology (BOM). No endorsement is implied.

## Development roadmap

- Continue modularizing the simulation and rendering behind explicit state interfaces.
- Improve terrain fidelity, balance, visual effects and mobile controls.
- Add automated simulation tests and cross-browser testing.
- Review asset provenance before a public beta.

## Licensing

No open-source licence is granted at this stage. Project code and artwork remain subject to their respective rights holders; the weather data retains its own licence.

## Development checks

- Run `node --test tests/modules.test.mjs` with Node.js for terrain, campaign, image and mocked weather checks.
- Optional browser smoke test: install Playwright for Python and its Chromium browser, then run `python tests/smoke.py`. The test starts a local server and blocks live weather requests to exercise the offline fallback. Browser smoke testing is pending in this development environment.
