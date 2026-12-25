@echo off
setlocal enabledelayedexpansion

echo =======================================================
echo     ABDRMC-303 (ABDRMC303) - Standalone Build Pipeline
echo =======================================================

where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    if exist "%LOCALAPPDATA%\nvm\v24.21.0\node.exe" (
        set "PATH=%LOCALAPPDATA%\nvm\v24.21.0;%PATH%"
    ) else if exist "C:\Program Files\nodejs\node.exe" (
        set "PATH=C:\Program Files\nodejs;%PATH%"
    )
)

REM [1/6] Verify Parameter Registry codegen sync & line limits
if exist "..\ABDShared\Contracts\roland_mc303_parameter_spec.json" (
    echo [1/6] Checking Parameter Registry codegen sync...
    node "..\ABDShared\Scripts\registry\cli.mjs" --input ..\ABDShared\Contracts\roland_mc303_parameter_spec.json --cpp Source\Generated\ParameterRegistry.gen.h --js WebUI\src\contracts\registry.gen.js --namespace ABDRMC303::Registry --check
    if !ERRORLEVEL! neq 0 goto error_exit
)
if exist "..\ABDShared\Scripts\hygiene\audit_line_limits.py" (
    python "..\ABDShared\Scripts\hygiene\audit_line_limits.py" --root . --strict
    if !ERRORLEVEL! neq 0 goto error_exit
)

REM [2/6] Configure & build C++20 Headless Tests
if exist "CMakeLists.txt" (
    echo [2/6] Configuring ^& building C++20 Headless Tests...
    cmake -B build_headless -S .
    if !ERRORLEVEL! neq 0 goto error_exit
    cmake --build build_headless --config Release
    if !ERRORLEVEL! neq 0 goto error_exit
    ctest --test-dir build_headless -C Release --output-on-failure
    if !ERRORLEVEL! neq 0 goto error_exit
)

REM [3/6] Run WebUI Vitest suite
if exist "node_modules\.bin\vitest.cmd" (
    echo [3/6] Running WebUI Vitest suite...
    call "node_modules\.bin\vitest.cmd" run
    if !ERRORLEVEL! neq 0 goto error_exit
)

REM [4/6] Compile WebAssembly DSP module BEFORE Vite build
if defined SKIP_WASM (
    echo [4/6] WASM skipped ^(SKIP_WASM=1^).
) else if exist "wasm\build_wasm.bat" (
    echo [4/6] Compiling WebAssembly ^(WASM^) and deploying to WebUI...
    pushd wasm
    call build_wasm.bat
    set WASM_ERR=!ERRORLEVEL!
    popd
    if !WASM_ERR! neq 0 goto error_exit
) else (
    echo [4/6] wasm\build_wasm.bat not found.
    goto error_exit
)

REM [5/6] Build offline WebUI bundle (WebUI\dist)
if defined SKIP_WEBUI (
    echo [5/6] WebUI build skipped ^(SKIP_WEBUI=1^).
) else (
    if not exist "node_modules\.bin\vite.cmd" (
        echo [ERROR] node_modules\.bin\vite.cmd not found. Run 'pnpm install' in D:\desarrollos\ABDSynths.
        goto error_exit
    )
    echo [5/6] Building WebUI bundle ^(WebUI\dist^)...
    call "node_modules\.bin\vite.cmd" build
    if !ERRORLEVEL! neq 0 goto error_exit
    if exist "..\ABDShared\Scripts\webui\build_webui.mjs" (
        node "..\ABDShared\Scripts\webui\build_webui.mjs" --dist "WebUI\dist"
        if !ERRORLEVEL! neq 0 goto error_exit
    )
)

REM [6/6] Build native PluginWrapper targets (CLAP / VST3 / VST2 / Standalone)
echo [6/6] Building native PluginWrapper targets ^(CLAP / VST3 / VST2 / Standalone^)...
taskkill /F /IM ABDRMC303.exe >nul 2>nul
if defined CMAKE_GENERATOR (
    cmake -S dry -B build-dry -G "%CMAKE_GENERATOR%" -A x64
) else (
    cmake -S dry -B build-dry -A x64
)
if !ERRORLEVEL! neq 0 goto error_exit
cmake --build build-dry --config Release --target ABDRMC303_CLAP ABDRMC303_VST3 ABDRMC303_VST2 ABDRMC303_Standalone --parallel
if !ERRORLEVEL! neq 0 goto error_exit
if exist "..\ABDShared\Scripts\webui\verify_embedded_bundle.mjs" if exist "build-dry\Release\ABDRMC303.exe" (
    node "..\ABDShared\Scripts\webui\verify_embedded_bundle.mjs" --binary "build-dry\Release\ABDRMC303.exe" --require index.html --require assets/
    if !ERRORLEVEL! neq 0 goto error_exit
)

echo =======================================================
echo  [OK] ABDRMC303 Build ^& Verification Succeeded!
echo =======================================================
if /I "%1"=="nopause" exit /b 0
if /I "%2"=="nopause" exit /b 0
pause
exit /b 0

:error_exit
echo [ERROR] ABDRMC303 build pipeline failed.
if /I "%1"=="nopause" exit /b 1
if /I "%2"=="nopause" exit /b 1
pause
exit /b 1
