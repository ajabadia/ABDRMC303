#include "../Source/Plugin/Mc303PluginAdapter.h"

#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

int main()
{
    int passed = 0, failed = 0;
    auto check = [&](bool cond, const char* msg) {
        if (cond) { ++passed; std::printf("[PASS] %s\n", msg); }
        else      { ++failed; std::printf("[FAIL] %s\n", msg); }
    };

    abd::mc303::plugin::Abdrmc303PluginEngine plugin;
    check(std::string(plugin.getEngineTypeId()) == "mc303_synth", "typeId == mc303_synth");
    check(std::string(plugin.getEngineDisplayName()) == "ABDRMC-303", "displayName == ABDRMC-303");
    check(plugin.getParamCount() == 86u, "paramCount == 86");
    check(plugin.getFactoryPresetCount() == 8, "factoryPresetCount == 8 VA fallback presets");
    check(std::string(plugin.getFactoryPresetName(0)) == "Init Acid Saw", "preset 0 == Init Acid Saw");

    plugin.prepare(48000.0, 256);
    check(plugin.loadFactoryPreset(0), "loads fallback preset 0");
    plugin.noteOn(60, 0.9f, 0.0f);
    std::vector<float> bufL(256, 0.0f), bufR(256, 0.0f);
    double energy = 0.0;
    bool finite = true;
    for (int b = 0; b < 12; ++b)
    {
        (void)plugin.renderBlock(bufL.data(), bufR.data(), 256);
        for (int i = 0; i < 256; ++i)
        {
            if (!std::isfinite(bufL[i]) || !std::isfinite(bufR[i])) finite = false;
            energy += static_cast<double>(bufL[i]) * bufL[i] + static_cast<double>(bufR[i]) * bufR[i];
        }
    }
    check(finite && energy > 1.0e-6, "Renders finite non-silent stereo audio");
    plugin.allNotesOff();
    plugin.reset();

    float cutoff = 0.0f;
    check(plugin.setParamByKey("tvf.cutoff", 90.0f) && plugin.getParamByKey("tvf.cutoff", cutoff)
          && std::abs(cutoff - 90.0f) < 0.5f, "Flat param key tvf.cutoff round-trip succeeds");

    const std::string stateJson = plugin.serializeStateJson();
    check(!stateJson.empty() && plugin.deserializeStateJson(stateJson), "State JSON round-trip succeeds");

    // Canonical *Json RPC contract
    const std::string presets = plugin.handleCustomBridgeCall("getFactoryPresets", "");
    check(presets.find("\"presets\":[{\"index\":0,") != std::string::npos
          && presets.find("\"name\":\"Init Acid Saw\"") != std::string::npos, "RPC getFactoryPresets returns canonical preset list");
    const std::string bank = plugin.handleCustomBridgeCall("getBankStatus", "");
    const std::string tel = plugin.handleCustomBridgeCall("getTelemetryJson", "");
    const std::string rpcState = plugin.handleCustomBridgeCall("getStateJson", "");
    const std::string unk = plugin.handleCustomBridgeCall("noSuchMethod", "");
    const std::string rpcSetState = plugin.handleCustomBridgeCall("setStateJson", R"({"stateJson":"{\"tvf.cutoff\":55}"})");
    check(rpcSetState == "{\"ok\":true}" && plugin.getParamByKey("tvf.cutoff", cutoff)
          && std::abs(cutoff - 55.0f) < 0.5f, "RPC setStateJson applies state JSON");
    const std::string rpcGetParam = plugin.handleCustomBridgeCall("getParamByKey", R"({"key":"tvf.cutoff"})");
    check(rpcGetParam.find("\"ok\":true") != std::string::npos && rpcGetParam.find("\"value\":55") != std::string::npos,
          "RPC getParamByKey returns tvf.cutoff 55");
    check(bank.find("\"presetCount\":8") != std::string::npos, "RPC getBankStatus reports presetCount 8");
    check(tel.find("\"peakL\":") != std::string::npos && tel.find("\"peakR\":") != std::string::npos,
          "RPC getTelemetryJson returns peak telemetry");
    check(rpcState.find("\"schemaVersion\":2") != std::string::npos, "RPC getStateJson returns schemaVersion 2 state");
    check(unk == "{\"ok\":false,\"error\":\"unknown_method\"}", "RPC unknown method returns canonical error");

    std::printf("ABDRMC303_DrySmoke: %d passed, %d failed\n", passed, failed);
    return failed == 0 ? 0 : 1;
}
