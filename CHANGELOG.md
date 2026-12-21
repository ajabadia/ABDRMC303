# Changelog — ABDRMC-303

Todos los cambios notables de `ABDRMC303` se documentan en este archivo siguiendo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) y [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]
- Pendiente de ejecución: `T8` (validación Hardware-vs-Plugin en `ABDAudioLab` sobre el banco capturado).

### Fixed (2026-12-21 — Audit Remediation)
- **RT Output Fuse & Branding**: Añadida sanitización `std::isfinite`/`std::clamp(-4.0f, 4.0f)` y anti-denormal en `Mc303PluginAudio.cpp`, unificado `synthName: 'ABDRMC303'` en `main.js`, sembrada portada `_covers/Roland_MC303.webp` en `WORKING FOLDER` y verificado `pnpm test` (`20/20`) + `build.bat`.

### Added
- **Auditoría Profunda (Olas 1–3 — P0/P1/P2/P3):**
  - **Seguridad RT, Dominio WASM y Hardening (Ola 1):** separación limpia de `Mc303SoundEngine{,BankPresets,Params,Render,State,Voices}.cpp` (`< 300` L), `std::locale::classic()` en JSON, `fx.chorusRate/Depth/Feedback` cableados, cola lock-free `UiCommand` + `try_to_lock` + `dirtyParams_` en RT, `getTelemetryJson()` lock-free, `stateDomain: "engine"` en `mc303StateCodec.js`, validación canónica de rutas `.abdbank` en `Mc303PluginBootstrap.cpp` y límites/finitud en `Mc303PluginRpc.cpp`.
  - **Contratos DAW, DSP y MIDI Hardware (Ola 2):** alineación de `drum.padWave` (`0..297`) y curvas `Exp`/`Linear` en `Mc303ParamBridge.h` + `mc303StateCodec.js`, `schemaVersion: 2`, `beginGesture`/`endGesture`/`setParameter` y `onParamChanged` bidireccional DAW, RPC `setMidiChannel`/`getMidiChannel`, `bridge-protocol.json` v2.0.0; recarga PCM *on-demand* off-RT (`loadPartialWaveOnDemand`/`loadDrumWaveOnDemand`) al editar `p1.wave`/`p2.wave`/`drum.padWave`/`drum.<n>.wave`; suavizado 1-polo anti-zipper, `vaWave == 4` (SuperSaw), `GrooveArpeggiator` sample-accurate, 11 `ControlInputId` activos, Channel/Poly Aftertouch, Bank Select `CC#0`/`CC#32`, `softClipMaster`, escala NRPN `14..114` y WebMIDI completo; adelgazamiento de `WebUI/dist/` (`3.87 MB`, 0 warnings) y `ABDRMC303.exe` (`5,494,272` bytes, `ABD_EMBED_EXCLUDE_WASM=ON`).
  - **Estándares UI/UX, Packaging y CI (Ola 3):** `createDiagnosticProbeModal` y `LiveSysExInspector` (`Ctrl+I`), `displayStateBus` en `topLcdBar.js`, `allowedModes` explícito en `MpcPadModal`, `i18n` 2-capas (`abdsynths.locale`), contraste WCAG AA en `mc303`/`mc303-light`, `0 !important` + `prefers-reduced-motion`, `fixedOctaves: true`, `ABDRMC303_VST2` + `mc303_va_synthetic.abdbank` sidecar staging, `.github/workflows/ci.yml`, `Tests/Mc303StressAndDspTests.cpp` y alta en `ABDShared/Docs/architecture/MODULE_CATALOG.md`.
