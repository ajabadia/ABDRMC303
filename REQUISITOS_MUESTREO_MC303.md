# Requisitos de Muestreo — Roland MC-303 (`ABDRMC303`)

## 1. Cadena de Hardware y Señal
- **Roland MC-303 en Modo Módulo (Sound Module Mode)**:
  - Encender manteniendo pulsados `PLAY` + `PART SELECT`.
  - Volumen maestro al **75%–80%** (aprox. las 2–3 en punto) para evitar saturación en la etapa analógica de salida.
- **Roland MX-1**:
  - Modo **EXT (External)** (mantener `GAIN` al encender), **MASTER FX apagado**.
  - Entradas **1 y 2 (mono)** paneadas totalmente a L y R, con faders en `0 dB` (unity).
  - Frecuencia de muestreo: **48 kHz / 24-bit** (la ROM interna de la MC-303 trabaja a 32 kHz).
  - Cables TS cortos y no balanceados.
  - Calibración inicial de ganancia: ajustar `GAIN` en la MX-1 para que un sonido fuerte (ej. Saw Lead con `CC 7 = 127`) marque entre **-6 dBFS y -3 dBFS**.

---

## 2. Calibración y Automatización (CLI / MCP)
1. **Suelo de ruido (*Noise Floor*)**: Grabar 2 s de silencio tras `CC 120` (All Sound Off) para fijar el umbral exacto en dBFS de recorte de silencios.
2. **Latencia Round-Trip (MIDI → Audio)**: Disparar un golpe percusivo de ataque instantáneo (ej. Rimshot/Closed Hat en canal 10) y medir los ms entre el `Note On` y el primer pico sobre el suelo de ruido.
3. **Temporización MIDI**:
   - Enviar **GM System On** (`F0 7E 7F 09 01 F7`) al preparar cada patch/kit y esperar **50–100 ms**.
   - Tras cada `Bank Select (CC 0 / CC 32)` + `Program Change`, esperar **30–50 ms** antes del `Note On`.
   - Enviar `CC 120` (**All Sound Off**) entre tomas para liberar las 28 voces de polifonía.
4. **Normalización dinámica de ganancia**: Si un patch/nota supera `-1.0 dBFS`, bajar `CC 7` (o `CC 26` en drums) y regrabar hasta quedar entre `-6.0 dBFS` y `-2.0 dBFS`.

---

## 3. Requisitos para Drum Kits (Canal 10)
Para poder reproducir en software (`ABDMCX0X`) la edición de **Pan, Volume, Reverb, Pitch, Attack y Decay** sobre cada sonido de batería:

### Configuración neutra obligatoria antes de grabar cada instrumento
- **Pitch (Coarse)** (`CC 99 = 24`, `CC 98 = <nota>`): **64** (centro / 0 semitonos).
- **TVA Level (Volume)** (`CC 99 = 26`, `CC 98 = <nota>`): **127** (máximo, salvo que clipee; en ese caso bajar lo mínimo necesario).
- **Panpot (Pan)** (`CC 99 = 28`, `CC 98 = <nota>`): **64** (50% / centro).
- **Reverb Send** (`CC 99 = 29`, `CC 98 = <nota>`): **0** (0% / seco).
- **Chorus / Delay Send** (`CC 99 = 30`, `CC 98 = <nota>`): **0** (0% / seco).
- **Attack / Decay** (globales de parte: `CC 99 = 1, CC 98 = 99` y `CC 98 = 100`): **64** (neutro), dejando *tail* suficiente en la grabación para capturar la caída natural completa del sonido.

### Deduplicación y Fichero de Configuración de Fábrica
- **No regrabar sonidos duplicados**: De los 1.320 slots totales repartidos en los 12 kits (`Roland MC-303drm.ins`), la deduplicación reduce la captura a **298 ondas únicas**.
- **Artefactos generados en `ABDRMC303/`**:
  - [mc303_drum_kits_factory.json](mc303_drum_kits_factory.json): configuración de fábrica por kit (`MSB/LSB/PC`, 12 kits, `drumWaveId`, `muteGroup` y defaults neutros) + nombres oficiales de `Roland MC-303drm.ins`.
  - [manifest_mc303_drums.json](manifest_mc303_drums.json): manifiesto listo para `ABDAudioLab` con las **298 capturas únicas** en Canal 10 y NRPN neutros (`pitch=64, level=127, pan=64, reverb=0, chorus=0`).

---

## 4. Requisitos para Tonos Melódicos / Synth (Replicación de ROM PCM)
El objetivo no es samplear los 448 presets, sino **replicar las ondas PCM base de la ROM** para que el motor de `ABDMCX0X` sintetice encima (TVF, TVA, LFO, efectos) igual que la MC-303 original:

- **Deduplicación por Waveform (no por Preset)**: Mapear qué presets exponen cada onda PCM base de la ROM de forma aislada (usando las tablas de la ROM del S.O.) para no grabar la misma onda varias veces.
- **Aislamiento de capa única**: Evitar presets con 2 capas/tonos mezclados (o silenciar la capa sobrante vía SysEx si el Modo Módulo lo permite) para capturar cada PCM pura sin *detune* ni *stack*.
- **Muestreo por zonas de *multisample* reales**: Grabar una nota representativa por cada zona de *split* de la onda en la ROM (1 zona en ondas synth simples; 2–5 zonas en instrumentos acústicos/multisampleados).
- **Neutralización de patch**:
  - `CC 74` (Cutoff): **127** (abierto al máximo)
  - `CC 71` (Resonance): **0**
  - `CC 73` (Attack): **0**
  - `CC 91` (Reverb): **0** y `CC 93` (Chorus): **0**
- **Dos estrategias de captura según tipo de onda**:
  - **Ondas cíclicas puras** (Saw, Square, Pulse, Sine, etc.): Capturar un tramo estable corto y extraer **1 ciclo exacto** (o unos pocos ciclos).
  - **Ondas con transitorio + *loop*** (Pianos, Bajos, Cuerdas, Órganos, Voces): Clasificación automática **One-Shot** vs **Sostenido** (RMS 100–300 ms vs 2000–2500 ms) y búsqueda de *loop points* por **cruce por cero ascendente + correlación cruzada**, incrustando nota raíz y *loop* en el chunk `smpl` del WAV.
- **Registro**: Guardar los resultados y metadatos en `manifest.json`.
- **Artefactos generados en `ABDRMC303/`**:
  - [mc303_preset_pcm_mapping.json](mc303_preset_pcm_mapping.json): cruce determinista `IC7 @ 0x22F76` × `Roland MC-303grv.ins` (**449/449** tonos válidos —448 + `GUN_SHOT` en `PC 127`— con `MSB/LSB/PC` exactos y nombres oficiales de presets/controladores).
  - [manifest_mc303_melodic.json](manifest_mc303_melodic.json): manifiesto de **561 capturas** por *key split* para las 119 ondas expuestas en solitario.
  - [mc303_layered_waves_analysis.json](mc303_layered_waves_analysis.json): análisis de las **22 ondas solo-en-capas** (`18` con onda compañera solitaria para aislamiento/sustracción).

---

## 5. Especificación del Instrumento Destino
Las muestras capturadas con esta guía alimentan exclusivamente el banco dedicado **`roland_mc303.abdbank`** del motor específico **`mc303_synth`** (`ABDShared::Mc303Synth` / `ABDRMC303`), separado del `structured_rompler` general.

Consulta la arquitectura completa, controles en 2 fases, solución de Drum Maps y plan de implementación en [DEFINICION_SINTETIZADOR_MC303.md](DEFINICION_SINTETIZADOR_MC303.md).
