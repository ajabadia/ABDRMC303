# Shared JUCE-free C++20 adapter sources for ABDRMC303.
# Consumed identically by dry/CMakeLists.txt and wasm/CMakeLists.txt.

set(ABDRMC303_ADAPTER_SOURCES
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/Mc303PluginAdapter.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/Mc303PluginAudio.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/Mc303PluginBootstrap.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/Mc303PluginState.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/Mc303PluginStateJson.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/Mc303PluginRpc.cpp"
    "${CMAKE_CURRENT_LIST_DIR}/Source/Plugin/Mc303PluginRpcViews.cpp"
)