- **Contratos `CDD v2.0` y Codegen (`T1`):** 86 parámetros en `roland_mc303_parameter_spec.json` (`SymBipolar`, `performanceDeck`), `ParameterRegistry.gen.h` (`ABDRMC303::Registry`) y `WebUI/src/contracts/registry.gen.js`.
- **Motor DSP C++20 `ABDShared::Mc303Synth` (`T2`):** 2 parciales × 12 *splits*, 28 voces (`VoiceAllocator<28>`), `RolandTc6116Tvf`, envolventes de 5 etapas, `DspRolandJvReverb`/`Chorus`/`DspRolandGsDelay`, NRPN sample-accurate, SysEx Roland GS/MC-303 DT1 y 8 presets VA de fallback.
- **Panel WebUI `UnitKit v2` (`T3`):** `Mc303EnginePanel`, `Mc303DrumMapView` (matriz + `MIDI Auto` + `Audition`), `Mc303DrumKitOverview`, temas `mc303`/`mc303-light` y consola LCD con D-pad 2×3.
- **Integración Dual-Host en `ABDMCX0X` (`T4`):** alta como `kMc303TypeIndex = 20`.
- **Binarios Nativos y WASM (`T5`..`T7`):** `ABDRMC303.clap`, `ABDRMC303.vst3`, `ABDRMC303.dll`, `ABDRMC303.exe` (icono `abdrmc303.rc`, `0 % JUCE`, `pluginval` Nivel 10 `SUCCESS`), `abdrmc303_dsp.wasm`, shell `100vh` (`vite` puerto `5350`), `build.bat`/`start.bat`, descubrimiento hardware MIDI (`WebMidiDiscovery`), `Performance Deck` con XY Pad y `Diagnostic Probe`.
- **Control Hardware y DAW completo:** codificación saliente CC/NRPN/SysEx DT1 dirigida por contrato (`mc303HardwareMidiOut.js`), recepción DT1 en tiempo real (`processSysEx`), escalado DAW completo para `drum.pad*` y `fx.*`, y batería de tests (`ABDShared_Mc303Engine_Tests`, `Mc303PluginAdapterTests`, `tests/midiMapping.test.js`).

### Fixed
- Silenciado estricto de colas Reverb/Chorus/Delay cuando los envíos están a `0`, mapeo unipolar de `fx.delayFeedback` en `DspRolandGsDelay`, escalado de envíos en modo Drum y deserialización completa de parámetros en WASM.
- Conexión DSP de `tva.panKeyfollow`, `lfo.bpmSync` (calculado por bloque), `p2.pitchAttack`/`p2.pitchDecay` y `drum.<n>.wave` en fallback VA.
- Ajustes de layout y estética compartida (`ABDShared/Assets/styles`): ancho completo, `P1+P2` como tercera pestaña en parciales, `Partial On` en avanzados, `VIBRATO LFO & VOICE` en fila superior, `CUTOFF`/`RESO` estándar, relieve de tarjetas/knobs y estilos de cajón lateral.

## [0.1.0] - 2026-12-14
### Added
- Especificación técnica maestra en `DEFINICION_SINTETIZADOR_MC303.md` (`mc303_synth`, `0 % JUCE`, `UnitKit v2`, Drum Maps en 2 fases, `UnifiedBankModal` Zero-Iframe, control hardware unidireccional + volcados `Send DT1`/`Fetch RQ1`, botón `Sound Module Mode`, tabla anti-regresión de 20 puntos).
- Requisitos y manifiestos de captura hardware en `REQUISITOS_MUESTREO_MC303.md`.
- Script `build_mc303_catalogs.py` y `generate_mc303_manifest.py` con extracción determinista desde `IC7 @ 0x22F76` × `Roland MC-303grv.ins` (**449/449** tonos válidos con `MSB/LSB/PC`).
- Catálogos generados: `mc303_preset_pcm_mapping.json`, `mc303_layered_waves_analysis.json` (22 ondas en capas, 18 aislables), `mc303_drum_kits_factory.json` (12 kits, 298 ondas únicas), `manifest_mc303_drums.json` y `manifest_mc303_melodic.json` (561 capturas).
- Portada oficial `ABDShared/Assets/models/roland-mc303.webp` (`512×288 px`, `14.7 KB`) y completado el contrato `ABDShared/Contracts/roland_mc303.json`.
- Documentación raíz de gobernanza Día 1 (`README.md`, `ROADMAP.md`, `CHANGELOG.md`, `HANDOFF.md`).
