# Changelog

## 0.2.0-alpha — architecture preview

- Extract stylesheet, embedded assets, terrain, campaign configuration and the weather request service into separately maintained files.
- Preserve game simulation, renderer, controls and existing artwork.
- Clarify automatic weather-model selection in the interface.
- ES modules require HTTP hosting.
- Simulation and rendering interfaces remain a later refactoring step.

## 0.1.0-alpha — 2026-12-22

### Added

- Initial self-contained playable prototype, preserving the supplied HTML unchanged.
- Five campaign stages with terrain-based cellular wildfire simulation, resource placement, city protection and budget management.
- Offline weather presets and optional live Open-Meteo forecasts.
- Map layers, zoom and pan controls, synthesized sound, and clean HUD mode.
- Project documentation, data attribution, limitations, and development roadmap.

### Known limitations

- Simulation has not been scientifically validated.
- The weather request uses automatic model selection despite the in-game BOM ACCESS-G attribution.
- Asset-specific provenance requires documentation; the owner confirmed permission for public publication.
- No automated gameplay or cross-browser compatibility testing yet.
