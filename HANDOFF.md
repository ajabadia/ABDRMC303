# HANDOFF — ABDRMC-303 (`mc303_synth` / `ABDRMC303`)

> **Fecha:** `2026-12-21` · **Versión:** `0.1.1` · **Estado:** **`Track S` (`T1..T7`) + Auditoría Profunda (Olas 1–3) + Remediación Final** completadas y verificadas (`pluginval` Nivel 10 `SUCCESS`, `2/2` CTest headless, `20/20` Vitest `ABDRMC303`, `build.bat` completo con fusible RT `std::isfinite`/`std::clamp` y portada `_covers/Roland_MC303.webp`). Pendiente únicamente **`T8`** (validación Hardware-vs-Plugin con `ABDAudioLab`).

---

## 1. Qué está terminado y verificado en disco
- **Documentación normativa del producto:**
  - `DEFINICION_SINTETIZADOR_MC303.md` (arquitectura completa `0 % JUCE`, Dual-Host `ABDMCX0X` + `ABDRMC303`, Drum Maps en 2 fases, `CDD v2.0`, `PluginWrapper` + `WasmWrapper`, control hardware `INT/EXT/A+B` + volcados `Send DT1`/`Fetch RQ1` + botón `Sound Module Mode`, `i18n`, `S1..S12`, `Acta_T7.5`, 20 guardrails anti-`ABDMikroVius`, validación `ABDAudioLab`).
  - `REQUISITOS_MUESTREO_MC303.md`, `ROADMAP.md`, `README.md`, `CHANGELOG.md`.
- **Catálogos y manifiestos validados (`json.loads` OK):**
  - `mc303_preset_pcm_mapping.json`: **449/449** tonos válidos mapeados exactamente desde `IC7 @ 0x22F76` × `Roland MC-303grv.ins` (`0` faltantes, `0` duplicados `(MSB, PC)`).
  - `mc303_layered_waves_analysis.json`: **22** ondas solo-en-capas (**18** con onda compañera solitaria).
  - `mc303_drum_kits_factory.json`: **12** kits (`1.320` slots → **298** ondas únicas deduplicadas con `muteGroup`).
  - `manifest_mc303_drums.json` (`298` jobs) y `manifest_mc303_melodic.json` (`561` jobs).
- **Activos compartidos en `ABDShared/` y locales en `ABDRMC303/`:**
  - Portada `ABDShared/Assets/models/roland-mc303.webp` (`512×288 px`, `14.7 KB`).
  - Iconos de aplicación en `ABDRMC303/Assets/icons/`: `abdrmc303.ico` (`16..256`), `abdrmc303.rc` (`IDI_ICON1`, enlazar en `T5` `dry/CMakeLists.txt` sobre `ABDRMC303_Standalone`), `abdrmc303.icns` y `abdrmc303_{512,256,192,32}.png` (favicon/PWA en `T6`).
  - Temas ya existentes `ABDShared/Assets/styles/themes/{mc303,mc303-light}.css` (reutilizar, **no** crear temas nuevos).
  - Efectos GS/MC-303 ya existentes en `ABDShared/Code/DspEffects/` (`RolandGsMc303FxProfile.h`, `DspRolandJvReverb.h`, `DspRolandJvChorus.h`, `DspRolandGsDelay.h`).
  - Contrato `ABDShared/Contracts/roland_mc303.json` (`schemaVersion: "2.0"`).

- **Contrato `CDD v2.0` y Codegen (`T1` completada):**
  - `ABDShared/Scripts/registry/registry_core.mjs`: soporte para `bipolar`, `SignedByte`, `Bitfield` y `smoothing: 'None'`.
  - `ABDShared/Contracts/roland_mc303.json`: añadidos `aliases` (`mc303_synth`, `abdrmc303`, `abdrmc-303`) y `modelImage: "models/roland-mc303.webp"`.
  - `ABDShared/Contracts/roland_mc303_parameter_spec.json`: 86 parámetros `CDD v2.0` (`SymBipolar` con `wireZeroCenter: 64`, 5 tipos válidos, `performanceDeck` con 8 macros + `xyPad`), registrado en `parameterSpecCatalog.js` (149 L `< 160`).
  - `ABDRMC303/Source/State/parameters_schema.json` → generados `Source/Generated/ParameterRegistry.gen.h` (`ABDRMC303::Registry`, `kParameterCount = 86`) y `WebUI/src/contracts/registry.gen.js`.
  - **Nota para `T2`/`T3`:** añadir `"engineId": "mc303_synth"` a `roland_mc303_parameter_spec.json` una vez existan `Mc303SoundEngine.h` (`T2`) y `engineMetadata.js` (`T3`) para cumplir `engineTypeIdContract.test.js`.
  - **Verificación:** `cli.mjs --check` OK; `Contracts.test.js` (20/20), `quarantine.test.js` (3/3), `hardwareIdentityCatalog.test.js` (6/6), `p4Block3ToolingAndSync.test.js` (3/3) y `performanceDeck.test.js` (5/5) en verde.

