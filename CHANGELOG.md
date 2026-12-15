# Changelog — ABDRMC-303

Todos los cambios notables de `ABDRMC303` se documentan en este archivo siguiendo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) y [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]
- Pendiente de ejecución: `Track H` (`T0.1..T0.2` captura física + `roland_mc303.abdbank`) y `Track S` (`T1..T8` implementación C++20/WebUI/QA).

## [0.1.0] - 2026-12-14
### Added
- Especificación técnica maestra en `DEFINICION_SINTETIZADOR_MC303.md` (`mc303_synth`, `0 % JUCE`, `UnitKit v2`, Drum Maps en 2 fases, `UnifiedBankModal` Zero-Iframe, control hardware unidireccional + volcados `Send DT1`/`Fetch RQ1`, botón `Sound Module Mode`, tabla anti-regresión de 20 puntos).
- Requisitos y manifiestos de captura hardware en `REQUISITOS_MUESTREO_MC303.md`.
- Script `build_mc303_catalogs.py` y `generate_mc303_manifest.py` con extracción determinista desde `IC7 @ 0x22F76` × `Roland MC-303grv.ins` (**449/449** tonos válidos con `MSB/LSB/PC`).
- Catálogos generados: `mc303_preset_pcm_mapping.json`, `mc303_layered_waves_analysis.json` (22 ondas en capas, 18 aislables), `mc303_drum_kits_factory.json` (12 kits, 298 ondas únicas), `manifest_mc303_drums.json` y `manifest_mc303_melodic.json` (561 capturas).
- Portada oficial `ABDShared/Assets/models/roland-mc303.webp` (`512×288 px`, `14.7 KB`) y completado el contrato `ABDShared/Contracts/roland_mc303.json`.
- Documentación raíz de gobernanza Día 1 (`README.md`, `ROADMAP.md`, `CHANGELOG.md`, `HANDOFF.md`).
