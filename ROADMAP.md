# ROADMAP — ABDRMC-303 (`mc303_synth` / `ABDRMC303`)

> **Versión objetivo inicial:** `0.1.0` (`SemVer` alineado en `package.json`, `dry/CMakeLists.txt`, `CHANGELOG.md`, `AboutDialog`)  
> **Estándar arquitectónico:** 100 % `ABDShared::PluginWrapper` (`0 % JUCE`, `ADR-010`), `UnitKit v2` (`ADR-008`), `UnifiedBankModal` Zero-Iframe (`ADR-011`)  
> **Documento maestro:** [DEFINICION_SINTETIZADOR_MC303.md](DEFINICION_SINTETIZADOR_MC303.md)

---

## Diagrama de Dependencias y Paralelismo (`Track S` vs `Track H`)

```mermaid
flowchart LR
    Prep["Fase Previa (Completada)"] --> T01["T0.1 Pre-Vuelo HW (MX-1 + MC-303)"]
    T01 --> T02["T0.2 Captura & roland_mc303.abdbank"]

    Prep --> T1["T1 Contratos CDD v2.0 & Codegen"]
    T1 --> T2["T2 DSP C++20 Mc303Synth"]
    T2 --> T3["T3 WebUI UnitKit v2 & Drum Maps"]
    T3 --> T4["T4 Integración ABDMCX0X (k=20)"]
    T3 --> T5["T5 Adaptador dry/ & WASM"]
    T5 --> T6["T6 Shell Standalone 100vh & HW Ctrl"]
    T6 --> T7["T7 QA, Seguridad & pluginval L10"]

    T02 --> T8["T8 Validación HW vs Plugin (ABDAudioLab)"]
    T5 --> T8
    T7 --> T8
```

> **Desacoplamiento clave:** `Track S` (`T1..T7`) puede ejecutarse **desde ya sin hardware**, gracias a los 8 presets algorítmicos/VA de fallback en `Mc303SoundEngine` y a los catálogos/contratos ya extraídos.

---

## Estado Post-Auditoría (Olas 1–3 Completadas — `2026-12-21`)
- [x] **Ola 1 (P0):** RT-safety sin bloqueos (`try_to_lock` + `dirtyParams_` + `UiCommand`), `Mc303SoundEngine` dividido `< 300` L, `stateDomain: "engine"` en WASM, hardening de rutas `.abdbank` y RPCs, `fx.chorusRate/Depth/Feedback`.
- [x] **Ola 2 (P1):** Gestos DAW (`beginGesture`/`endGesture`/`setParameter`), `schemaVersion: 2`, `drum.padWave` (`0..297`) y curvas `Exp`/`Linear` alineadas, suavizado anti-zipper, SuperSaw (`vaWave == 4`), arpegiador sample-accurate, 11 `ControlInputId`, Aftertouch/Bank Select y adelgazamiento de `WebUI/dist` (`7.06 MB`).
- [x] **Ola 3 (P2/P3):** `createDiagnosticProbeModal`, `LiveSysExInspector` (`Ctrl+I`), `displayStateBus` en LCD, `i18n` 2-capas, WCAG AA, `0 !important`, sidecar `roland_mc303.abdbank` + `mc303_va_synthetic.abdbank` en los 4 formatos, CI `.github/workflows/ci.yml` y `Mc303StressAndDspTests`.

---

## Fase Previa — Completada (`[x]`)

- [x] Blueprint maestro [DEFINICION_SINTETIZADOR_MC303.md](DEFINICION_SINTETIZADOR_MC303.md) y guía de captura [REQUISITOS_MUESTREO_MC303.md](REQUISITOS_MUESTREO_MC303.md).
- [x] Cruce determinista `IC7 @ 0x22F76` × `Roland MC-303grv.ins` ([mc303_preset_pcm_mapping.json](mc303_preset_pcm_mapping.json): **449/449** tonos válidos con `MSB/LSB/PC`).
- [x] Análisis de las **22 waveforms solo-en-capas** ([mc303_layered_waves_analysis.json](mc303_layered_waves_analysis.json): **18** aislables vía onda compañera solitaria).
- [x] Catálogo de **12 Drum Kits deduplicados** ([mc303_drum_kits_factory.json](mc303_drum_kits_factory.json): 1.320 slots → **298 ondas únicas**) + manifiestos [manifest_mc303_drums.json](manifest_mc303_drums.json) y [manifest_mc303_melodic.json](manifest_mc303_melodic.json) (**561 capturas**).
- [x] Portada oficial `ABDShared/Assets/models/roland-mc303.webp` (`512×288 px`, `14.7 KB`).
- [x] Contrato hardware `ABDShared/Contracts/roland_mc303.json` (`schemaVersion: "2.0"`, `sysexProtocol` DT1/RQ1).