- **Núcleo DSP C++20 `ABDShared::Mc303Synth` (`T2` completada):**
  - `ABDShared/Code/SynthEngines/Mc303/`: `Mc303Types.h` (175 L), `Mc303Voice.h` (256 L), `Mc303SoundEngine.h` (131 L), `Mc303SoundEngine.cpp` (236 L), `Mc303SoundEngineParams.cpp` (211 L), `Mc303SoundEngineRender.cpp` (284 L).
  - `ABDShared/Code/SynthEngines/Tests/Mc303SoundEngineTests.cpp` (146 L): `19/19` checks en verde (`ctest -C Release -R Mc303`), **0 allocs en 500 bloques** (`RtAllocationGuard`).
  - `0 % JUCE`, `0` arrays ROM en C++, **8 presets VA de fallback** (6 cromáticos + 2 kits de batería), `VoiceAllocator<28>` + `StealHint` + rampa 5 ms, `muteGroup` choke 2 ms, `RolandTc6116Tvf`, `DspRolandJvReverb`/`Chorus`/`DspRolandGsDelay`, FTZ/DAZ, Circuit Breaker y NRPN sample-accurate.

- **Panel WebUI `UnitKit v2` y Drum Maps (`T3` completada):**
  - `ABDShared/Components/SynthEngines/Mc303/`: `mc303ParamSpecs.js` (69 L), `mc303Types.d.ts` (73 L), `mc303Blocks.js` (173 L), `mc303UnifiedBindings.js` (43 L), `mc303DrumMapView.js` (189 L), `mc303DrumKitOverview.js` (110 L), `Mc303EnginePanel.js` (186 L) — todos `< 200` L, `0` `#hex`/`rgb` y acrónimos universales `G-02`.
  - Alta en `engineMetadata.js`, `unifiedEngineControlSpecs.js`, `Components/SynthEngines/index.js` y `"engineId": "mc303_synth"` en `roland_mc303_parameter_spec.json`.
  - **Verificación:** `q2-guard-test.test.js` (1/1), `mc303EnginePanel.test.js` (5/5) y `Contracts.test.js` (20/20) en verde (`26/26`).

- **Integración en `ABDMCX0X` (`T4` completada):**
  - `ABDMCX0X`: `McxEngineRegistry.h/.cpp` (`kMc303TypeIndex = 20`), `McxParamRouter.h`, `McxHardwareInbound.cpp` (GS/MC-303 DT1 + alias `pitch`/`reverb`/`chorus`), enlace `ABDShared::Mc303Synth` en los 3 `CMakeLists.txt` (`CMakeLists.txt`, `dry/CMakeLists.txt`, `wasm/CMakeLists.txt`), `MODEL_COVERS` en `vite.config.ts`, `McxEngineCatalogDefaults.ts` y `McxRomplerStateFlatten.ts`.
  - **Verificación:** `audit_line_limits.py` (`0` errores), `npx vite build` (incluyendo `roland-mc303.webp`), `wasm\build_wasm.bat`, `build_headless` + `ctest` (`22/23` passed incluyendo `McxPhase8MultiEngineTests`; 1 fallo preexistente en `MikroViusSoundEngineTests`) y `dry/` (`ABDMCX0X_CLAP`, `VST3`, `VST2`, `Standalone`) en verde.

- **Adaptador Nativo `dry/` + `wasm/` (`T5` completada):**
  - `ABDRMC303/DspSources.cmake`, `CMakeLists.txt`, `Source/Plugin/Mc303ParamBridge.h`, `Source/Plugin/Mc303PluginAdapter.{h,cpp}` (`PluginEngineBase`, `FlatParamStore<86>`, `DiagnosticSignalProbe`, `ScopeTap`, `processBlockBypassed`, `CLAP_EXT_LATENCY`/`TAIL`) y `Source/Plugin/Mc303PluginRpc.cpp` (`choc::json`).
  - `ABDRMC303/dry/CMakeLists.txt` (enlazando `Assets/icons/abdrmc303.rc` en `ABDRMC303_Standalone`), `ABDRMC303/wasm/{CMakeLists.txt,build_wasm.bat}` (`WasmWrapper.cmake`), `Tests/Mc303PluginAdapterTests.cpp` y `Tests/state/v1/golden_init_state.json`.
  - **Verificación:** `ctest` (`Mc303PluginAdapterTests` 1/1), `wasm\build_wasm.bat` (`abdrmc303_dsp.{js,wasm}`) y `dry/` (`ABDRMC303_CLAP`, `ABDRMC303_VST3`, `ABDRMC303_VST2`, `ABDRMC303_Standalone`) en verde.

