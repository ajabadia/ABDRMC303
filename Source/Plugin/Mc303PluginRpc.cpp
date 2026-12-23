#include "Mc303PluginAdapter.h"

#include <choc/text/choc_JSON.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <locale>
#include <sstream>
#include <string>
#include <string_view>

namespace abd::mc303::plugin
{
namespace
{
constexpr std::size_t kMaxRpcArgsBytes = 262144u;
constexpr std::size_t kMaxKeyLen = 128u;
bool isFiniteMember(const choc::value::ValueView& v, const char* k, double def, double& out) noexcept
{
    out = v[k].getWithDefault<double>(def);
    return std::isfinite(out);
}
} // namespace

std::string Abdrmc303PluginEngine::handleCustomBridgeCall(std::string_view method, std::string_view argsJson)
{
    if (argsJson.size() > kMaxRpcArgsBytes) return "{\"ok\":false}";
    if (engine_.hasPendingProgramChange())
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        applyPendingProgramChangeLocked();
    }

    choc::value::Value args;
    bool parsed = false;
    try
    {
        if (!argsJson.empty()) { args = choc::json::parse(argsJson); parsed = true; }
    }
    catch (...) { parsed = false; }

    if (method == "getParamGroups" && groups_.validate())
        return std::string("{\"groupCount\":") + std::to_string(groups_.groups().size()) + "}";

    if (method == "loadFactoryPreset")
    {
        double rawIdx = 0.0;
        if (!parsed || !args.isObject() || !isFiniteMember(args, "index", 0.0, rawIdx)) return "{\"ok\":false}";
        return loadFactoryPreset(static_cast<int>(rawIdx)) ? serializeStateJson() : "{\"ok\":false}";
    }

