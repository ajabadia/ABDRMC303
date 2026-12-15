# Acta T7.5 — Verificación QA, Seguridad y `pluginval` Nivel 10 (`ABDRMC-303`)

- **Fecha:** `2026-12-14`
- **Versión:** `0.1.0`
- **Producto:** `ABDRMC303` (`com.abdsynths.abdrmc303` / `mc303_synth`)

## 1. Resultados de Gates Automáticos

| Gate | Comando / Herramienta | Resultado |
| :--- | :--- | :--- |
| Contratos CDD v2.0 & Codegen | `ABDShared/Scripts/registry/cli.mjs --check` + Vitest `Contracts.test.js` | **PASS** (`20/20`) |
| Motor DSP C++20 (`Mc303SoundEngine`) | `ABDShared` `ctest -C Release -R Mc303` (`RtAllocationGuard`) | **PASS** (`19/19`, `0` allocs RT) |
| Panel `UnitKit v2` & Guard Q2 | `ABDShared` `npx vitest run tests/mc303EnginePanel.test.js Components/q2-guard-test.test.js` | **PASS** (`6/6`) |
| Adaptador Nativo & DAW Roundtrip | `ABDRMC303` `ctest --test-dir build_headless -C Release` (`Mc303PluginAdapterTests`) | **PASS** (`1/1`, `0` allocs RT) |
| Accesibilidad & i18n WebUI | `ABDRMC303` `npx vitest run tests/accessibility.test.js tests/i18n.test.js` | **PASS** (`6/6`, `main.js < 150` L, `0 #hex`) |
| Bundle Embebido Standalone | `verify_embedded_bundle.mjs --binary build-dry\Release\ABDRMC303.exe --require index.html --require assets/` | **PASS** (`5,756,928` bytes) |
| Escaneo de Seguridad | `node ..\ABDShared\Scripts\qa\security_scan.mjs --root .` | **PASS** (`0 violations`) |
| Dependencias DLL (`0 % JUCE`) | `dumpbin /DEPENDENTS build-dry\Release\ABDRMC303.vst3` | **PASS** (`ole32.dll`, `SHELL32.dll`, `USER32.dll`, `KERNEL32.dll`) |
| `pluginval` Nivel 10 | `pluginval.exe --strictness-level 10 --skip-gui-tests --timeout-ms 120000 --validate build-dry\Release\ABDRMC303.vst3` | **SUCCESS** |

## 2. Conclusión
Todos los gates de software (`Track S`: `T1..T7`) quedan en verde. Pendiente únicamente la convergencia con hardware físico (`Track H`: `T0.1`, `T0.2`, `T0.3` y `T8` con `ABDAudioLab`).