- **Shell WebUI Standalone `100vh` (`T6` completada):**
  - Alta en `pnpm-workspace.yaml`, `package.json`, `vite.config.js` (puerto `5350`), `vitest.config.js`, `WebUI/contracts/bridge-protocol.json`, `WebUI/index.html`, `WebUI/src/styles/mc303-standalone.css`, `WebUI/src/main.js` (`< 150` L), `WebUI/src/bridge/mc303Bridge.js` (`INT/EXT/A+B`, Canal 10 para Drums en `EXT/A+B`, `Sound Module Mode` DT1), `WebUI/src/wasm/mc303Worklet.js`, `WebUI/src/ui/{navBarSetup,topLcdBar,drawerSetup,bankSetup,toolsModals,keyboardMount}.js` y `WebUI/src/i18n/{es,en,index}.js`.
  - Fix de `gatePill.pillEl` en `ABDShared/Components/SynthEngines/Mc303/Mc303EnginePanel.js` (elimina el texto `undefined` junto al LCD).
  - **Verificación:** `ABDRMC303` Vitest (`6/6`), `ABDShared` Vitest (`6/6`), `npx vite build` y `verify_embedded_bundle.mjs` sobre `build-dry\Release\ABDRMC303.exe` (`5,754,368` bytes) en verde.

- **QA, Seguridad y `pluginval` Nivel 10 (`T7` completada):**
  - `docs/Acta_T7.5.md` generada con todas las evidencias.
  - **Verificación:** `security_scan.mjs` (`0 violations`), `verify_embedded_bundle.mjs` (`5,756,928` bytes), `dumpbin /DEPENDENTS` (`0 % JUCE`, solo DLLs de sistema Windows) y `pluginval.exe --strictness-level 10 --skip-gui-tests` sobre `ABDRMC303.vst3` -> **SUCCESS**.
- **Ajustes post-`T7` (FX, Control Bidireccional y Pulido UI/UX):**
  - **DSP y FX (`ABDShared::Mc303Synth`):** gating por bus + reset en transición para Reverb/Chorus/Delay cuando los envíos están a `0`, mapeo unipolar de `fx.delayFeedback`, deserialización JSON completa (incl. `drum.<n>.*` y `tva.t2/l1/l2`), conexión de `tva.panKeyfollow`, `lfo.bpmSync` (calculado una vez por bloque), `p2.pitchAttack`/`p2.pitchDecay`, `drum.<n>.wave` en fallback VA, `processSysEx` GS/MC-303 DT1 y `NRPN 24` RT-safe (0 allocs).
  - **Puente DAW y Salida Hardware:** `Mc303ParamBridge.h` con escalado `0..127` ↔ dominio físico para los 9 `drum.pad*` y `fx.reverbTime`/`fx.delayTime`; `mc303HardwareMidiOut.js` dirigido por contrato (`CC`, `NRPN`, `SysEx DT1`) + autoconexión en `mc303HardwareDiscovery.js`.
  - **UI/UX (`ABDRMC303` + `ABDShared`):** `Performance Deck` con XY Pad (`CUTOFF × RESO`), `Diagnostic Probe` segmentado, menú LCD editable, `MIDI Auto` conectado al teclado, pestaña `P1+P2`, `Partial On` en avanzados, `VIBRATO LFO & VOICE` como 3ª caja superior, ancho completo y elevación visual en `unit-kit.css`/`knob-slider.css`.
  - **Verificación actual:** `ABDShared_Mc303Engine_Tests` (1/1), `Mc303PluginAdapterTests` (1/1), `ABDRMC303` Vitest (`9/9` incl. `tests/midiMapping.test.js`), `wasm/build_wasm.bat`, `npx vite build` y `build-dry` (`CLAP`, `VST3`, `VST2`, `Standalone`) en verde.
  - **Repositorios:** `.gitignore` y `.antigravityignore` creados en `ABDRMC303/`.

## 2. Cómo retomar el trabajo sin bloqueos
1. **Todo `Track S` (`T1..T7`) está terminado:** ya puedes probar **`ABDRMC303\start.bat`** (navegador WASM) y **`ABDRMC303\build-dry\Release\ABDRMC303.exe`** (standalone nativo), además de **`ABDRMC303.vst3`** / **`ABDRMC303.clap`** / **`ABDRMC303.dll`**.
2. **Al conectar la Roland MC-303 + Roland MX-1 (`Track H`):** ejecuta **`T0.1`** (pre-vuelo):
   - Confirmar dispositivos en `ABDAudioLab` (`audiolab_list_devices`), `calibrate_noise` y `calibrate_loopback`.
   - Verificar en vivo la respuesta de la unidad física al SysEx DT1 de `Sound Module Mode` (`F0 41 <devId> 00 03 12 00 40 00 7F 00 <chk> F7`) y las direcciones de memoria que responden a `RQ1` (`0x11`).
   - Validar los 3 sonidos piloto antes de lanzar `T0.2`.

## 3. Reglas innegociables para cualquier LLM ejecutor
- **`0 % JUCE`** (solo `ABDShared::PluginWrapper` y `WasmWrapper.cmake`).
- **Límites de líneas:** C++ `< 300` L, WebUI JS/TS/CSS `< 200` L, `main.js < 150` L.
- **No inventar estilos ni controles:** usar `@abdsynths/shared/styles/core` + `mc303.css`/`mc303-light.css`, `UnitKit v2` y `WebFrame v2`.
- **Aislamiento de banco:** todas las muestras van a `roland_mc303.abdbank` (nunca mezclar con `structured_rompler`).
