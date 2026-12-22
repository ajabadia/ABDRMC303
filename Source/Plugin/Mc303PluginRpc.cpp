#include "Mc303PluginAdapter.h"

#include <choc/text/choc_JSON.h>

#include <algorithm>
#include <cmath>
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
        std::lock_guard<std::mutex> lk(engineMutex_);
        applyPendingProgramChangeLocked();
        return engine_.serializeStateJson();
    }
    if (method == "setEngineStateJson")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        return deserializeEngineStateJson(args["stateJson"].getWithDefault<std::string>("")) ? "{\"ok\":true}" : "{\"ok\":false}";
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
        std::lock_guard<std::mutex> lk(engineMutex_);
        auto& arp = engine_.arpeggiator();
        const bool wasEnabled = arp.isEnabled();
        const bool enabled = jsonBool(args, "enabled", wasEnabled);
        arp.setEnabled(enabled);
        if (wasEnabled && !enabled) engine_.allNotesOff();
        arp.setKeySync(jsonBool(args, "keySync", arp.getKeySync()));
        const double latchRaw = args["latch"].getWithDefault<double>(0.0);
        if (std::isfinite(latchRaw))
            arp.setLatchMode(static_cast<abd::synth::GrooveLatchMode>(std::clamp(static_cast<int>(latchRaw), 0, 2)));
        const double bpmVal = args["bpm"].getWithDefault<double>(0.0);
        if (std::isfinite(bpmVal) && bpmVal >= 20.0 && bpmVal <= 300.0)
            arp.setTempoBPM(static_cast<float>(bpmVal));
        const double motifRaw = args["motif"].getWithDefault<double>(0.0);
        if (std::isfinite(motifRaw))
            arp.setMotif(static_cast<abd::synth::GrooveArpMotif>(std::clamp(static_cast<int>(motifRaw), 0, 11)));
        const double octRaw = args["octaves"].getWithDefault<double>(1.0);
        if (std::isfinite(octRaw))
            arp.setOctaveRange(std::clamp(static_cast<int>(octRaw), 1, 6));
        const double gatePct = args["gate"].getWithDefault<double>(50.0);
        if (std::isfinite(gatePct))
            arp.setGateTime(std::clamp(static_cast<float>(gatePct / 100.0), 0.05f, 1.0f));
        const double swingPct = args["swing"].getWithDefault<double>(50.0);
        if (std::isfinite(swingPct))
            arp.setSwingPercent(std::clamp(static_cast<float>((std::clamp(swingPct, 0.0, 100.0) - 50.0) * 2.0), -100.0f, 100.0f));
        const double spb = args["stepsPerBeat"].getWithDefault<double>(4.0);
        if (std::isfinite(spb) && spb >= 0.25 && spb <= 16.0)
            arp.setStepBeats(static_cast<float>(1.0 / spb));
        if (args.hasObjectMember("steps") && args["steps"].isArray())
        {
            const auto& arr = args["steps"];
            const std::uint32_t len = arr.size();
            arp.setPatternMaskEnabled(len > 0u);
            arp.setPatternLength(static_cast<int>(std::clamp<std::uint32_t>(len, 1u, 32u)));
            for (std::uint32_t i = 0; i < std::min<std::uint32_t>(len, 32u); ++i)
            {
                const auto& st = arr[i];
                bool on = true;
                if (st.isObject()) on = jsonBool(st, "active", true);
                else if (st.isBool()) on = st.getBool();
                else if (st.isInt() || st.isFloat()) on = (st.getWithDefault<double>(1.0) != 0.0);
                arp.setStepActive(static_cast<int>(i), on);
            }
        }
        return "{\"ok\":true}";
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
        std::lock_guard<std::mutex> lk(engineMutex_);
        const bool ok = engine_.mountBankFromFile(path);
        if (ok)
        {
            syncStoreFromEngine();
            updateCachedPresetNameLocked();
        }
        bankMounted_.store(engine_.isBankMounted(), std::memory_order_relaxed);
        drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
        return ok ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "getBankStatus")
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        return std::string("{\"bankMounted\":") + (engine_.isBankMounted() ? "true" : "false")
            + ",\"presetCount\":" + std::to_string(engine_.getFactoryPresetCount()) + "}";
    }

    if (method == "getFactoryPresets")
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        const int count = engine_.getFactoryPresetCount();
        std::ostringstream os;
        os.imbue(std::locale::classic());
        os << "{\"bankMounted\":" << (engine_.isBankMounted() ? "true" : "false") << ",\"presets\":[";
        for (int i = 0; i < count; ++i)
        {
            if (i > 0) os << ',';
            const char* nm = engine_.getFactoryPresetName(i);
            os << "{\"index\":" << i
               << ",\"name\":\"" << abd::plugin::jsonEscape(nm ? nm : "") << "\""
               << ",\"categoryId\":" << engine_.getFactoryPresetCategory(i)
               << ",\"isDrum\":" << (engine_.isFactoryPresetDrumMode(i) ? "true" : "false") << "}";
        }
        os << "]}";
        return os.str();
    }

    if (method == "getActiveDrumKitMeta")
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        const auto* kit = engine_.getActiveDrumKit();
        if (!kit) return "{\"kitName\":\"\",\"slots\":[]}";
        std::ostringstream os;
        os.imbue(std::locale::classic());
        os << "{\"kitName\":\"" << abd::plugin::jsonEscape(kit->name) << "\",\"slots\":[";
        bool first = true;
        for (int n = 0; n < 128; ++n)
        {
            const auto& sl = kit->slots[static_cast<std::size_t>(n)];
            if (sl.waveId.empty() && sl.name.empty()) continue;
            if (!first) os << ',';
            first = false;
            os << "{\"note\":" << n << ",\"name\":\"" << abd::plugin::jsonEscape(sl.name) << "\"}";
        }
        os << "]}";
        return os.str();
    }

    if (method == "getTelemetryJson") return getTelemetryJson();
    return "{\"ok\":false,\"error\":\"unknown_method\"}";
}

} // namespace abd::mc303::plugin