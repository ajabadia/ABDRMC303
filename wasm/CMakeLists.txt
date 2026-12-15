cmake_minimum_required(VERSION 3.22)
project(ABDRMC303_WASM LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../ABDShared/Code")
set(ABDSHARED_BUILD_SYNTHCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_SYNTHENGINES_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPEFFECTS_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREMIDIDETECT OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_BANKMANAGER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_PLUGINWRAPPER OFF CACHE BOOL "" FORCE)

add_subdirectory("${ABDSHARED_CODE_DIR}" "${CMAKE_BINARY_DIR}/ABDShared_build")
include("${ABDSHARED_CODE_DIR}/PluginWrapper/WasmWrapper.cmake")
include("${CMAKE_CURRENT_SOURCE_DIR}/../DspSources.cmake")

add_library(abdrmc303_engine STATIC ${ABDRMC303_ADAPTER_SOURCES})
target_include_directories(abdrmc303_engine PUBLIC
    "${ABDSHARED_CODE_DIR}"
    "${ABDSHARED_CODE_DIR}/../SDKs/choc"
)
target_compile_definitions(abdrmc303_engine PUBLIC __EMSCRIPTEN__=1)
target_compile_options(abdrmc303_engine PRIVATE -ffp-contract=off)
target_link_libraries(abdrmc303_engine PUBLIC
    ABDShared::Mc303Synth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DiagnosticProbe
)

abd_add_wasm_plugin(
    TARGET abdrmc303_dsp
    OUTPUT_NAME abdrmc303_dsp
    ENGINE_LIB abdrmc303_engine
    INITIAL_MEMORY 33554432
)
