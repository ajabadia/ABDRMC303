cmake_minimum_required(VERSION 3.22)
project(ABDRMC303_Headless VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

enable_testing()

if(NOT ABDSHARED_CODE_DIR AND DEFINED ENV{ABDSHARED_CODE_DIR})
    set(ABDSHARED_CODE_DIR "$ENV{ABDSHARED_CODE_DIR}")
endif()
if(NOT ABDSHARED_CODE_DIR)
    set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_LIST_DIR}/../ABDShared/Code")
endif()
set(ABDSHARED_BUILD_SYNTHCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_SYNTHENGINES_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPEFFECTS_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREMIDIDETECT OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_BANKMANAGER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_PLUGINWRAPPER OFF CACHE BOOL "" FORCE)

add_subdirectory("${ABDSHARED_CODE_DIR}" "${CMAKE_BINARY_DIR}/ABDShared_build")
include("${CMAKE_CURRENT_LIST_DIR}/DspSources.cmake")

add_executable(Mc303PluginAdapterTests
    Tests/Mc303PluginAdapterTests.cpp
    ${ABDRMC303_ADAPTER_SOURCES}
)
target_include_directories(Mc303PluginAdapterTests PRIVATE
    "${CMAKE_CURRENT_LIST_DIR}/Source"
    "${ABDSHARED_CODE_DIR}"
    "${ABDSHARED_CODE_DIR}/../SDKs/choc"
)
target_compile_definitions(Mc303PluginAdapterTests PRIVATE
    MC303_GOLDEN_STATE_V1="${CMAKE_CURRENT_LIST_DIR}/Tests/state/v1/golden_init_state.json"
)
target_link_libraries(Mc303PluginAdapterTests PRIVATE
    ABDShared::Mc303Synth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DiagnosticProbe
    ABDShared::Testing
)
add_test(NAME Mc303PluginAdapterTests COMMAND Mc303PluginAdapterTests)

add_executable(ABDRMC303_DrySmoke
    Tests/Mc303DrySmoke.cpp
    ${ABDRMC303_ADAPTER_SOURCES}
)
target_include_directories(ABDRMC303_DrySmoke PRIVATE
    "${CMAKE_CURRENT_LIST_DIR}/Source"
    "${ABDSHARED_CODE_DIR}"
    "${ABDSHARED_CODE_DIR}/../SDKs/choc"
)
target_link_libraries(ABDRMC303_DrySmoke PRIVATE
    ABDShared::Mc303Synth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DiagnosticProbe
    ABDShared::Testing
)
add_test(NAME ABDRMC303_DrySmoke COMMAND ABDRMC303_DrySmoke)

add_executable(Mc303StressAndDspTests
    Tests/Mc303StressAndDspTests.cpp
    ${ABDRMC303_ADAPTER_SOURCES}
)
target_include_directories(Mc303StressAndDspTests PRIVATE
    "${CMAKE_CURRENT_LIST_DIR}/Source"
    "${ABDSHARED_CODE_DIR}"
    "${ABDSHARED_CODE_DIR}/../SDKs/choc"
)
target_compile_definitions(Mc303StressAndDspTests PRIVATE
    MC303_ROM_BANK_PATH="${CMAKE_CURRENT_LIST_DIR}/roland_mc303.abdbank"
)
target_link_libraries(Mc303StressAndDspTests PRIVATE
    ABDShared::Mc303Synth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DiagnosticProbe
    ABDShared::Testing
)
add_test(NAME Mc303StressAndDspTests COMMAND Mc303StressAndDspTests)
