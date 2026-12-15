# Definición Maestra del Sintetizador: ABDRMC-303 (`mc303_synth` / `ABDRMC303`)

> **Tipo:** Blueprint técnico de implementación (SSOT de producto)  
> **Alcance:** Motor `ABDShared::Mc303Synth`, integración en `ABDMCX0X` y plugin/standalone/WASM `ABDRMC303`  
> **Estado:** Vigente (`2026-12-14` — alineado 100 % con `CHECKLIST_MAESTRO_ESTANDARES_SUITE.md`, `ADR-010`, `ADR-011` y promociones `P4-01..P4-24`)  
> **Audiencia:** Diseñado para que cualquier LLM ejecutor pueda implementar el instrumento completo de principio a fin sin ambigüedades ni regresiones respecto a `ABDMikroVius`.

---

## 1. Identidad del Producto, Alcance "Modo Módulo" y Despliegue Dual-Host

### 1.1 Identificadores Canónicos
| Campo | Valor obligatorio |
|---|---|
| `engineTypeId` | `"mc303_synth"` |
| `displayName` | `"ABDRMC-303"` |
| Target CMake en `ABDShared` | `ABDShared::Mc303Synth` (`namespace abd::synth::mc303`) |
| Índice en `McxEngineRegistry` | `kMc303TypeIndex = 20` |
| Proyecto Standalone / Plugin / WASM | `D:\desarrollos\ABDSynths\ABDRMC303` (`TARGET ABDRMC303`) |
| `BUNDLE_IDENTIFIER` | `"com.abdsynths.abdrmc303"` |
| `AU_MANUFACTURER_CODE` / `AU_SUBTYPE_CODE` | `"ABDS"` / `"M303"` |
| `VST3_TUID` | `"414244534D33303353594E5448303031"` (32 hex explícitos y únicos) |
| `SemVer` inicial alineado | `"0.1.0"` en `package.json`, `dry/CMakeLists.txt`, `CHANGELOG.md` y `AboutDialog` |

### 1.2 Frontera Funcional ("Modo Módulo") y Arquitectura Monotimbral
- **Qué SÍ es:** Emulación fiel del generador de tonos de la Roland MC-303 en **Sound Module Mode** (`TC6116AF`, 28 voces de polifonía, 448 tonos cromáticos de 1–2 parciales sobre 141 ondas PCM multisampleadas con hasta 12 *key splits* + 12 Drum Kits GS/MC con edición NRPN por tecla + efectos de sistema Reverb, Chorus y 3-Tap System Delay).
- **Qué NO es:** **No** incluye secuenciador de patrones interno, RPS ni transporte autónomo de canciones. Toda la secuenciación multitímbrica e interpretación groovebox vive en `ABDMCX0X` (o en el DAW anfitrión en modo plugin).
- **Standalone / Plugin Monotimbral:** `ABDRMC-303` es **monotimbral** (1 parte activa: o bien `Tone` o bien `Drum Kit`). Si en un DAW se necesitan varios timbres simultáneos de MC-303, se cargan varias instancias del plugin; la arquitectura multitímbrica de 64 pistas reside en `ABDMCX0X`.
- **Regla de Canal MIDI 10 para Drum Kits:**
  - En modo **DSP Interno (`INT`)**: `ABDRMC-303` responde al canal MIDI configurado (o `Omni`) tanto en modo `Tone` como en modo `Drum Kit` (**sin forzar Canal 10**).
  - En modo **Control de Hardware Externo (`EXT` / `A+B`)**: al cargar un `Drum Kit`, los mensajes de notas y NRPN de batería se envían automáticamente por el **Canal MIDI 10** (canal reservado de ritmo del Modo Módulo de la MC-303 física).

