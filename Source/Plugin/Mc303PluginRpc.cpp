#include "Mc303PluginAdapter.h"

#include <choc/text/choc_JSON.h>

#include <algorithm>
#include <sstream>
#include <string>
#include <string_view>

namespace abd::mc303::plugin
{

std::string Abdrmc303PluginEngine::handleCustomBridgeCall(std::string_view method, std::string_view argsJson)
{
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
        os << "{\"ok\":true,\"value\":" << val << "}";
        return os.str();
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

    if (method == "mountBankFromFile")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string path = args["filePath"].getWithDefault<std::string>("");
        if (path.empty()) return "{\"ok\":false}";
        const bool ok = engine_.mountBankFromFile(path);
        return ok ? "{\"ok\":true}" : "{\"ok\":false}";
    }

    if (method == "getBankStatus")
    {
        return std::string("{\"bankMounted\":") + (engine_.isBankMounted() ? "true" : "false") + "}";
    }

    return "{}";
}

std::string Abdrmc303PluginEngine::getTelemetryJson() const
{
    const char* preset = engine_.getCurrentPresetName();
    std::ostringstream os;
    os << "{\"activeVoices\":" << engine_.getActiveVoiceCount()
       << ",\"voiceMask\":" << engine_.getVoiceActivityMask()
       << ",\"presetName\":\"" << abd::plugin::jsonEscape(preset ? preset : "") << "\""
       << ",\"drumMode\":" << (engine_.isActiveStateDrumMode() ? "true" : "false")
       << ",\"bankMounted\":" << (engine_.isBankMounted() ? "true" : "false")
       << ",\"peakL\":" << peakL_.load(std::memory_order_relaxed)
       << ",\"peakR\":" << peakR_.load(std::memory_order_relaxed)
       << ",\"scope\":[";
    const std::uint32_t wp = scopeWritePos_.load(std::memory_order_acquire);
    for (std::size_t i = 0; i < kScopeSize; ++i)
    {
        if (i > 0) os << ',';
        os << scopeRing_[(wp + i) % kScopeSize];
    }
    os << "]}";
    return os.str();
}

} // namespace abd::mc303::plugin