    if (method == "setStateJson")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        return deserializeStateJson(args["stateJson"].getWithDefault<std::string>("")) ? "{\"ok\":true}" : "{\"ok\":false}";
    }
    if (method == "getStateJson" || method == "getSynthState") return serializeStateJson();

    if (method == "setParamByKey" || method == "setEngineParamByKey")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string key = args["key"].getWithDefault<std::string>("");
        double rawVal = 0.0;
        if (key.empty() || key.size() > kMaxKeyLen || !isFiniteMember(args, "value", 0.0, rawVal)) return "{\"ok\":false}";
        const bool ok = (method == "setParamByKey")
            ? setParamByKey(key, static_cast<float>(rawVal))
            : setEngineParamByKey(key, static_cast<float>(rawVal));
        return ok ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "getParamByKey")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string key = args["key"].getWithDefault<std::string>("");
        float val = 0.0f;
        if (key.empty() || key.size() > kMaxKeyLen || !getParamByKey(key, val) || !std::isfinite(val)) return "{\"ok\":false}";
        std::ostringstream os;
        os.imbue(std::locale::classic());
        os << "{\"ok\":true,\"value\":" << val << "}";
        return os.str();
    }

    // Engine-domain RPCs: values are physical (Hz, ms, dB-like sends), as used by the WebUI.
    if (method == "getEngineStateJson")
    {
        std::string out;
        {
            std::lock_guard<std::mutex> lk(engineMutex_);
            applyPendingProgramChangeLocked();
            out = engine_.serializeStateJson();
        }
        return out;
    }
    if (method == "setEngineStateJson")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        return deserializeEngineStateJson(args["stateJson"].getWithDefault<std::string>("")) ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "handleRawMidi" && parsed && args.isObject() && args["bytes"].isArray())
    {
        const auto& arr = args["bytes"];
        const std::uint32_t count = arr.size();
        if (count == 0u || count > 512u) return "{\"ok\":false}";
        std::array<std::uint8_t, 512> buf {};
        for (std::uint32_t i = 0; i < count; ++i) buf[i] = static_cast<std::uint8_t>(arr[i].getWithDefault<int>(0) & 0xFF);
        handleRawMidi(buf.data(), count);
        return "{\"ok\":true}";
    }
    if (method == "noteOn")
    {
        double rawNote = 60.0, rawVel = 0.85;
        if (!parsed || !args.isObject() || !isFiniteMember(args, "note", 60.0, rawNote) || !isFiniteMember(args, "velocity", 0.85, rawVel))
            return "{\"ok\":false}";
        uiCmdQueue_.push({ 0, std::clamp(static_cast<float>(rawVel), 0.0f, 1.0f), true, std::clamp(static_cast<int>(rawNote), 0, 127) });
        return "{\"ok\":true}";
    }
    if (method == "noteOff")
    {
        double rawNote = 60.0;
        if (!parsed || !args.isObject() || !isFiniteMember(args, "note", 60.0, rawNote)) return "{\"ok\":false}";
        uiCmdQueue_.push({ 1, 0.0f, false, std::clamp(static_cast<int>(rawNote), 0, 127) });
        return "{\"ok\":true}";
    }
    if (method == "allNotesOff") { uiCmdQueue_.push({ 2, 0.0f, false }); return "{\"ok\":true}"; }
    if (method == "setPitchBend" || method == "setModWheel")
    {
        double rawV = 0.0;
        if (!parsed || !args.isObject() || !isFiniteMember(args, "value", 0.0, rawV)) return "{\"ok\":false}";
        const bool isPb = (method == "setPitchBend");
        uiCmdQueue_.push({ isPb ? 3 : 4, std::clamp(static_cast<float>(rawV), isPb ? -1.0f : 0.0f, 1.0f), false });
        return "{\"ok\":true}";
    }
    if (method == "setSustainPedal")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        uiCmdQueue_.push({ 5, 0.0f, jsonBool(args, "down", false) });
        return "{\"ok\":true}";
    }
    if (method == "setTempoBPM")
    {
        double bpm = 120.0;
        if (!parsed || !args.isObject() || !isFiniteMember(args, "bpm", 120.0, bpm) || bpm < 20.0 || bpm > 300.0) return "{\"ok\":false}";
        uiCmdQueue_.push({ 6, static_cast<float>(bpm), false });
        return "{\"ok\":true}";
    }
    if (method == "setMidiChannel")
    {
        double chRaw = 0.0;
        if (!parsed || !args.isObject() || !isFiniteMember(args, "channel", 0.0, chRaw)) return "{\"ok\":false}";
        const int ch = std::clamp(static_cast<int>(std::lround(chRaw)), 0, 16);
        { std::lock_guard<std::mutex> lk(engineMutex_); midiChannel_ = ch; }
        return std::string("{\"ok\":true,\"channel\":") + std::to_string(ch) + "}";
    }
    if (method == "getMidiChannel")
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        return std::string("{\"channel\":") + std::to_string(midiChannel_) + "}";
    }
    if (method == "setArpConfig")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        return setArpConfigFromArgs(args) ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "setDiagnosticProbe")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const bool enabled = jsonBool(args, "enabled", false);
        const double freq = args["freqHz"].getWithDefault<double>(440.0);
        const double lvl = args["level"].getWithDefault<double>(0.25);
        const double wf = args["waveform"].getWithDefault<double>(0.0);
        if (!std::isfinite(freq) || !std::isfinite(lvl) || !std::isfinite(wf)) return "{\"ok\":false}";
        probe_.setInjectionPoint(enabled ? 1 : 0);
        probe_.setFrequencyHz(std::clamp(static_cast<float>(freq), 20.0f, 20000.0f));
        probe_.setLevel(std::clamp(static_cast<float>(lvl), 0.0f, 1.0f));
        probe_.setWaveform(static_cast<abd::synth::ProbeWaveform>(std::clamp(static_cast<int>(wf), 0, 3)));
        return "{\"ok\":true}";
    }

    if (method == "bootstrapWorkspace")
    {
        const bool mounted = bootstrapWorkspaceAndMountBank();
        return std::string("{\"ok\":true,\"bankMounted\":") + (mounted ? "true" : "false")
            + ",\"presetCount\":" + std::to_string(getFactoryPresetCount()) + "}";
    }

    if (method == "mountBankFromFile")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string path = args["filePath"].getWithDefault<std::string>("");
        if (!isAllowedBankFilePath(path)) return "{\"ok\":false}";
        std::array<float, kParamCount> regValues {};
        std::array<bool, kParamCount> hasValue {};
        bool ok = false;
        bool bank = false;
        bool drum = false;
        {
            std::lock_guard<std::mutex> lk(engineMutex_);
            ok = engine_.mountBankFromFile(path);
            if (ok)
            {
                snapshotStoreFromEngineLocked(regValues, hasValue);
                updateCachedPresetNameLocked();
            }
            bank = engine_.isBankMounted();
            drum = engine_.isActiveStateDrumMode();
        }
        if (ok) applyStoreSnapshot(regValues, hasValue);
        bankMounted_.store(bank, std::memory_order_relaxed);
        drumMode_.store(drum, std::memory_order_relaxed);
        return ok ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "getBankStatus") return getBankStatusJson();
    if (method == "getFactoryPresets") return getFactoryPresetsJson();
    if (method == "getActiveDrumKitMeta") return getActiveDrumKitMetaJson();
    if (method == "getTelemetryJson") return getTelemetryJson();
    return "{\"ok\":false,\"error\":\"unknown_method\"}";
}

} // namespace abd::mc303::plugin
