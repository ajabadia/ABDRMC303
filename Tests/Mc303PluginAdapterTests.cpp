#include "Plugin/Mc303PluginAdapter.h"
#include "Testing/RtAllocationGuard.h"

ABD_INSTALL_GLOBAL_RT_NEW_HOOKS()

#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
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

float jsonNumber(const std::string& json, const std::string& field)
{
    const std::string needle = "\"" + field + "\":";
    const auto pos = json.find(needle);
    if (pos == std::string::npos) return -1e9f;
    return std::strtof(json.c_str() + pos + needle.size(), nullptr);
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

    // Registry-space RPC/state roundtrip (registryToEngine on set, engineToRegistry on get/state)
    float regVal = 0.0f;
    adapter->setParamByIndex(66u, 64.0f); // fx.reverbTime
    check(adapter->getParamByKey("fx.reverbTime", regVal) && std::fabs(regVal - 64.0f) < 0.5f, "getParamByKey returns registry units for fx.reverbTime");
    adapter->setParamByIndex(69u, 64.0f); // fx.delayTime
    check(adapter->getParamByKey("fx.delayTime", regVal) && std::fabs(regVal - 64.0f) < 0.5f, "getParamByKey returns registry units for fx.delayTime");
    adapter->setParamByIndex(74u, 64.0f); // drum.padPitch
    check(adapter->getParamByKey("drum.padPitch", regVal) && std::fabs(regVal - 64.0f) < 0.5f, "getParamByKey returns registry units for drum.padPitch");
    adapter->setParamByIndex(82u, 64.0f); // drum.padCutoff
    check(adapter->getParamByKey("drum.padCutoff", regVal) && std::fabs(regVal - 64.0f) < 0.5f, "getParamByKey returns registry units for drum.padCutoff");

    check(adapter->handleCustomBridgeCall("setParamByKey", "{\"key\":\"tvf.cutoff\",\"value\":108}") == "{\"ok\":true}", "RPC setParamByKey tvf.cutoff succeeds");
    check(adapter->handleCustomBridgeCall("setParamByKey", "{\"key\":\"drum.padPitch\",\"value\":70}") == "{\"ok\":true}", "RPC setParamByKey drum.padPitch succeeds");
    const std::string rpcGetCutoff = adapter->handleCustomBridgeCall("getParamByKey", "{\"key\":\"tvf.cutoff\"}");
    check(std::fabs(jsonNumber(rpcGetCutoff, "value") - 108.0f) < 0.5f, "RPC getParamByKey converts engine TVF cutoff back to registry");
    const std::string rpcGetPitch = adapter->handleCustomBridgeCall("getParamByKey", "{\"key\":\"drum.padPitch\"}");
    check(std::fabs(jsonNumber(rpcGetPitch, "value") - 70.0f) < 0.5f, "RPC getParamByKey converts engine drum pitch back to registry");
    check(adapter->getParamByKey("tvf.cutoff", regVal) && std::fabs(regVal - 108.0f) < 0.5f, "setParamByKey RPC stores registry value");

    const std::string rpcState = adapter->serializeStateJson();
    check(std::fabs(jsonNumber(rpcState, "tvf.cutoff") - 108.0f) < 0.5f, "serializeStateJson emits tvf.cutoff in registry units");
    check(std::fabs(jsonNumber(rpcState, "drum.padPitch") - 70.0f) < 0.5f, "serializeStateJson emits drum.padPitch in registry units");
    check(std::fabs(jsonNumber(adapter->handleCustomBridgeCall("getStateJson", "{}"), "tvf.cutoff") - 108.0f) < 0.5f, "RPC getStateJson emits registry units");

    (void)adapter->handleCustomBridgeCall("setParamByKey", "{\"key\":\"tvf.cutoff\",\"value\":20}");
    check(adapter->deserializeStateJson(rpcState), "deserializeStateJson accepts registry flat state");
    check(adapter->getParamByKey("tvf.cutoff", regVal) && std::fabs(regVal - 108.0f) < 0.5f, "registry state roundtrip preserves tvf.cutoff");
    check(adapter->getParamByKey("drum.padPitch", regVal) && std::fabs(regVal - 70.0f) < 0.5f, "registry state roundtrip preserves drum.padPitch");
    check(adapter->handleCustomBridgeCall("setStateJson", R"({"stateJson":"{\"tvf.cutoff\":55,\"drum.padPitch\":60}"})") == "{\"ok\":true}", "RPC setStateJson accepts registry flat state");
    check(adapter->getParamByKey("tvf.cutoff", regVal) && std::fabs(regVal - 55.0f) < 0.5f, "RPC setStateJson converts tvf.cutoff to engine");
    check(adapter->getParamByKey("drum.padPitch", regVal) && std::fabs(regVal - 60.0f) < 0.5f, "RPC setStateJson converts drum.padPitch to engine");

    // Drum per-note fields and selectedNote survive serialization (A3).
    (void)adapter->setParamByKey("mode.drum", 1.0f);
    (void)adapter->setParamByKey("drum.selectedNote", 42.0f);
    (void)adapter->setParamByKey("drum.42.muteGroup", 1.0f);
    (void)adapter->setParamByKey("drum.42.cutoff", 1234.0f);
    (void)adapter->setParamByKey("drum.42.wave", 7.0f);
    (void)adapter->setParamByKey("drum.42.decay", 500.0f);
    const std::string drumState = adapter->serializeStateJson();
    check(std::fabs(jsonNumber(drumState, "drum.selectedNote") - 42.0f) < 0.5f, "state persists drum.selectedNote");
    check(std::fabs(jsonNumber(drumState, "drum.42.cutoff") - 1234.0f) < 1.0f, "state persists drum pad cutoff");
    check(std::fabs(jsonNumber(drumState, "drum.42.wave") - 7.0f) < 0.5f, "state persists drum pad wave");
    check(std::fabs(jsonNumber(drumState, "drum.42.decay") - 500.0f) < 1.0f, "state persists drum pad decay");
    (void)adapter->setParamByKey("drum.42.cutoff", 20000.0f);
    check(adapter->deserializeStateJson(drumState), "deserializeStateJson accepts drum state");
    float drumVal = 0.0f;
    check(adapter->getParamByKey("drum.42.cutoff", drumVal) && std::fabs(drumVal - 1234.0f) < 1.0f, "drum state roundtrip preserves pad cutoff");
    check(adapter->getParamByKey("drum.selectedNote", drumVal) && std::fabs(drumVal - 42.0f) < 0.5f, "drum state roundtrip preserves selectedNote");

    // Engine-domain RPC path (used by WebUI): physical values, no registry conversion.
    check(adapter->handleCustomBridgeCall("setEngineParamByKey", "{\"key\":\"tvf.cutoff\",\"value\":1234}") == "{\"ok\":true}", "engine RPC setEngineParamByKey tvf.cutoff accepts Hz");
    const std::string engCutoff = adapter->handleCustomBridgeCall("getEngineStateJson", "{}");
    check(std::fabs(jsonNumber(engCutoff, "tvf.cutoff") - 1234.0f) < 2.0f, "engine RPC getEngineStateJson emits tvf.cutoff in Hz");
    check(adapter->getParamByKey("tvf.cutoff", regVal) && std::fabs(regVal - 108.0f) > 1.0f, "engine RPC cutoff converts to registry 0..127 on the adaptador side");
    check(adapter->handleCustomBridgeCall("setEngineStateJson", "{\"stateJson\":\"{\\\"tvf.cutoff\\\":800}\"}") == "{\"ok\":true}", "engine RPC setEngineStateJson accepts Hz state");
    check(adapter->getParamByKey("tvf.cutoff", regVal) && regVal > 0.0f && regVal < 127.0f, "engine RPC state set keeps registry value in range");

    const std::array<std::uint8_t, 11> syxRev {{ 0xF0u, 0x41u, 0x10u, 0x42u, 0x12u, 0x40u, 0x01u, 0x30u, 0x04u, 0x0Bu, 0xF7u }};
    adapter->handleRawMidi(syxRev.data(), syxRev.size());
    check(adapter->getParamByKey("fx.reverbMacro", regVal) && std::fabs(regVal - 4.0f) < 0.01f, "handleRawMidi routes GS SysEx DT1 to engine");

    const std::string golden = readFileText(MC303_GOLDEN_STATE_V1);
    check(!golden.empty() && adapter->deserializeStateJson(golden), "loads Tests/state/v1/golden_init_state.json");
    check(adapter->getParamByKey("tvf.cutoff", regVal) && std::fabs(regVal - 106.07f) < 0.5f, "legacy golden state maps engine cutoff to registry units");

    // Drum contract: drum.padX (registry units, selected note) and drum.<n>.x (engine units) must agree.
    (void)adapter->setParamByKey("drum.selectedNote", 42.0f);
    (void)adapter->setParamByKey("drum.padCutoff", 64.0f);
    const float expectedCutoffHz = 20.0f * std::pow(1000.0f, 64.0f / 127.0f);
    check(std::fabs(jsonNumber(adapter->serializeStateJson(), "drum.42.cutoff") - expectedCutoffHz) < 2.0f,
          "drum.padCutoff 64 maps to drum.42.cutoff in Hz");
    (void)adapter->handleCustomBridgeCall("setEngineParamByKey", "{\"key\":\"drum.42.cutoff\",\"value\":" + std::to_string(expectedCutoffHz) + "}");
    check(adapter->getParamByKey("drum.padCutoff", regVal) && std::fabs(regVal - 64.0f) < 0.5f,
          "drum.42.cutoff in Hz reads back as drum.padCutoff 64");

    (void)adapter->setParamByKey("drum.padPitch", 70.0f);
    check(std::fabs(jsonNumber(adapter->serializeStateJson(), "drum.42.pitch") - 6.0f) < 0.5f,
          "drum.padPitch 70 maps to drum.42.pitch 6 st");
    (void)adapter->handleCustomBridgeCall("setEngineParamByKey", "{\"key\":\"drum.42.pitch\",\"value\":-12}");
    check(adapter->getParamByKey("drum.padPitch", regVal) && std::fabs(regVal - 52.0f) < 0.5f,
          "drum.42.pitch -12 reads back as drum.padPitch 52");

    (void)adapter->setParamByKey("drum.padWave", 350.0f);
    check(adapter->getParamByKey("drum.padWave", regVal) && std::fabs(regVal - 297.0f) < 0.5f,
          "drum.padWave clamps to wave slot 297");
    check(adapter->getParamByKey("drum.42.wave", regVal) && std::fabs(regVal - 297.0f) < 0.5f,
          "drum.42.wave matches drum.padWave clamp");
    (void)adapter->handleCustomBridgeCall("setEngineParamByKey", "{\"key\":\"drum.42.wave\",\"value\":9}");
    check(adapter->getParamByKey("drum.padWave", regVal) && std::fabs(regVal - 9.0f) < 0.5f,
          "drum.42.wave 9 reads back as drum.padWave 9");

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

    // Native UI keyboard RPC: noteOn/noteOff/allNotesOff reach the engine queue.
    (void)adapter->setParamByKey("mode.drum", 0.0f);
    check(adapter->handleCustomBridgeCall("noteOn", "{\"note\":60,\"velocity\":0.9}") == "{\"ok\":true}", "RPC noteOn accepted");
    float notePeak = 0.0f;
    for (int b = 0; b < 4; ++b)
    {
        outL.fill(0.0f);
        outR.fill(0.0f);
        (void)adapter->renderBlock(outL.data(), outR.data(), 128);
        for (int i = 0; i < 128; ++i) notePeak = std::max(notePeak, std::fabs(outL[i]));
    }
    const std::string noteTel = adapter->getTelemetryJson();
    check(jsonNumber(noteTel, "activeVoices") > 0.0f, "RPC noteOn starts an engine voice");
    check(notePeak > 0.001f, "RPC noteOn produces audio from engine");
    check(adapter->handleCustomBridgeCall("noteOff", "{\"note\":60}") == "{\"ok\":true}", "RPC noteOff accepted");
    check(adapter->handleCustomBridgeCall("allNotesOff", "{}") == "{\"ok\":true}", "RPC allNotesOff accepted");
    (void)adapter->renderBlock(outL.data(), outR.data(), 128);

    // Verify MIDI Pitch Bend survives per-block host setTransportContext (BUG-5 variant)
    auto measurePitchHz = [&](bool bendUp) {
        adapter->allNotesOff();
        adapter->reset();
        (void)adapter->loadFactoryPreset(0);
        (void)adapter->setParamByKey("mode.drum", 0.0f);
        (void)adapter->setEngineParamByKey("voice.bendRange", 7.0f);
        (void)adapter->setEngineParamByKey("lfo.depth", 0.0f);
        (void)adapter->setEngineParamByKey("fx.reverbSend", 0.0f);
        (void)adapter->setEngineParamByKey("fx.chorusSend", 0.0f);
        (void)adapter->setEngineParamByKey("fx.delaySend", 0.0f);
        (void)adapter->setEngineParamByKey("p1.vaWave", 0.0f);
        (void)adapter->setEngineParamByKey("p2.enabled", 0.0f);
        (void)adapter->setEngineParamByKey("tvf.cutoff", 400.0f);
        (void)adapter->setEngineParamByKey("tvf.envDepth", 0.0f);
        adapter->noteOn(60, 0.9f);
        if (bendUp) {
            const std::array<std::uint8_t, 3> pb {{ 0xE0u, 0x7Fu, 0x7Fu }};
            adapter->handleRawMidi(pb.data(), pb.size());
        }
        int zc = 0; float prev = 0.0f;
        for (int b = 0; b < 32; ++b) {
            adapter->setTransportContext(abd::engines::EngineTransportContext { 120.0, 0.0f, 0.0f, 0.0f, 0.0f });
            (void)adapter->renderBlock(outL.data(), outR.data(), 128);
            if (b >= 8) for (int i = 0; i < 128; ++i) { if (prev <= 0.0f && outL[i] > 0.0f) ++zc; prev = outL[i]; }
        }
        return static_cast<double>(zc) * 48000.0 / (24.0 * 128.0);
    };
    const double mcBaseHz = measurePitchHz(false);
    const double mcBendHz = measurePitchHz(true);
    check(mcBaseHz > 200.0 && mcBendHz > mcBaseHz * 1.45 && mcBendHz < mcBaseHz * 1.55,
          "MIDI Pitch Bend +7st survives per-block host setTransportContext");

    // RT zero-allocation guard (including Program Change)
    {
        abd::testing::RtAllocationGuard rtGuard;
        adapter->noteOn(60, 0.9f);
        adapter->setParamByIndex(23u, 90.0f);
        const std::array<std::uint8_t, 2> pcMsg {{ 0xC0u, 0x02u }};
        adapter->handleRawMidi(pcMsg.data(), pcMsg.size());
        (void)adapter->renderBlock(outL.data(), outR.data(), 128);
        adapter->noteOff(60);
        adapter->allNotesOff();
        check(rtGuard.isZeroAlloc(), "0 heap allocations on RT noteOn/param/ProgramChange/renderBlock/noteOff");
    }

    // Ola 1 regressions: stateDomain=engine deserialization (WASM path), RPC bounds & path rejection
    {
        check(adapter->deserializeStateJson(
            R"({"stateDomain":"engine","params":{"tvf.cutoff":1234,"tvf.resonance":0.5,"tone.level":0.8,"fx.chorusRate":0.75}})"),
            "deserializeStateJson accepts stateDomain=engine");
        const std::string engState = adapter->handleCustomBridgeCall("getEngineStateJson", "{}");
        check(std::fabs(jsonNumber(engState, "tvf.cutoff") - 1234.0f) < 1.0f, "stateDomain=engine preserves tvf.cutoff 1234 Hz");
        check(std::fabs(jsonNumber(engState, "tvf.resonance") - 0.5f) < 0.01f, "stateDomain=engine preserves tvf.resonance 0.5");
        check(std::fabs(jsonNumber(engState, "tone.level") - 0.8f) < 0.01f, "stateDomain=engine preserves tone.level 0.8");
        check(std::fabs(jsonNumber(engState, "fx.chorusRate") - 0.75f) < 0.01f, "stateDomain=engine preserves fx.chorusRate 0.75");

        check(adapter->handleCustomBridgeCall("mountBankFromFile", R"({"filePath":"../evil.txt"})") == "{\"ok\":false}",
              "mountBankFromFile rejects traversal / non-.abdbank path");
        check(adapter->handleCustomBridgeCall("mountBankFromFile", R"({"filePath":"/etc/passwd"})") == "{\"ok\":false}",
              "mountBankFromFile rejects arbitrary system path");
        check(adapter->handleCustomBridgeCall("setTempoBPM", R"({"bpm":999999})") == "{\"ok\":false}",
              "setTempoBPM rejects out-of-range BPM");
        check(adapter->handleCustomBridgeCall("setDiagnosticProbe", R"({"enabled":true,"freqHz":999999,"level":5})") == "{\"ok\":true}",
              "setDiagnosticProbe clamps finite out-of-range inputs safely");
        (void)adapter->handleCustomBridgeCall("setDiagnosticProbe", "{\"enabled\":false}");
        check(!adapter->getTelemetryJson().empty(), "getTelemetryJson succeeds without deadlock");
    }

    std::printf("Passed: %d, Failed: %d\n", gPassed, gFailed);
    return (gFailed == 0) ? 0 : 1;
}