### 1.3 Aislamiento Estricto del Banco PCM (`roland_mc303.abdbank`) y Nomenclatura `.ins`
- Todas las ondas PCM capturadas y las definiciones declarativas de los **448 tonos** y **12 Drum Kits** viven en un banco propio e inmutable: **`roland_mc303.abdbank`** (`ZIP_STORED`, `manifest.json` al inicio + `samples/*.wav` + `cover.webp`).
- Este banco es **independiente** del `structured_rompler` general (`ABDMCX0X`) y se monta bajo demanda mediante `RomplerBankIndex` + `RomplerWavePool`.
- **Fuente oficial de nombres:** Tomar de `Roland MC-303grv.ins` y `Roland MC-303drm.ins` (`D:\desarrollos\ABDSynths\_RESOURCES\roland\mc303\LCSCakewalkIns\`) los nombres oficiales de presets, drum kits, instrumentos de batería y controladores/parámetros, salvo donde ya exista un nombre más específico en `IC7` o en los contratos de `ABDShared/Contracts/`.

### 1.4 Despliegue Dual-Host Zero-Fork
Un único núcleo DSP C++20 y un único panel `UnitKit v2` en `ABDShared` se despliegan sin bifurcaciones en dos hosts:
1. **`ABDMCX0X` (Host Multimotor):** Enlaza `ABDShared::Mc303Synth` en `kMc303TypeIndex = 20`, usa `Mc303EnginePanel` con **`0` overrides visuales** (`skin: 'ms2000'`, `expandMode: 'inline'`).
2. **`ABDRMC303` (Standalone / VST3 / CLAP / VST2 / AUv2 / WASM):** Compila con `ABDShared::PluginWrapper` (sin JUCE) y `WasmWrapper.cmake`, usando layout **`100vh` Viewport-Locked en 4 bandas** (`SynthNavBar` + Top LCD Bar + cuerpo scrollable + `@abdsynths/midi-keyb` fijo de `155px`) y `registerUnitOverride('abdrmc303_standalone', { expandMode: 'drawer', ... })` donde el cajón lateral derecho muestra **controles básicos + avanzados** sincronizados bidireccionalmente.

---

## 2. Árbol Exacto de Archivos y Límites de Tamaño

Regla estricta: **C++ `< 300` líneas** por `.h`/`.cpp`; **WebUI (`.js`/`.ts`/`.d.ts`/`.css`) `< 200` líneas**; **entrada `main.js` `< 150` líneas**. Basenames `.js` únicos en toda `ABDShared/Components/`.

### 2.1 En `D:\desarrollos\ABDSynths\ABDShared\`
```text
ABDShared/
├── Code/SynthEngines/Mc303/
│   ├── Mc303Types.h                  (< 220 L) POD structs (trivially_copyable), enums, ControlInputId
│   ├── Mc303SoundEngine.h            (< 180 L) Clase ISoundEngine + StandaloneMc303SoundEngine
│   ├── Mc303SoundEngine.cpp          (< 260 L) Ciclo de vida, presets, montaje on-demand roland_mc303.abdbank
│   ├── Mc303SoundEngineParams.cpp    (< 280 L) setParamByKey/getParamByKey, alias físicos, NrpnCodec, SemanticRoleHash
│   └── Mc303SoundEngineRender.cpp    (< 280 L) renderBlock RT-safe, voice stealing 5ms, buses FX, auto-sleep
├── Code/SynthEngines/Tests/
│   └── Mc303SoundEngineTests.cpp     (< 280 L) Unit tests + RtAllocationGuard (500 bloques = 0 allocs), rutas relativas
├── Contracts/
│   ├── roland_mc303.json             Perfil hardware + softsynth (schemaVersion: "2.0")
│   ├── roland_mc303_parameter_spec.json  CDD v2.0 (schemaVersion: "2.0.0", SymBipolar, performanceDeck)
│   └── parameterSpecCatalog.js       (Actualizar) Registrar roland_mc303_parameter_spec.json
├── Components/SynthEngines/Mc303/
│   ├── mc303ParamSpecs.js            (< 190 L) Specs + helpers Wire <-> Norm <-> Physical Domain
│   ├── mc303Types.d.ts               (< 150 L) Tipos TypeScript públicos del motor
│   ├── mc303Blocks.js                (< 195 L) MC303_MANIFEST + MC303_TONE_BLOCK_ROWS (basic vs expanded)
│   ├── mc303UnifiedBindings.js       (< 120 L) 17 UNIFIED_COMMON_SPECS + ENGINE_DRAWER_CAPABILITIES
│   ├── mc303DrumMapView.js           (< 195 L) Matriz de Pads + MIDI Auto + Audition + Inspector 2 fases
│   ├── mc303DrumKitOverview.js       (< 160 L) Mini-tabla virtualizada de pads editados + Reset Pad/Kit
│   └── Mc303EnginePanel.js           (< 190 L) UnitEngineShell + DisplayStateBus + VoiceLeds(28) + Compare A/B
├── Assets/
│   ├── models/roland-mc303.webp      Carátula oficial obligatoriamente a 512 px de ancho
│   └── styles/themes/                (Reutilizar existentes, NO crear temas nuevos)
│       ├── mc303.css                 (YA EXISTE) Tema oscuro tokenizado
│       └── mc303-light.css           (YA EXISTE) Tema claro tokenizado
```

### 2.2 En `D:\desarrollos\ABDSynths\ABDRMC303\`
```text
ABDRMC303/
├── DspSources.cmake                  Lista única de fuentes DSP puras (anti-drift nativo <-> WASM)
├── Source/
│   ├── State/parameters_schema.json  Entrada para ABDShared/Scripts/registry/cli.mjs
│   ├── Generated/ParameterRegistry.gen.h  Generado (--check en CI)
│   └── Plugin/
│       ├── Mc303PluginAdapter.h      (< 120 L) Hereda abd::plugin::PluginEngineBase
│       └── Mc303PluginAdapter.cpp    (< 250 L) FlatParamStore<N>, choc_JSON, DiagnosticProbe, ScopeTap
├── dry/
│   └── CMakeLists.txt                (< 75 L) abd_add_synth_plugin + /W4 / -Wall -Wextra
├── wasm/
│   ├── CMakeLists.txt                (< 45 L) WasmWrapper.cmake -> abd_add_wasm_plugin (32 MB)
│   └── build_wasm.bat                Compila con Emscripten y copia a WebUI/src/wasm/
├── WebUI/
│   ├── contracts/
│   │   ├── bridge-protocol.json      Contrato versionado Dual-Channel
│   │   └── registry.gen.js           Generado por cli.mjs
│   └── src/
│       ├── main.js                   (< 150 L) Bootstrap + createWebViewBridgeClient + montaje 4 bandas
│       ├── navBarSetup.js            (< 180 L) SynthNavBar + HistoryManager + Shortcuts + AboutDialog
│       ├── topLcdBar.js              (< 150 L) Top LCD Bar compartiendo DisplayStateBus
│       ├── drawerSetup.js            (< 140 L) Cajón derecho (basic + expanded) y Kit Overview
│       ├── bankSetup.js              (< 140 L) UnifiedBankModal Zero-Iframe (ADR-011)
│       └── i18n/{en,es}.js           (< 120 L c/u) Delta ES/EN sobre SHARED_EN/SHARED_ES
├── Tests/
│   ├── state/v1/                     Corpus de roundtrip DAW JSON
│   ├── mc303EnginePanel.test.js      Paridad N/N, Tone <-> Drum, DisplayStateBus
│   ├── accessibility.test.js         ARIA, :focus-visible, keyboard navigation
│   └── i18n.test.js                  collectLocaleKeys(en) == collectLocaleKeys(es)
├── README.md
├── CHANGELOG.md
├── ROADMAP.md                        Con DoD medible por fase
└── HANDOFF.md
```

---

## 3. Arquitectura DSP C++20, Composición desde `ABDShared` y Regla Clean-Room

### 3.1 Composición Obligatoria (Reutilizar Primitivas Existentes)
Prohibido reimplementar módulos que ya existen en `ABDShared`:
- **Banco y Pool PCM:** `abd::rompler::RomplerBankIndex` + `abd::rompler::RomplerWavePool` (`Code/SynthEngines/StructuredRompler/`). Carga bajo demanda (`0` PCM decodificados al abrir).
- **Topología de Voz Cromática (2 Parciales `P1` / `P2`):**
  - Refleja la estructura de `IC7`: `activeMask` (`1 = solo P1`, `2 = solo P2`, `3 = P1 + P2`).
  - Cada parcial selecciona 1 de las **141 waveforms** y resuelve en `noteOn` su zona activa entre hasta **12 *key splits*** en `O(1)` sin allocs.
  - **Filtro por parcial:** `abd::rompler::RomplerFilterBank` en modo **`FilterModel::RolandTc6116Tvf`** (keyfollow, vel sens, env depth).
  - **Envolventes:** `abd::rompler::RomplerEnvelope5Stage` (`Env4T4L`: TVA, TVF, Pitch).
  - **Vibrato LFO:** `abd::synth::LfoAnalog` (`Rate`, `Depth`, `Delay/Fade-in` + sync BPM opcional).
  - **Portamento y Voces:** `abd::synth::PortamentoGlide` + `VoiceAllocator<28>` (28 voces). El robo de voz aplica micro-rampa de `5 ms` y ejecuta **reset obligatorio de integradores de filtro + envolventes** en `startVoice()`.
- **Topología Drum Kit (12 Kits × 128 Notas):**
  - Cada nota (`0..127`) referencia `{ waveId, rootKey }` más offsets (`coarseSemitones`, `fineCents`, `level`, `pan`, `reverbSend`, `chorusSend`, `muteGroup`, `cutoffHzOverride`, `resonanceOverride`, `attackMsOffset`, `decayMs`, `triggerMode`).
  - Los `muteGroup` (ej. Hi-Hats `42/44/46`) cortan la voz previa del mismo grupo con rampa rápida de `~2 ms` sin clic.
- **Efectos de Sistema MC-303 (`ABDShared/Code/DspEffects/` — ya implementados y listos para reutilizar):**
  - **Perfil y tablas calibradas:** `profiles/RolandGsMc303FxProfile.h` (`kMeasuredHardware = true`, 8 macros Reverb `kReverbVariants`, 8 macros Chorus `kChorusVariants` y escalares `kReverbSend127`, `kChorusSend127`, `kDelaySend127`).
  - **Motores compartidos:** `DspRolandJvReverb.h` (8 algoritmos Schroeder-Dattorro: `Room 1..2`, `Stage 1..2`, `Hall 1..2`, `Delay`, `Pan Delay`), `DspRolandJvChorus.h` (8 modos con LFO 24-bit saw→tri en contrafase L/R) y `DspRolandGsDelay.h` (10 macros de 3-Tap Stereo System Delay con `kTimeMs[115]`, `kRatioPct[120]`, `kPreLpfA[8]`).
  - **Procedencia y validación:** Fueron derivados en *clean-room* a partir de mediciones *wet-bus* de Sound Canvas / MC-303 y microprograma JV-880 (`SCCore`), **no** extraídos del firmware `IC7`/`IC8` de la MC-303; por ello deben validarse frente a la MC-303 física en la **Fase 7** con `ABDAudioLab`.
  - *Nota dual-host:* en `ABDMCX0X`, exponer flag/parámetro para hacer bypass limpio de los FX internos cuando la pista envía al `MultiBusFxRack` del host, evitando doble reverb.

### 3.2 Intérprete MIDI / NRPN RT-Safe
- Usar `abd::synth::NrpnCodec` (`Code/SynthCore/NrpnCodec.h`) por canal con reset en `CC 121`, `CC 123`, `Program Change` o timeout `500 ms`.
- Despacho **sample-accurate** usando `ev.samplePosition` dentro del bloque.
- CCs soportados: `1` (Mod), `5` (Porta Time), `7` (Part Vol), `10` (Pan), `11` (Expr), `64` (Sustain), `65` (Porta On/Off), `71` (Reso), `72` (Rel), `73` (Atk), `74` (Cutoff), `75` (Dec), `91` (Rev), `93` (Cho), `120/121/123`.
- NRPN de parte: `MSB = 1`, `LSB = 8/9/10` (Vibrato Rate/Depth/Delay), `32/33` (TVF Cutoff/Reso), `99/100/102` (Env Attack/Decay/Release), rango `14..114` (centro `64`).
- NRPN de Drum Kit por tecla: `MSB = 24` (Pitch), `26` (Level), `28` (Pan), `29` (Reverb), `30` (Chorus), con `LSB = midiNote (0..127)` y `CC 6 = 0..127`.

### 3.3 Estabilidad Numérica, Embedded y Regla Clean-Room (`C-01..C-06`)
- **Cero datos extraídos de ROM en C++:** Prohibido incrustar arrays de `IC7`/`IC8` en `.h`/`.cpp`. Los 448 tonos, 12 kits y 141 *key splits* viven en el JSON de `roland_mc303.abdbank`. Incluir **8 presets algorítmicos/VA de fallback** para sonar desde el frame 0 sin `.abdbank` cargado (`SYNTH_ENGINE_INTEGRATION_GUIDE.md` Capa 4.3).
- **Zero `libm` en hot-path:** Usar `DspMath.h` en lugar de `std::pow`/`std::exp`/`std::sin`.
- **Anti-denormal y Circuit Breaker:** FTZ/DAZ + flush explícito (`|x| < 1e-30f -> 0`), auto-curación (`!std::isfinite(x) -> 0` + reset), auto-bypass si `|x| > 16.0f`, `processBlockBypassed` alimentando ceros a Reverb/Delay, y `return false` en `renderBlock()` cuando todas las voces/colas están en silencio (0 % CPU).
- **Portabilidad Embedded:** Usar `PhaseReal`, `ABD_EMBEDDED_FLOAT32` y buffers estáticos sin heap en tiempo real.

---

## 4. Controles en Pantalla en 2 Fases (`UnitKit v2`)

**Regla i18n (`G-02`):** Prohibido traducir acrónimos universales (`CUTOFF`, `RESO`, `TVF`, `TVA`, `LFO`, `OSC`, `PCM`, `NRPN`, `MIDI`, `Pan`, `Pitch`, `Attack`, `Decay`, `Sustain`, `Release`, `Hz`, `ms`, `dB`, `BPM`).

### 4.1 Modo `Tone` (Cromático — 2 Parciales `P1 / P2`)
| Bloque (`graphicType`) | Instancias | Fase Simple (`basic` / `sharedBasic`, siempre visible) | Fase Avanzada (`expanded` / `sharedExpanded`, inline o `Drawer`) |
|---|---|---|---|
| **PCM Partials** (`osc`) | `p1`, `p2` | `Partial On` (bool), `Wave` (select 141 PCM), `Coarse` (`-48..+48 st`, bipolar), `Level` (`0..127`). *Shared:* `Part Balance P1/P2` (bipolar) | `Fine` (`-100..+100 ct`, bipolar), `Pan` (bipolar), `Vel Lo`, `Vel Hi`, `Pitch Env Depth` (`-12..+12 st`), `Pitch Attack`, `Pitch Decay` |
| **TC6116 TVF** (`filter`) | — | `CUTOFF` (`lg`, bipolar/Hz), `RESO` (`lg`, `0..0.98`), `Env Depth` (bipolar) | `P1 Cutoff Offset`, `P2 Cutoff Offset`, `Keyfollow` (`-100..+200%`), `Vel Sens`, `TVF Attack`, `TVF Decay`, `TVF Sustain`, `TVF Release` |
| **TVA Envelope** (`env`) | — | `Attack`, `Decay`, `Sustain`, `Release` | `Vel Sens`, `Pan Keyfollow`, `T1..T4` / `L1..L3` finos (`Env4T4L`), `Tone Pan`, `Tone Level` |
| **Vibrato LFO & Voice** (`lfo`) | `lfo`, `voice` | *LFO:* `Rate`, `Depth`, `Delay`. *VOICE:* `Mono / Solo` (bool), `Portamento` (bool), `Porta Time` | *LFO:* `Waveform` (Tri/Sin/Saw/Sqr/S&H), `BPM Sync`, `-> TVF Depth`, `-> TVA Depth`. *VOICE:* `Legato Only`, `Bend Range` (`0..24 st`), `Octave Shift` (`-3..+3`) |
| **System FX Sends** | — | `Reverb Send` (`CC 91`), `Chorus Send` (`CC 93`), `Delay Send` | `Reverb Macro` (8 modos JV/GS), `Reverb Time`, `Chorus Macro` (8 modos), `Delay Macro` (10 macros 3-Tap), `Delay Time`, `Delay Feedback` |

### 4.2 Estilos, Tokens y Controles Estándar (`0` Estilos/Controles Inventados)
- **Temas ya existentes en `ABDShared`:** Importar exclusivamente `@abdsynths/shared/styles/core` junto con los temas **ya existentes** `ABDShared/Assets/styles/themes/mc303.css` y `mc303-light.css` (habilitando las 11 `THEME_FAMILIES` vía `ThemeManager.js` con contraste WCAG `>= 4.5:1`, `21 --kbd-*` y `16 --scope-*`).
- **Prohibido inventar estilos o controles:** Cero hojas `<motor>-panel.css` redundantes, cero `#hex`/`rgb`/`rgba` literales fuera de `tokens/`/`themes/`, cero `<input type="range">` crudos ni widgets ad-hoc. Todos los mandos se montan mediante las primitivas oficiales de `UnitKit v2` (`Knob`, `Toggle`, `Select`, `Segmented`, `Slider`, `Fader`, `Card`, `Drawer`) y los diálogos mediante `WebFrame v2` (`createModalDialog`).

### 4.3 Internacionalización `i18n` en 2 Capas (ES / EN)
- **Capa 1 compartida:** Importar `SHARED_EN`, `SHARED_ES`, `deepMergeLocales`, `createSynthI18n` y `DEFAULT_STORAGE_KEY` (`'abdsynths.locale'`) desde `@abdsynths/shared/i18n`. No duplicar claves estándar (`menuFile`, `menuEdit`, `colorTheme`, `language`, `midi`, etc.).
- **Capa 2 delta del sinte:** Declarar en `WebUI/src/i18n/{en,es}.js` únicamente las claves específicas de `ABDRMC-303`.
- **Arranque y cambio en caliente:** Invocar `initI18n()` en `main.js`, sincronizar `document.documentElement.lang` (`'es'`/`'en'`) y exponer el selector `ES`/`EN` en HUD y menú `View -> Language` sin cortar el audio.
- **Regla de oro y test:** Respetar los acrónimos universales intocables (`G-02`) y verificar paridad total con `collectLocaleKeys(en) == collectLocaleKeys(es)` en `Tests/i18n.test.js`.

---

## 5. Solución UX Completa para Drum Maps (`mc303DrumMapView.js` + `mc303DrumKitOverview.js`)

Para evitar renderizar `128 × 10 = 1.280` controles simultáneos, se implementa el patrón **Matriz de Pads + Inspector Único en 2 Fases + Mini-Tabla Resumen**:

1. **Conmutación automática de vista:** Al cargar cualquiera de los 12 Drum Kits (`mode.drum >= 0.5`), la pestaña principal muestra la vista `Drum Kit` y el teclado inferior `@abdsynths/midi-keyb` recibe `setPlayableNotes(populatedNotes)` para resaltar las teclas activas del kit.
2. **Tarjeta 1 — Matriz Compacta de Pads del Kit:**
   - **Filtro segmentado:** `Kit` (*por defecto*: solo las ~26–48 notas activas del kit actual) | `GM (35..81)` | `All (0..127)`.
   - **Asistencia rápida:**
     - `MIDI Auto` (`aria-pressed="true"`): tocar una nota MIDI o tecla del teclado virtual selecciona automáticamente ese pad en el inspector.
     - `Audition` (`aria-pressed="true"`): hacer clic en un pad dispara `auditionNote(note, 0.9, 180)`.
     - Selector numérico `-` / `<input type="number" min="0" max="127">` / `+`.
   - **Badge de edición:** Cada `.abd-pad-card` modificado respecto al preset de fábrica muestra un indicador visual `--color-accent` (`data-edited="true"`).
3. **Tarjeta 2 — Inspector Único de Pad Seleccionado (`drum.<selectedNote>.*`) en 2 Fases:**
   - **Fase Simple (`basic`, siempre visible — 6 controles):**
     1. `Pitch` (`NRPN 24`, `-64..+63 st`, centro `64`, bipolar)
     2. `Level` (`NRPN 26`, `0..127`)
     3. `Pan` (`NRPN 28`, `L64..C..R63`, centro `64`, bipolar)
     4. `Reverb` (`NRPN 29`, `0..127`)
     5. `Chorus` (`NRPN 30`, `0..127`)
     6. `Mute Grp` (`choice/select`: `Off`, `HH 1`, `HH 2`, `Perc 1`, `Perc 2`)
   - **Fase Avanzada (`expanded`, botón `Sliders` → inline en `ABDMCX0X` / `Drawer` derecho en `ABDRMC303`):**
     1. `Wave` (`RomplerWavePicker` sobre `roland_mc303.abdbank`)
     2. `Trigger` (`segmented`: `One-Shot` | `Gated`)
     3. `CUTOFF` (`20..20000 Hz`, log)
     4. `RESO` (`0..100 %`)
     5. `Attack` (`0..100 ms`, suavizado de transitorio)
     6. `Decay` (`10..4000 ms`, caída TVA)
     7. Acción `Reset Pad` (restaura los valores de fábrica de esa nota en el kit actual).
4. **Tarjeta 3 / Sub-vista Avanzada — Mini-Tabla "Kit Mixer Overview" (`mc303DrumKitOverview.js`):**
   - Tabla compacta con `content-visibility: auto` y toggle **`Solo editados / Todos los del Kit`**.
   - Columnas `tabular-nums`: `#Nota`, `Nombre / Onda`, `Pitch`, `Level`, `Pan`, `Rev`, `Cho`, botón `Reset` por fila y `Reset Kit` en cabecera. Hacer clic en una fila selecciona ese pad en el Inspector.

---

## 6. Contratos `CDD v2.0`, Puentes Nativo/WASM, Persistencia DAW y Bank Manager Zero-Iframe

### 6.1 Contrato `CDD v2.0` (`Contracts/roland_mc303_parameter_spec.json`)
- `schemaVersion: "2.0.0"`, usando únicamente los **5 tipos válidos**: `continuous | bipolar | integer | choice | boolean` (**prohibido** `type: "select"`).
- Todos los controles bipolares Roland usan `curve: "SymBipolar"` y `wireZeroCenter: 64`.
- Bloque `"performanceDeck"` obligatorio con 8 macros (`CUTOFF`, `RESO`, `Attack`, `Decay`, `Release`, `Vibrato`, `Reverb`, `Delay`) + `xyPad` (`CUTOFF` × `RESO`).
- Registrado en `Contracts/parameterSpecCatalog.js` y validado por `Contracts/Contracts.test.js`.

#### 6.1.1 Capa de Abstracción Obligatoria (`Contrato ↔ UI ↔ MIDI/SysEx/CC/NRPN ↔ DSP`)
Queda **terminantemente prohibido** hardcodear tablas `switch(cc)`, offsets SysEx crudos o fórmulas de conversión dentro de la UI o del DSP. Todo el flujo se gobierna por ambos contratos:
```text
UI (UnitKit v2)
   ↕  EnginePanelBridge + MidiTranslationEngine (Wire <-> Norm <-> Domain desde roland_mc303_parameter_spec.json)
WebViewBridgeClient (window.__ABD_BRIDGE__ / WASM)
   ↕  HardwareProfileHydrator (hidrata roland_mc303.json en runtime C++)
ISoundEngine::setParamByKey / loadSysExPatch + NrpnCodec
```
**Consumidores reales de `roland_mc303.json` y `roland_mc303_parameter_spec.json`:**
1. `HardwareProfileHydrator` (C++): mapea CC, NRPN y SysEx DT1 hacia `SemanticRoleHash` sin tablas fijas.
2. `MidiTranslationEngine` (JS/TS): traduce `Wire ↔ Norm ↔ Physical Domain` en la WebUI.
3. `Scripts/registry/cli.mjs`: genera `ParameterRegistry.gen.h` y `registry.gen.js` desde el esquema.
4. `PerformanceDeck`: lee el bloque `"performanceDeck"` para macros y `xyPad`.
5. `UnifiedBankModal`: recibe `hardwareContracts: [rolandMc303Contract]` para validar bancos, categorías y transferencias MIDI/SysEx.

### 6.2 Puente Dual-Host WebUI (`WebViewBridgeClient.js` + `BaseWasmAudioBridge.js`)
En `WebUI/src/main.js` (`< 150` líneas):
- Usar `detectNativeHost()` y `createWebViewBridgeClient` (`@abdsynths/shared/utils`).
- **En host nativo (`window.__ABD_BRIDGE__.isNative === true`):** **NO** instanciar `AudioContext` ni WASM. Enrutar parámetros normalizados `[0..1]`, notas, estado JSON y gestos de 4 saltos (`createGestureTracker` con cierre en `pointerup`/`pointercancel`/`blur`/`visibilitychange`) directamente a `window.__ABD_BRIDGE__`.
- **En navegador (WASM):** Instanciar subclase mínima de `BaseWasmAudioBridge` + `BaseWasmWorkletProcessor` (con vistas `HEAPF32.subarray()` cacheadas en init, auto-unlock en primer gesto + botón `Audio ON` y transferencia de `roland_mc303.abdbank` vía `loadBankFromMemory`).

### 6.3 Plantillas CMake Obligatorias (Nativo `dry/` y `wasm/`)
**Regla crítica de orden:** `CMAKE_OSX_ARCHITECTURES`, `project(...)`, `CMAKE_MSVC_RUNTIME_LIBRARY` y `set(ABDSHARED_BUILD_PLUGINWRAPPER ON ...)` van **antes** de `add_subdirectory("../../ABDShared/Code" ...)`. Nunca hacer `include(PluginWrapper.cmake)` antes de `project(...)`.

```cmake
# dry/CMakeLists.txt
cmake_minimum_required(VERSION 3.22)
if(APPLE AND NOT DEFINED CMAKE_OSX_ARCHITECTURES)
    set(CMAKE_OSX_ARCHITECTURES "x86_64;arm64" CACHE STRING "Universal Binary" FORCE)
endif()
project(ABDRMC303 VERSION 0.1.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
if(MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

set(ABDSHARED_BUILD_AUTOUPDATER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_BANKMANAGER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_AUDIOCOMPARATOR OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_PLUGINWRAPPER ON CACHE BOOL "" FORCE)
add_subdirectory("${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code" "${CMAKE_BINARY_DIR}/ABDShared_build")

set(MC303_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")
include("${MC303_ROOT}/DspSources.cmake")

add_library(abdrmc303_engine STATIC
    ${MC303_PURE_DSP_SOURCES}
    "${MC303_ROOT}/Source/Plugin/Mc303PluginAdapter.cpp"
)
if(MSVC)
    target_compile_options(abdrmc303_engine PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(abdrmc303_engine PRIVATE -Wall -Wextra -Wpedantic)
endif()
target_link_libraries(abdrmc303_engine PUBLIC
    ABDShared::Mc303Synth ABDShared::SynthEngines ABDShared::SynthCore ABDShared::PluginWrapper
)

abd_add_synth_plugin(
    TARGET ABDRMC303
    OUTPUT_NAME "ABDRMC303"
    ENGINE_LIB abdrmc303_engine
    WEBUI_DIST_DIR "${MC303_ROOT}/WebUI/dist"
    WEBUI_SOURCE_DIR "${MC303_ROOT}/WebUI"
    BUNDLE_IDENTIFIER "com.abdsynths.abdrmc303"
    BUNDLE_VERSION "0.1.0"
    VST3_TUID "414244534D33303353594E5448303031"
    AU_MANUFACTURER_NAME "ABD Synths"
    AU_MANUFACTURER_CODE "ABDS"
    AU_SUBTYPE_CODE "M303"
)
```

```cmake
# wasm/CMakeLists.txt
cmake_minimum_required(VERSION 3.22)
project(ABDRMC303_Wasm VERSION 0.1.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_subdirectory("${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code" "${CMAKE_BINARY_DIR}/ABDShared_build")
include("${CMAKE_CURRENT_LIST_DIR}/../DspSources.cmake")
include("${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code/PluginWrapper/WasmWrapper.cmake")

add_library(abdrmc303_wasm_engine STATIC
    ${MC303_PURE_DSP_SOURCES}
    "${CMAKE_CURRENT_LIST_DIR}/../Source/Plugin/Mc303PluginAdapter.cpp"
)
target_link_libraries(abdrmc303_wasm_engine PUBLIC ABDShared::Mc303Synth ABDShared::SynthEngines ABDShared::SynthCore)

abd_add_wasm_plugin(
    TARGET abdrmc303_dsp
    OUTPUT_NAME "abdrmc303_dsp"
    ENGINE_LIB abdrmc303_wasm_engine
    INITIAL_MEMORY 33554432
)
```

### 6.4 Componentes Transversales y Cascada CSS en `ABDRMC303` Standalone
- **Componentes obligatorios:** `SynthNavBar` (`responsive: true`, `createHistoryManager` Undo/Redo `maxSteps: 50`, `350 ms`, excluyendo `gate`), Canal MIDI `1..16`, `GlobalSettingsModal` (`Ctrl+,`), `DiagnosticProbeModal`, `LiveSysExInspector` (`Ctrl+I`), `UnifiedBankModal` Zero-Iframe (`Ctrl+B`, `createWorkspaceStorageDriver` + `banksRootDir` según `ADR-011`), `PerformanceDeck`, `CompactStereoVu` (`peakL`/`peakR` en `rAF`), `Scope` (`@abdsynths/scope` + `ScopeTap` SPSC) y `AboutDialog` (`AbortController` 10 s).
- **Cascada CSS obligatoria:** importar `@abdsynths/midi-keyb/keyboard.css` **ANTES** de `@abdsynths/shared/styles/core` + `mc303.css` / `mc303-light.css`. Textura única `bg_tile512.webp` (prohibido `bg_neutral.webp`). `user-select: none` en chasis y `user-select: text` en inputs.

### 6.5 Control de Hardware Externo (`ABDRMC-303` Standalone → MC-303 Física en Modo Módulo)
- **Direccionalidad real del hardware:**
  - **Tiempo real (knobs): unidireccional (`PC → MC-303`).** En Modo Módulo la MC-303 desactiva el panel frontal (salvo el volumen maestro) y en Modo Groovebox (Normal) tampoco transmite CC ni NRPN al girar sus potenciómetros.
  - **Retorno desde la MC-303:** autodetección vía `Identity Reply` (`F0 7E 7F 06 01 F7`) y **volcados SysEx *dump* bidireccionales (`Send DT1` / `Fetch RQ1`)** en la versión Standalone.
- **Transporte DRY obligatorio:** Usar `WebMidiService` + `WebMidiDiscovery` (`Utils/Midi/`) + `Utils/HardwareSync/` (`sysExAssembler.js`) en WebUI y `ABDShared::HardwareMidiDetect` (`LibreMidiHardwareBackend.h`, 0 JUCE) + `ABDShared::HardwareDrivers` en C++ nativo. Prohibido crear bridges MIDI ad-hoc.
- **Modos de destino en HUD/NavBar:** Selector `DSP Interno (INT)` / `Hardware MC-303 (EXT)` / `Espejo (A+B)` con *rate-limiting* de salida MIDI (`30–50 ms` tras `Bank Select + PC` o `SysEx` para no saturar el búfer MIDI de la MC-303).
- **Botón dedicado `Sound Module Mode` (`Modo Módulo`):** Visible en el HUD / Top Bar y en el menú `Hardware / MIDI`. Al pulsarlo:
  - Envía la trama SysEx DT1 de activación de Modo Módulo (calculando el checksum Roland 7-bit dinámicamente con `SysExCodec`, nunca hardcodeado — referencia Roland MC-303 DT1 `F0 41 <devId> 00 03 12 00 40 00 7F 00 <chk> F7` / GS System Mode Set `F0 41 <devId> 42 12 40 00 7F 00 41 F7`) seguida de `GM System On` (`F0 7E 7F 09 01 F7`, pausa `50–100 ms`).
  - Muestra un aviso en `NoticeService` confirmando el envío e indicando el respaldo físico (encender manteniendo pulsado `PLAY MODE` / `PLAY + PART SELECT`) si la unidad no conmuta por SysEx en caliente *(verificar respuesta exacta en Fase 0/7)*.
- **Volcados Dump Bidireccionales (`Send DT1` / `Fetch RQ1`):**
  - `ABDRMC-303` Standalone soporta envío y recepción de volcados SysEx integrados con `UnifiedBankModal` (`hardwareTransferModal.js`) y `Utils/HardwareSync/sysExAssembler.js`.
  - Consume directamente el bloque **`bankManagement.sysexProtocol`** que ya está completo en `ABDShared/Contracts/roland_mc303.json`: `manufacturerIdHex: "41"`, `modelId: "00 03"`, `dumpCommandHex: "12"` (`DT1`), `requestCommandHex: "11"` (`RQ1`), `checksumAlgorithm: "ROLAND_7BIT"`, `encoding: "7_TO_8_BIT"`, `supportsEditBuffer: true`, `interMessageDelayMs: 25`, `dumpTimeoutMs: 3500`, `midiDefaultDeviceIdHex: "10"`. *(Validar en Fase 0/7 las direcciones de memoria concretas que responde la unidad física ante `RQ1` en Modo Módulo.)*
- **Modo Groovebox (Normal) vs Modo Módulo:** En modo Normal el secuenciador interno gobierna las 8 partes (notas y *clock* si MIDI TX está activo, sin CC/NRPN de knobs); en **Modo Módulo** los 16 canales MIDI (Ch 10 batería) responden limpiamente a Bank Select, PC, CC, NRPN y SysEx.

### 6.6 Cumplimiento 100 % del Checklist MCD de Modernización (`ESTUDIO_UX_NAVBAR_UTILIDADES_CONTRATOS_SUITE.md` §6.1)
- **`SynthNavBar` (`SYNTH_NAVBAR.md §11`):** Submenús de 2 niveles para multi-formato (`Archivo -> Importar > ...`, `Exportar > ...`), preferencia por importador inteligente unificado, `onOpenBackup` (Backup/Restauración CAS en menú `File`, `ADR-011`) y `Help -> Check for Updates...`.
- **Top LCD Bar (`createLcdPanel` / `mountUniversalLcd`):** Botones rápidos `<`, `>`, `INIT`, `PANIC`, `RND`, `CMP`, `SAVE` compartiendo el único `DisplayStateBus`.
- **Cajón lateral derecho:** Usar **`createBlockDrawer`** (`Components/UnitKit/unitBlockDrawer.js` sobre `createDrawer`) mostrando controles primarios + avanzados + compartidos sincronizados.
- **Teclado inferior (`@abdsynths/midi-keyb`):** Siempre anclado abajo, **colapsable**, con octavas, ruedas Pitch/Mod y `setPlayableNotes` en modo Drum Kit.
- **`GlobalSettingsModal` (`WebFrame v2`):** Audio Output Device, Sample Rate, Buffer Size, modo DAW, idioma, apariencia, familia de tema, puertos MIDI y directorio único **`<SuiteWorkspaceRoot>` en disco (sin fallback silencioso a IndexedDB)**.
- **Avisos y Drag & Drop:** `NoticeService` (`Components/NoticeService/`, `aria-live="polite"`) + `FileDropRouter` (`Utils/FileDropRouter.js` para `.abdbank`, `.abdpreset`, `.syx`).
- **Registro completo de contratos:** `roland_mc303.json`, `roland_mc303_parameter_spec.json`, `parameterSpecCatalog.js` y **`hardwareIdentityCatalog.js`**.

### 6.7 Integración Detallada de Módulos Compartidos (`Portada`, `ABDBankManager`, `LcdDisplay` y `@abdsynths/midi-keyb`)
- **Portada `roland-mc303.webp` (`512 px`):**
  - La fuente canónica ya generada vive en `ABDShared/Assets/models/roland-mc303.webp` (`512×288 px`, `14.7 KB`), declarada en `engineMetadata.js` y `MODEL_COVERS` de `ABDMCX0X/vite.config.ts`, además de incluirse como `cover.webp` dentro de `roland_mc303.abdbank`.
  - **No** se guarda a mano en `<SuiteWorkspaceRoot>/_covers/`: `ABDBankManager` (`catalogAssetMirror.js`) la espeja automáticamente en el CAS `_covers/<hash>.webp` en tiempo de ejecución.
- **`ABDBankManager` Zero-Iframe (`ADR-011`):**
  - Montar `UnifiedBankModal` (`@abdsynths/shared/components/BankManager/unifiedBankModal.js`) con `createWorkspaceStorageDriver()` (`Utils/BanksStorage/` — `NativeFsDriver` vía `BanksWorkspaceService` en CHOC nativo y `WebFsAccessDriver` en navegador sobre `<SuiteWorkspaceRoot>`, sin fallback silencioso a IndexedDB).
  - Pasar únicamente `hardwareContracts: [rolandMc303Contract]` y `scopeModels: ['roland_mc303']` (prohibido cargar `allModelContracts`, prohibido `iframe` o `sync_bankmanager.js`). Conectar `hardwareTransferModal.js` (`Send DT1` / `Fetch RQ1`) y `workspaceBackupModal.js` (`onOpenBackup` en menú `File`).
- **`LcdDisplay` (`ABDShared/Components/LcdDisplay/`):**
  - Instanciar **un único `createDisplayStateBus()`** (`P0..P4` con filtro anti-eco `origin: 'engine_echo'`) compartido entre la Top LCD Bar (`createLcdPanel` / `mountUniversalLcd(..., { variant: 'character' })` + `<`, `>`, `INIT`, `PANIC`, `RND`, `CMP`, `SAVE`) y `Mc303EnginePanel` (`mountUniversalLcd(..., { variant: 'strip' })` en `ABDMCX0X`).
  - Tipografía `--font-lcd` con `tabular-nums`, sin `innerHTML` (XSS-safe) y usando exclusivamente `--color-lcd-bg`, `--color-lcd-text` y `--color-lcd-border` dentro de `.abd-kit-lcd`.
- **`@abdsynths/midi-keyb` (`ABDShared/Code/MidiKeyboard/`):**
  - Anclado en la 4.ª banda inferior del layout `100vh` (**colapsable**, altura fija obligatoria `height: 155px` en `.keyboard-container` para WebView2), con ruedas Pitch/Mod (ocultas `< 640px`), `OCT +/-`, `ALL OFF` (`onPanic -> allNotesOff`) y `SUSTAIN`.
  - Opciones obligatorias: `fixedOctaves: true`, `enableQwerty: true`, `enableAccessibility: true`, `enableHold: false` y `enableRetrig: false` en WebView seguro, limpieza en `pointercancel`/`blur`/`visibilitychange` + watchdog C++.
  - En modo `Drum Kit` llamar a `keyboard.setPlayableNotes(populatedNotes)` y al volver a `Tone` llamar a `keyboard.setPlayableNotes(null)`. Importar `@abdsynths/midi-keyb/keyboard.css` **antes** de `@abdsynths/shared/styles/core`.
- **`0 % JUCE`, `AutoUpdater`, Seguridad (`S1..S12`) y Equipo Limpio (`Acta_T7.5`):**
  - **0 % JUCE:** Prohibido cualquier `#include <juce_*>`, `APVTS` o `juce_add_plugin`; 100 % `ABDShared::PluginWrapper` (`CLAP`/`VST3`/`VST2`/`AUv2`/`Standalone` + `WasmWrapper.cmake`).
  - **`AutoUpdater` centralizado (`AUTO_UPDATER_RELEASES.md`):** Manifiesto `manifests/abdrmc303.json` en `ajabadia/ABDSynths-releases`, consumido por `AboutDialog` (`AbortController` 10 s + estado offline explícito + `Retry`).
  - **Seguridad (`SECURITY_STANDARDS.md` `S1..S12`):** `0` `eval`/`new Function`/`document.write`, `escHtml`/`textContent`, validación `std::isfinite` y rangos en frontera C++ ↔ WebView, `Path.resolve(strict=True)` anti-symlink/Zip-Slip en scripts, y cota física `<= 256 MB` en carga de muestras `.abdbank`.
  - **Equipo Limpio (`CLEAN_MACHINE_VERIFICATION_CHECKLIST.md`, `Acta_T7.5`):** Verificar `dumpbin /DEPENDENTS` sin `WebView2Loader.dll` externo, `strings` sin `D:\desarrollos` ni `__FILE__`, y `UserDataFolder` aislado por PID en `%APPDATA%`.

---

## 7. Tabla Anti-Regresión: Los 20 Fallos de `ABDMikroVius` Prohibidos en `ABDRMC303`

| # | Checklist | Qué falló en `ABDMikroVius` | Solución obligatoria en `ABDRMC303` |
|---|---|---|---|
| 1 | `A-01 / B-01` | `kSpecs` y `switch(cc)` hardcodeados, búsqueda O(N) y JSON manual | `cli.mjs` codegen + `PluginEngineBase` + `FlatParamStore<N>` O(1) + `choc_JSON.h` + `HardwareProfileHydrator` |
| 2 | `A-03` | 5 ficheros C++ `> 300 L` y `main.js` de `199 L` | Dividir desde Día 1: C++ `< 280 L`, WebUI `< 200 L`, `main.js < 150 L` |
| 3 | `A-05` | `mikrovius.webp` a `256px` y olvido de `ABDMCX0X/dry/CMakeLists.txt` | `roland-mc303.webp` a `512px` exactos y enlace en los **3** CMake de `ABDMCX0X` |
| 4 | `B-02 / D-05 / D-07` | `main.js` siempre arrancaba WASM ignorando `window.__ABD_BRIDGE__`, sin gestos ni `bridge-protocol.json` | `createWebViewBridgeClient` + `createGestureTracker` (4 saltos) + `bridge-protocol.json` |
| 5 | `B-03` | Sin `CLAP_EXT_LATENCY`, `CLAP_EXT_TAIL` ni `processBlockBypassed` | Declarar cola realista (`3.5 s`) y alimentar ceros en bypass |
| 6 | `B-05` | Sin `DspSources.cmake`, `INITIAL_MEMORY=16MB` y `subarray()` en `process()` | `DspSources.cmake` único + `WasmWrapper.cmake` (`32 MB`) + `BaseWasmWorkletProcessor` |
| 7 | `B-06` | Sin `PhaseReal` / `ABD_EMBEDDED_*` | `PhaseReal` y memoria estática pre-alocada en voces |
| 8 | `C-01 / C-02` | Allocs en `loadSysExPatch`, sin `static_assert(is_trivially_copyable_v)` ni test 500 bloques | `static_assert` en structs POD + CTest con `RtAllocationGuard` (`0` allocs / 500 bloques) |
| 9 | `C-03 / C-04` | Sin FTZ/DAZ, sin `!isfinite` auto-heal, `startNote()` sin `filter.reset()` y `libm` en hot-path | `DspMath.h` + reset completo de filtro/envolventes en robo de voz + Circuit Breaker |
| 10 | `C-06` | Tablas ROM incrustadas en C++ | `0` arrays de ROM en C++; presets/splits/ondas viven en `roland_mc303.abdbank` |
| 11 | `C-07` | Eventos no sample-accurate y sin NRPN en C++ | Despacho por `samplePosition` + `NrpnCodec.h` |
| 12 | `C-15 / F-06..F-14` | Faltaban `DiagnosticProbe`, `LiveSysExInspector`, `Scope`, `PerformanceDeck` y `CompactStereoVu` | Integrarlos todos desde `ABDShared` |
| 13 | `D-01 / D-02` | `type: "select"`, sin `SymBipolar`, sin `"performanceDeck"` ni `parameterSpecCatalog.js` | Validar `CDD v2.0` con `Contracts.test.js` y `cli.mjs --check` |
| 14 | `E-01 / E-07 / E-11` | Bundle CSS `371 KB`, `bg_neutral.webp` `1.95 MB`, `keyboard.css` tras adaptador | `@abdsynths/shared/styles/core`, solo `bg_tile512.webp`, `keyboard.css` **antes** de `core` |
| 15 | `E-03 / E-06` | Contraste WCAG `< 4.5:1`, solo `8/21 --kbd-*` y falta de `user-select: none` | Test WCAG `>= 4.5:1`, `21 --kbd-*` + `16 --scope-*` completos y `user-select: none` |
| 16 | `E-08` | SVGs `16x16` inline ad-hoc en navbar | Iconos `24x24` SSOT de `ABDShared/Assets/icons/` |
| 17 | `F-01` | `AudioMidiSettingsModal` antiguo fuera de `WebFrame v2` | `GlobalSettingsModal.js` + `ThemeManager.js` sobre `WebFrame v2` |
| 18 | `F-05` | Top LCD Bar y LCD del panel desconectados | Única instancia compartida de `DisplayStateBus` con filtro `origin: 'engine_echo'` |
| 19 | `F-07` | Store paralelo `localStorage` sin Bank Manager | `UnifiedBankModal` Zero-Iframe (`ADR-011`) + `createWorkspaceStorageDriver` |
| 20 | `G-01 / G-02 / I-02` | `CUTOFF -> Corte`, falta de `initI18n()`, ruta `D:/...` en test C++ y sin `pluginval` nivel 10 | `initI18n()` + `html.lang`, `collectLocaleKeys(en)==collectLocaleKeys(es)`, rutas relativas y `pluginval` nivel 10 |

---

## 8. Plan de Implementación Secuencial (Fases 0 a 6) con Comandos de Verificación (`DoD`)

1. **Fase 0 — Empaquetado de `roland_mc303.abdbank`:**
   - Capturar ondas PCM limpias con `ABDAudioLab` usando los artefactos ya generados en `ABDRMC303/`:
     - `mc303_preset_pcm_mapping.json` (**449/449** tonos válidos emparejados al 100 % de forma determinista desde la tabla ROM `IC7 @ 0x22F76` —448 + `GUN_SHOT` en `PC 127`— con `MSB/LSB/PC`, nombres de `Roland MC-303grv.ins` y controladores oficiales).
     - `manifest_mc303_melodic.json` (561 capturas de las 119 ondas solitarias por *key split*).
     - `mc303_layered_waves_analysis.json` (análisis de las 22 ondas solo-en-capas, 18 aislables vía onda compañera solitaria).
     - `mc303_drum_kits_factory.json` (12 kits, 1.320 slots, `muteGroup` y defaults) y `manifest_mc303_drums.json` (298 golpes únicos deduplicados en Canal 10).
   - Empaquetar `ZIP_STORED` con `ABDNeuModMakr` (`nmm_bank_build` + `nmm_bank_validate`).
2. **Fase 1 — Contratos `CDD v2.0` y Codegen:**
   - Crear `roland_mc303_parameter_spec.json`, validar `roland_mc303.json`, registrar en `parameterSpecCatalog.js` y generar `ParameterRegistry.gen.h` + `registry.gen.js`.
   - *DoD:* `node ../ABDShared/Scripts/registry/cli.mjs --input Source/State/parameters_schema.json --cpp Source/Generated/ParameterRegistry.gen.h --js WebUI/src/contracts/registry.gen.js --namespace ABDRMC303::Registry --check` y `npx vitest run Contracts/Contracts.test.js` en verde.
3. **Fase 2 — Núcleo DSP C++20 `ABDShared::Mc303Synth`:**
   - Implementar `Mc303Types.h` y `Mc303SoundEngine{,.h,.cpp,Params.cpp,Render.cpp}` + `Mc303SoundEngineTests.cpp`.
   - *DoD:* `ctest --test-dir build --output-on-failure -R Mc303` en verde (incluyendo `RtAllocationGuard` `0` allocs / 500 bloques).
4. **Fase 3 — WebUI `UnitKit v2` en `ABDShared/Components/SynthEngines/Mc303/`:**
   - Implementar `mc303ParamSpecs.js`, `mc303Types.d.ts`, `mc303Blocks.js`, `mc303UnifiedBindings.js`, `mc303DrumMapView.js`, `mc303DrumKitOverview.js`, `Mc303EnginePanel.js` y `roland-mc303.webp` (`512px`), reutilizando los temas ya existentes `mc303.css` y `mc303-light.css`.
   - *DoD:* `npx vitest run Components/q2-guard-test.test.js tests/unitKitAndShell.test.js tests/mc303EnginePanel.test.js` en verde.
5. **Fase 4 — Integración en `ABDMCX0X`:**
   - Registrar `kMc303TypeIndex = 20` en `McxEngineRegistry`, `McxParamRouter.h`, `McxHardwareInbound.cpp`, los 3 `CMakeLists.txt` (`CMakeLists.txt`, `dry/CMakeLists.txt`, `wasm/CMakeLists.txt`) y `MODEL_COVERS` en `vite.config.ts`.
   - *DoD:* `wasm\build_wasm.bat`, `npx vite build` y `build.bat full` en verde.
6. **Fase 5 — Host Standalone / Plugin / WASM `ABDRMC303`:**
   - Crear `DspSources.cmake`, `Mc303PluginAdapter.{h,cpp}`, `dry/CMakeLists.txt`, `wasm/CMakeLists.txt`, `WebUI/src/main.js` (`< 150 L`) y los 4 docs raíz (`README.md`, `CHANGELOG.md`, `ROADMAP.md`, `HANDOFF.md`).
   - *DoD:* `cmake -S dry -B build-dry -DABD_AUTO_BUILD_WEBUI=ON` + build de `ABDRMC303_CLAP`, `ABDRMC303_VST3`, `ABDRMC303_VST2`, `ABDRMC303_Standalone` y `wasm\build_wasm.bat` en verde.
7. **Fase 6 — QA Final, Seguridad y `pluginval` Nivel 10:**
   - *DoD:* `security_scan.mjs` (`0` hallazgos), `verify_embedded_bundle.mjs`, `dumpbin /DEPENDENTS` (sin `WebView2Loader.dll` externo), `npx vitest run tests/accessibility.test.js tests/i18n.test.js` y `pluginval.exe --strictness-level 10 --skip-gui-tests --timeout-ms 120000` en verde con informe no vacío.
8. **Fase 7 — Tanda de Medición y Validación Hardware-vs-Plugin (`ABDAudioLab` CLI/MCP):**
   - Con la MC-303 física conectada vía Roland MX-1, ejecutar una batería reproducible (`audiolab_run_manifest` sobre `manifest_mc303_validation.json`) comparando `audiolab_capture_hardware` (`contract: roland_mc303.json`) frente a `audiolab_render_vst3` (`ABDRMC303.vst3`):
     - **Presets de referencia** (cromáticos de 1 y 2 parciales + Drum Kits): comparación espectral/temporal con `audiolab_compare_audio`.
     - **Filtro TVF (`TC6116`):** barridos de `CUTOFF` y `RESO` con `audiolab_measure_transfer` y `audiolab_measure_nonlinear` (tolerancias Clean-Room: `cutoff <= 3%`, `resonance <= 5%`).
     - **Envolventes TVA/TVF y Vibrato LFO:** validación de `Attack`/`Decay`/`Release` con `audiolab_measure_envelope` (`<= 10%`) y `Rate`/`Depth`/`Delay` con `audiolab_measure_modulation` (`<= 3%`).
     - **Efectos de Sistema (Reverb, Chorus y 3-Tap Delay):** medición de los 8 modos Reverb (`audiolab_measure_reverb`), 8 modos Chorus (`audiolab_measure_modulation`) y 10 macros 3-Tap Delay (`audiolab_measure_delay`, tolerancia `<= 5%`), archivando el informe de regresión.