---

## Track H — Hardware (`MC-303 + Roland MX-1`)

### `T0.1` — Pre-Vuelo Hardware MC-303 + Roland MX-1
- **Dependencias:** Fase Previa.
- **Objetivo:** Verificar la cadena física antes de lanzar el lote masivo.
- **Acciones:**
  1. `audiolab_list_devices` + `calibrate_noise` + `calibrate_loopback` (`ABDAudioLab`).
  2. Probar en vivo el botón/SysEx DT1 de `Sound Module Mode` (`F0 41 <devId> 00 03 12 00 40 00 7F 00 <chk> F7`) y respuestas `RQ1` (`0x11`).
  3. Capturar 3 muestras piloto: 909 Kick (Ch 10, NRPN neutros), Saw pura sostenida y Piano con ataque + chunk `smpl` sin clic.
- **DoD:** Ruido base y latencia medidos; 3 WAVs piloto sin clipping (`-6` a `-2 dBFS`) y loop limpio.

### `T0.2` — Captura Masiva y Empaquetado de `roland_mc303.abdbank`
- **Dependencias:** `T0.1`.
- **Objetivo:** Obtener todas las ondas PCM limpias y construir el banco inmutable `roland_mc303.abdbank`.
- **Acciones:**
  1. Ejecutar `audiolab_run_manifest` sobre `manifest_mc303_drums.json` (**298** golpes únicos en Ch 10) y `manifest_mc303_melodic.json` (**561** capturas por *key split*).
  2. Resolver/aislar las 22 ondas en capas (`mc303_layered_waves_analysis.json`).
  3. Convertir los 449 tonos y 12 kits a JSON declarativo del banco y empaquetar `ZIP_STORED` con `ABDNeuModMakr` (`nmm_bank_build` + `nmm_bank_validate` + `roland-mc303.webp`).
- **DoD:** `nmm_bank_validate` en verde; `roland_mc303.abdbank` validado contra `abd_structured_rompler.schema.json`.

---

## Track S — Software (`0 % JUCE`, ejecutable sin esperar a `T0.2`)

### `T1` — Contratos `CDD v2.0` y Codegen *(Completada `[x]`)*
- **Dependencias:** Fase Previa.
- **Archivos:**
  - `ABDShared/Scripts/registry/registry_core.mjs` (soporte `bipolar`, `SignedByte`, `Bitfield`, `smoothing: 'None'`).
  - `ABDShared/Contracts/roland_mc303.json` (`aliases` + `modelImage: "models/roland-mc303.webp"`).
  - `ABDShared/Contracts/roland_mc303_parameter_spec.json` (`schemaVersion: "2.0.0"`, 86 parámetros, `SymBipolar` `wireZeroCenter: 64`, 5 tipos válidos, `"performanceDeck"`).
  - `ABDShared/Contracts/parameterSpecCatalog.js` y `hardwareIdentityCatalog.js` (alta de `roland_mc303` / `mc303_synth`).
  - `ABDRMC303/Source/State/parameters_schema.json` → `Source/Generated/ParameterRegistry.gen.h` + `WebUI/src/contracts/registry.gen.js`.
- **DoD (Verificado en verde):**
  ```powershell
  node ..\ABDShared\Scripts\registry\cli.mjs --input Source\State\parameters_schema.json --cpp Source\Generated\ParameterRegistry.gen.h --js WebUI\src\contracts\registry.gen.js --namespace ABDRMC303::Registry --check
  npx vitest run Contracts/Contracts.test.js
  ```

