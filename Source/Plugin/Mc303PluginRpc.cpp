#include "Mc303PluginAdapter.h"

#include <choc/text/choc_JSON.h>

#include <algorithm>
#include <locale>
#include <sstream>
#include <string>
#include <string_view>

namespace abd::mc303::plugin
{

std::string Abdrmc303PluginEngine::handleCustomBridgeCall(std::string_view method, std::string_view argsJson)
{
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
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const int idx = static_cast<int>(args["index"].getWithDefault<double>(0));
        return loadFactoryPreset(idx) ? serializeStateJson() : "{\"ok\":false}";
    }

    if (method == "setStateJson")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string sj = args["stateJson"].getWithDefault<std::string>("");
        return deserializeStateJson(sj) ? "{\"ok\":true}" : "{\"ok\":false}";
    }
    if (method == "getStateJson" || method == "getSynthState")
        return serializeStateJson();

    if (method == "setParamByKey")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string key = args["key"].getWithDefault<std::string>("");
        const float val = static_cast<float>(args["value"].getWithDefault<double>(0.0));
        return setParamByKey(key, val) ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "getParamByKey")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string key = args["key"].getWithDefault<std::string>("");
        float val = 0.0f;
        if (!getParamByKey(key, val)) return "{\"ok\":false}";
        std::ostringstream os;
        os.imbue(std::locale::classic());
        os << "{\"ok\":true,\"value\":" << val << "}";
        return os.str();
    }

    // Engine-domain RPCs: values are physical (Hz, ms, dB-like sends), as used by the WebUI.
    if (method == "getEngineStateJson")
        return engine_.serializeStateJson();

    if (method == "setEngineStateJson")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string sj = args["stateJson"].getWithDefault<std::string>("");
        if (!deserializeEngineStateJson(sj)) return "{\"ok\":false}";
        return "{\"ok\":true}";
    }

    if (method == "setEngineParamByKey")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string key = args["key"].getWithDefault<std::string>("");
        const float val = static_cast<float>(args["value"].getWithDefault<double>(0.0));
        if (!setEngineParamByKey(key, val)) return "{\"ok\":false}";
        return "{\"ok\":true}";
    }

    if (method == "noteOn")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const int note = std::clamp(static_cast<int>(args["note"].getWithDefault<double>(60)), 0, 127);
        const float vel = std::clamp(static_cast<float>(args["velocity"].getWithDefault<double>(0.85)), 0.0f, 1.0f);
        uiCmdQueue_.push({ 0, vel, true, note });
        return "{\"ok\":true}";
    }

    if (method == "noteOff")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const int note = std::clamp(static_cast<int>(args["note"].getWithDefault<double>(60)), 0, 127);
        uiCmdQueue_.push({ 1, 0.0f, false, note });
        return "{\"ok\":true}";
    }

    if (method == "allNotesOff")
    {
        uiCmdQueue_.push({ 2, 0.0f, false });
        return "{\"ok\":true}";
    }

    if (method == "setPitchBend")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const float v = std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), -1.0f, 1.0f);
        uiCmdQueue_.push({ 3, v, false });
        return "{\"ok\":true}";
    }

    if (method == "setModWheel")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const float v = std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), 0.0f, 1.0f);
        uiCmdQueue_.push({ 4, v, false });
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
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const double bpm = args["bpm"].getWithDefault<double>(120.0);
        if (bpm > 10.0) uiCmdQueue_.push({ 6, static_cast<float>(bpm), false });
        return "{\"ok\":true}";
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
        const int latchIdx = std::clamp(static_cast<int>(args["latch"].getWithDefault<double>(0)), 0, 2);
        arp.setLatchMode(static_cast<abd::synth::GrooveLatchMode>(latchIdx));
        const double bpmVal = args["bpm"].getWithDefault<double>(0.0);
        if (bpmVal > 10.0) arp.setTempoBPM(static_cast<float>(bpmVal));
        arp.setMotif(static_cast<abd::synth::GrooveArpMotif>(std::clamp(static_cast<int>(args["motif"].getWithDefault<double>(0)), 0, 11)));
        arp.setOctaveRange(std::clamp(static_cast<int>(args["octaves"].getWithDefault<double>(1)), 1, 6));
        const double gatePct = args["gate"].getWithDefault<double>(50.0);
        arp.setGateTime(std::clamp(static_cast<float>(gatePct / 100.0), 0.05f, 1.0f));
        const double swingPct = args["swing"].getWithDefault<double>(50.0);
        arp.setSwingPercent(std::clamp(static_cast<float>((swingPct - 50.0) * 2.0), -100.0f, 100.0f));
        const double spb = args["stepsPerBeat"].getWithDefault<double>(4.0);
        if (spb > 0.05) arp.setStepBeats(static_cast<float>(1.0 / spb));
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
        probe_.setInjectionPoint(enabled ? 1 : 0);
        probe_.setFrequencyHz(static_cast<float>(args["freqHz"].getWithDefault<double>(440.0)));
        probe_.setLevel(static_cast<float>(args["level"].getWithDefault<double>(0.25)));
        const int wf = static_cast<int>(args["waveform"].getWithDefault<double>(0));
        probe_.setWaveform(static_cast<abd::synth::ProbeWaveform>(std::clamp(wf, 0, 3)));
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
        if (path.empty()) return "{\"ok\":false}";
        std::lock_guard<std::mutex> lk(engineMutex_);
        const bool ok = engine_.mountBankFromFile(path);
        if (ok) syncStoreFromEngine();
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

    return "{}";
}

std::string Abdrmc303PluginEngine::getTelemetryJson() const
{
    std::string presetName;
    std::array<float, kScopeSize> scope {};
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        const_cast<Abdrmc303PluginEngine*>(this)->applyPendingProgramChangeLocked();
        const char* p = engine_.getCurrentPresetName();
        if (p) presetName = p;
        const std::uint32_t wp = scopeWritePos_.load(std::memory_order_acquire);
        for (std::size_t i = 0; i < kScopeSize; ++i)
            scope[i] = scopeRing_[(wp + i) % kScopeSize];
    }
    std::ostringstream os;
    os.imbue(std::locale::classic());
    os << "{\"activeVoices\":" << activeVoices_.load(std::memory_order_relaxed)
       << ",\"voiceMask\":" << voiceMask_.load(std::memory_order_relaxed)
       << ",\"presetName\":\"" << abd::plugin::jsonEscape(presetName) << "\""
       << ",\"drumMode\":" << (drumMode_.load(std::memory_order_relaxed) ? "true" : "false")
       << ",\"bankMounted\":" << (bankMounted_.load(std::memory_order_relaxed) ? "true" : "false")
       << ",\"peakL\":" << peakL_.load(std::memory_order_relaxed)
       << ",\"peakR\":" << peakR_.load(std::memory_order_relaxed)
       << ",\"scope\":[";
    for (std::size_t i = 0; i < kScopeSize; ++i)
    {
        if (i > 0) os << ',';
        os << scope[i];
    }
    os << "]}";
    return os.str();
}

} // namespace abd::mc303::plugin
