#include "Plugin/Mc303PluginAdapter.h"
#include "Testing/RtAllocationGuard.h"

ABD_INSTALL_GLOBAL_RT_NEW_HOOKS()

#include <array>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <sstream>
#include <string>

namespace
{
int gPassed = 0;
int gFailed = 0;

void check(bool cond, const char* msg)
{
    if (cond) { ++gPassed; std::printf("  [PASS] %s\n", msg); }
    else { ++gFailed; std::printf("  [FAIL] %s\n", msg); }
}

std::string readFileText(const char* path)
{
    std::ifstream ifs(path);
    if (!ifs) return {};
    std::ostringstream os;
    os << ifs.rdbuf();
    return os.str();
}
} // namespace

int main()
{
    std::printf("=== ABDRMC303 PluginAdapter & DAW Roundtrip Tests ===\n");
    const auto& desc = abd::plugin::getPluginDescriptor();
    check(std::string(desc.id) == "com.abdsynths.abdrmc303", "plugin id matches com.abdsynths.abdrmc303");
    check(std::string(desc.name) == "ABDRMC-303", "plugin name matches ABDRMC-303");
    check(desc.vst2UniqueId == 'M303', "vst2UniqueId == M303");

    auto engineBase = abd::plugin::createPluginEngine();
    auto* adapter = dynamic_cast<abd::mc303::plugin::Abdrmc303PluginEngine*>(engineBase.get());
    check(adapter != nullptr, "createPluginEngine returns Abdrmc303PluginEngine");
    if (!adapter) return 1;

    adapter->prepare(48000.0, 128);
    check(adapter->getParamCount() == 86u, "exposes 86 parameters from ParameterRegistry.gen.h");
    check(adapter->supportsDrumMode(), "supportsDrumMode is true");
    check(adapter->getLatencySamples() == 0u, "getLatencySamples is 0");
    check(adapter->getTailSamples() >= 48000u * 3u, "getTailSamples reports >= 3s FX tail");

    // Parameter set/get + DAW roundtrip
    adapter->setParamByIndex(23u, 80.0f); // tvf.cutoff
    adapter->setParamByIndex(24u, 64.0f); // tvf.resonance
    const std::string savedJson = adapter->serializeStateJson();
    check(!savedJson.empty(), "serializeStateJson produces non-empty JSON");

    adapter->setParamByIndex(23u, 10.0f);
    check(adapter->deserializeStateJson(savedJson), "deserializeStateJson succeeds");
    check(std::fabs(adapter->getParamByIndex(23u) - 80.0f) < 1.5f, "DAW roundtrip preserves tvf.cutoff");
    check(std::fabs(adapter->getParamByIndex(24u) - 64.0f) < 1.5f, "DAW roundtrip preserves tvf.resonance");

    // DAW scaling for fx.* and drum.pad* + inbound SysEx DT1 via handleRawMidi
    float engineVal = 0.0f;
    adapter->setParamByIndex(66u, 64.0f); // fx.reverbTime -> ~0.504
    check(adapter->getParamByKey("fx.reverbTime", engineVal) && std::fabs(engineVal - 0.504f) < 0.02f, "DAW fx.reverbTime scales 0..127 -> 0..1");
    adapter->setParamByIndex(69u, 64.0f); // fx.delayTime -> ~504 ms
    check(adapter->getParamByKey("fx.delayTime", engineVal) && engineVal > 450.0f && engineVal < 550.0f, "DAW fx.delayTime scales 0..127 -> ms");
    adapter->setParamByIndex(74u, 64.0f); // drum.padPitch -> 0 st
    check(adapter->getParamByKey("drum.padPitch", engineVal) && std::fabs(engineVal) < 0.01f, "DAW drum.padPitch 64 -> 0 st");
    adapter->setParamByIndex(82u, 127.0f); // drum.padCutoff -> 20000 Hz
    check(adapter->getParamByKey("drum.padCutoff", engineVal) && engineVal > 19000.0f, "DAW drum.padCutoff 127 -> 20000 Hz");
    const std::array<std::uint8_t, 11> syxRev {{ 0xF0u, 0x41u, 0x10u, 0x42u, 0x12u, 0x40u, 0x01u, 0x30u, 0x04u, 0x0Bu, 0xF7u }};
    adapter->handleRawMidi(syxRev.data(), syxRev.size());
    check(adapter->getParamByKey("fx.reverbMacro", engineVal) && std::fabs(engineVal - 4.0f) < 0.01f, "handleRawMidi routes GS SysEx DT1 to engine");

    const std::string golden = readFileText(MC303_GOLDEN_STATE_V1);
    check(!golden.empty() && adapter->deserializeStateJson(golden), "loads Tests/state/v1/golden_init_state.json");

    // processBlockBypassed outputs silence
    std::array<float, 128> outL {}, outR {};
    outL.fill(0.5f);
    outR.fill(-0.5f);
    adapter->processBlockBypassed(outL.data(), outR.data(), 128);
    float maxBypass = 0.0f;
    for (int i = 0; i < 128; ++i) maxBypass = std::max({ maxBypass, std::fabs(outL[i]), std::fabs(outR[i]) });
    check(maxBypass == 0.0f, "processBlockBypassed clears output buffers");

    // RPC & DiagnosticSignalProbe
    const std::string grpResp = adapter->handleCustomBridgeCall("getParamGroups", "{}");
    check(grpResp.find("groupCount") != std::string::npos, "RPC getParamGroups returns groupCount");
    check(adapter->handleCustomBridgeCall("setDiagnosticProbe", "{\"enabled\":true,\"freqHz\":440,\"level\":0.2,\"waveform\":0}") == "{\"ok\":true}", "RPC setDiagnosticProbe succeeds");
    check(adapter->renderBlock(outL.data(), outR.data(), 128), "renderBlock active with DiagnosticSignalProbe");
    float probePeak = 0.0f;
    for (int i = 0; i < 128; ++i) probePeak = std::max(probePeak, std::fabs(outL[i]));
    check(probePeak > 0.05f, "DiagnosticSignalProbe injects audible signal");
    (void)adapter->handleCustomBridgeCall("setDiagnosticProbe", "{\"enabled\":false}");
    const std::string tel = adapter->getTelemetryJson();
    check(tel.find("\"scope\":[") != std::string::npos, "getTelemetryJson includes scope tap samples");

    // RT zero-allocation guard
    {
        abd::testing::RtAllocationGuard rtGuard;
        adapter->noteOn(60, 0.9f);
        adapter->setParamByIndex(23u, 90.0f);
        (void)adapter->renderBlock(outL.data(), outR.data(), 128);
        adapter->noteOff(60);
        adapter->allNotesOff();
        check(rtGuard.isZeroAlloc(), "0 heap allocations on RT noteOn/param/renderBlock/noteOff");
    }

    std::printf("Passed: %d, Failed: %d\n", gPassed, gFailed);
    return (gFailed == 0) ? 0 : 1;
}