### `T2` — Núcleo DSP C++20 `ABDShared::Mc303Synth` *(Completada `[x]`)*
- **Dependencias:** `T1`.
- **Archivos (`< 300` L/archivo, `0 % JUCE`, sin datos ROM en C++):**
  - `ABDShared/Code/SynthEngines/Mc303/Mc303Types.h` (`static_assert(is_trivially_copyable_v)`).
  - `ABDShared/Code/SynthEngines/Mc303/Mc303Voice.h` (voz RT-safe con `RolandTc6116Tvf`, `RomplerEnvelope5Stage`, `LfoAnalog`, `PortamentoGlide`, `PolyBLEP` y reset de integradores en robo de voz).
  - `ABDShared/Code/SynthEngines/Mc303/Mc303SoundEngine.{h,cpp,Params.cpp,Render.cpp}`: 2 parciales × 12 *splits*, `VoiceAllocator<28>` (`StealHint` + rampa 5 ms), `NrpnDecoder` sample-accurate, FX (`DspRolandJvReverb`, `DspRolandJvChorus`, `DspRolandGsDelay`, `RolandGsMc303FxProfile`), `DspMath.h`, FTZ/DAZ, Circuit Breaker y **8 presets VA de fallback**.
  - `ABDShared/Code/SynthEngines/Tests/Mc303SoundEngineTests.cpp` (rutas relativas + `RtAllocationGuard`).
- **DoD (Verificado en verde):** `ctest --test-dir build -C Release --output-on-failure -R Mc303` (`19/19` PASS, `0` allocs en 500 bloques).

### `T3` — Panel WebUI `UnitKit v2` en 2 Fases y Drum Maps *(Completada `[x]`)*
- **Dependencias:** `T1`, `T2`.
- **Archivos (`< 200` L/archivo, `0 #hex`, temas existentes `mc303.css` / `mc303-light.css`):**
  - `ABDShared/Components/SynthEngines/Mc303/`: `mc303ParamSpecs.js` (69 L), `mc303Types.d.ts` (73 L), `mc303Blocks.js` (173 L), `mc303UnifiedBindings.js` (43 L), `mc303DrumMapView.js` (189 L: Matriz + `MIDI Auto` + `Audition` + Inspector 2 fases), `mc303DrumKitOverview.js` (110 L: mini-tabla pads editados + `Reset`), `Mc303EnginePanel.js` (186 L).
  - Alta en `engineMetadata.js` (`roland-mc303.webp`), `unifiedEngineControlSpecs.js`, `SynthEngines/index.js` y `engineId: "mc303_synth"` en `roland_mc303_parameter_spec.json`.
- **DoD:** `npx vitest run Components/q2-guard-test.test.js tests/mc303EnginePanel.test.js Contracts/Contracts.test.js` en verde (`26/26` passed); en `tests/unitKitAndShell.test.js`, `3/4` funcionales en verde (1 fallo preexistente ajeno a MC-303: `unitKitControls.js` en 244 L > 200 L).

### `T4` — Integración en `ABDMCX0X` (`kMc303TypeIndex = 20`) *(Completada `[x]`)*
- **Dependencias:** `T2`, `T3`.
- **Archivos:** `McxEngineRegistry.h/.cpp` (`kMc303TypeIndex = 20`), `McxParamRouter.h`, `McxHardwareInbound.cpp`, los **3** `CMakeLists.txt` (`CMakeLists.txt`, `dry/CMakeLists.txt`, `wasm/CMakeLists.txt`), `MODEL_COVERS` en `vite.config.ts`, `McxEngineCatalogDefaults.ts`, `McxRomplerStateFlatten.ts`, `McxPhase8MultiEngineTests.cpp` y `line_limits_allowlist.txt`.
- **DoD:** `audit_line_limits.py` (`0` errores), `npx vite build` (`roland-mc303.webp` incluido), `wasm\build_wasm.bat`, `build_headless` (`22/23` CTest en verde incluida `McxPhase8MultiEngineTests`; 1 fallo preexistente ajeno a MC-303 en `MikroViusSoundEngineTests`) y `dry/` (`ABDMCX0X_CLAP`, `VST3`, `VST2`, `Standalone`) en verde.

