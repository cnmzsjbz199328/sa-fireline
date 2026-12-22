# SA Fireline — South Australia Wildfire Defense

An experimental browser-based wildfire simulation and strategy game set in South Australia. Protect towns, manage a limited budget and deploy firefighting resources against simulated bushfires.

**Status:** Early prototype (v0.1.0-alpha). Intended for non-commercial demonstration and feedback; not an official release.

## Play locally

Open `index.html` in a modern desktop or mobile browser. No installation, package manager, API key or backend is required. Internet access is needed only for live weather; offline presets are available. For a local server, run `python3 -m http.server 8000` from the repository root and open `http://localhost:8000`.

## Gameplay

- Click or tap the opening screen to begin. Select a resource on the bottom toolbar, then place it on the map.
- Deploy tankers, volunteers, dozer firebreaks, water bombers and reconnaissance drones; upgrade water capacity as needed.
- Manage the budget, monitor town health, and contain the simulated fire before time runs out.
- Select a campaign stage via the stage badge: Adelaide Foothills, Barossa Valley, Fleurieu Peninsula, Kangaroo Island and Extreme Fire Day.
- Pan and zoom using the map controls. Use Layers to toggle risk, moisture, wind alerts and town labels, or switch weather modes.
- Pause, toggle audio or hide the HUD for a clean map view.

## Implementation

The first prototype is deliberately preserved as a self-contained HTML file with embedded CSS, JavaScript, raster map and unit artwork. Canvas renders a 96 × 54 cellular simulation with fuel, elevation, moisture and weather effects. Sound effects are synthesized using Web Audio.

## Data attribution and limitations

Weather data: [Open-Meteo](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Forecast values are interpreted and transformed into simplified game simulation parameters. The prototype requests the forecast API with `models=best_match`, which automatically chooses a model; the in-game reference to BOM ACCESS-G does not guarantee that this specific model is used. See the [data licence](https://open-meteo.com/en/license) and [API terms](https://open-meteo.com/en/terms). The free endpoint is for non-commercial use and subject to usage limits; review the terms before commercial deployment.

The embedded map and five unit sprites are supplied with permission for public publication, confirmed by the project owner. Individual asset provenance and any further redistribution rights have not been independently verified. The terrain grid is an approximation calibrated from the embedded map, not a validated elevation or emergency-services dataset.

**Disclaimer:** Entertainment and experimental simulation only. Not a fire forecast, evacuation guide, emergency management tool or official representation of the South Australian Country Fire Service (CFS) or Bureau of Meteorology (BOM). No endorsement is implied.

## Development roadmap

- Modularize the simulation, rendering, data and weather services.
- Improve terrain fidelity, balance, visual effects and mobile controls.
- Add automated simulation tests and cross-browser testing.
- Review asset provenance and update the weather model wording before a public beta.

## Licensing

No open-source licence is granted at this stage. Project code and artwork remain subject to their respective rights holders; the weather data retains its own licence.
