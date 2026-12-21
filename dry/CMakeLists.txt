cmake_minimum_required(VERSION 3.22)

if(APPLE AND NOT DEFINED CMAKE_OSX_ARCHITECTURES)
    set(CMAKE_OSX_ARCHITECTURES "x86_64;arm64" CACHE STRING "Build Universal Binary for macOS" FORCE)
endif()

project(ABDRMC303 VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_BANKMANAGER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_PLUGINWRAPPER ON CACHE BOOL "" FORCE)

add_subdirectory("${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code" "${CMAKE_BINARY_DIR}/ABDShared_build")

set(MC303_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")
include("${MC303_ROOT}/DspSources.cmake")

add_library(abdrmc303_engine STATIC ${ABDRMC303_ADAPTER_SOURCES})
target_compile_definitions(abdrmc303_engine PRIVATE ABDRMC303_HAS_WORKSPACE_SEEDER=1)
target_include_directories(abdrmc303_engine PUBLIC
    "${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code"
    "${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/SDKs/choc"
)
if(MSVC)
    target_compile_options(abdrmc303_engine PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(abdrmc303_engine PRIVATE -Wall -Wextra -Wpedantic)
endif()
target_link_libraries(abdrmc303_engine PUBLIC
    ABDShared::Mc303Synth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DiagnosticProbe
    ABDShared::PluginWrapper
)

abd_add_synth_plugin(
    TARGET ABDRMC303
    OUTPUT_NAME "ABDRMC303"
    ENGINE_LIB abdrmc303_engine
    WEBUI_DIST_DIR "${MC303_ROOT}/WebUI/dist"
    WEBUI_SOURCE_DIR "${MC303_ROOT}/WebUI"
    BUNDLE_IDENTIFIER "com.abdsynths.abdrmc303"
    BUNDLE_VERSION "0.1.0"
    VST3_TUID "ABDM303000000001"
    AU_MANUFACTURER_NAME "ABD Synths"
    AU_MANUFACTURER_CODE "ABDS"
    AU_SUBTYPE_CODE "M303"
)

if(WIN32 AND TARGET ABDRMC303_Standalone AND EXISTS "${MC303_ROOT}/Assets/icons/abdrmc303.rc")
    target_sources(ABDRMC303_Standalone PRIVATE "${MC303_ROOT}/Assets/icons/abdrmc303.rc")
endif()

set(MC303_ROM_BANK_SIDECAR "${MC303_ROOT}/roland_mc303.abdbank")
if(EXISTS "${MC303_ROM_BANK_SIDECAR}")
    foreach(_mc303_tgt IN ITEMS ABDRMC303_Standalone ABDRMC303_VST3 ABDRMC303_CLAP)
        if(TARGET ${_mc303_tgt})
            add_custom_command(TARGET ${_mc303_tgt} POST_BUILD
                COMMAND ${CMAKE_COMMAND} -E make_directory "$<TARGET_FILE_DIR:${_mc303_tgt}>/FactoryBanks/ABDRMC303"
                COMMAND ${CMAKE_COMMAND} -E copy_if_different "${MC303_ROM_BANK_SIDECAR}" "$<TARGET_FILE_DIR:${_mc303_tgt}>/FactoryBanks/ABDRMC303/roland_mc303.abdbank"
                COMMENT "Staging roland_mc303.abdbank sidecar seed next to ${_mc303_tgt}"
            )
        endif()
    endforeach()
endif()