### `T5` — Adaptador Nativo `dry/` (`PluginWrapper`) y `wasm/` (`WasmWrapper`) *(Completada `[x]`)*
- **Dependencias:** `T2`.
- **Archivos:** `DspSources.cmake`, `CMakeLists.txt`, `Source/Plugin/Mc303ParamBridge.h`, `Source/Plugin/Mc303PluginAdapter.{h,cpp}` (`PluginEngineBase`, `FlatParamStore<86>`, `CLAP_EXT_LATENCY`/`TAIL`, `processBlockBypassed`, `DiagnosticSignalProbe`, `ScopeTap` ring), `Source/Plugin/Mc303PluginRpc.cpp` (`choc_JSON.h`), `dry/CMakeLists.txt` (incl. `Assets/icons/abdrmc303.rc`), `wasm/{CMakeLists.txt,build_wasm.bat}` (`WasmWrapper.cmake`), `Tests/Mc303PluginAdapterTests.cpp` y `Tests/state/v1/golden_init_state.json`.
- **DoD:** `ABDRMC303_CLAP`, `ABDRMC303_VST3`, `ABDRMC303_VST2`, `ABDRMC303_Standalone` (`build-dry/Release/`), `wasm\build_wasm.bat` (`abdrmc303_dsp.{js,wasm}`) y `ctest` (`Mc303PluginAdapterTests` 1/1) en verde.

### `T6` — Shell WebUI Standalone Monotimbral `100vh` y Control Hardware *(Completada `[x]`)*
- **Dependencias:** `T3`, `T5`.
- **Archivos (`main.js < 150` L, resto `< 200` L, `0 #hex`/`rgb`):** `package.json`, `vite.config.js`, `vitest.config.js`, `WebUI/contracts/bridge-protocol.json`, `WebUI/index.html`, `WebUI/src/styles/mc303-standalone.css`, `WebUI/src/main.js`, `WebUI/src/bridge/mc303Bridge.js` (`INT/EXT/A+B` + Canal 10 para Drums en `EXT/A+B` + `Sound Module Mode` SysEx DT1), `WebUI/src/wasm/mc303Worklet.js`, `WebUI/src/ui/{navBarSetup,topLcdBar,drawerSetup,bankSetup,toolsModals,keyboardMount}.js`, `WebUI/src/i18n/{es,en,index}.js`, `tests/{accessibility,i18n}.test.js`. Fix en `Mc303EnginePanel.js` (`gatePill.pillEl`).
- **DoD:** `npx vitest run` (`9/9`: `accessibility`, `i18n`, `midiMapping`), `ABDShared` (`mc303EnginePanel.test.js` + `q2-guard-test.test.js` `6/6`), `npx vite build` y `verify_embedded_bundle.mjs` sobre `build-dry\Release\ABDRMC303.exe` en verde.

### `T7` — QA, Seguridad, CI y `pluginval` Nivel 10 *(Completada `[x]`)*
- **Dependencias:** `T6`.
- **Acciones:** `security_scan.mjs`, `verify_embedded_bundle.mjs`, `dumpbin /DEPENDENTS`, `docs/Acta_T7.5.md` y `pluginval`.
- **DoD:**
  - `security_scan.mjs`: `0 violations`.
  - `verify_embedded_bundle.mjs`: `OK` (`5,756,928` bytes).
  - `dumpbin /DEPENDENTS`: solo DLLs estándar de Windows (`ole32.dll`, `SHELL32.dll`, `USER32.dll`, `KERNEL32.dll`), `0 % JUCE`.
  - `pluginval.exe --strictness-level 10 --skip-gui-tests --timeout-ms 120000 --validate build-dry\Release\ABDRMC303.vst3`: **SUCCESS** (log en `build-dry\pluginval_logs\`).

---

## Convergencia (`Track S + Track H`)

### `T8` — Validación Hardware-vs-Plugin (`ABDAudioLab` CLI/MCP)
- **Dependencias:** `T0.2`, `T5`, `T7`.
- **Acciones:** Ejecutar `audiolab_run_manifest` (`manifest_mc303_validation.json`) comparando `audiolab_capture_hardware` vs `audiolab_render_vst3` (presets, TVF `cutoff <= 3%` / `reso <= 5%`, envolventes `<= 10%`, LFO `<= 3%`, Reverb/Chorus/3-Tap Delay `<= 5%`).
- **DoD:** Informe de regresión archivado dentro de tolerancias Clean-Room.

## Pendiente / Mejoras de Distribución
- [ ] Configurar un directorio de trabajo (`workingDirectory` / `Banks/`) persistente y/o embeber `roland_mc303.abdbank` en el compilado (Standalone/VST3) para garantizar distribución autónoma sin rutas externas.
