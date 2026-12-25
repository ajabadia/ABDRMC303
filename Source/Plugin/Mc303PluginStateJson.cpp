#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

#include <algorithm>
#include <cmath>
#include <iomanip>
#include <locale>
#include <sstream>
#include <string>
#include <string_view>
#include <vector>

namespace abd::mc303::plugin
{
namespace
{
constexpr std::size_t kMaxStateJsonBytes = 524288u;

int findParamDescriptor(
    const std::array<abd::plugin::ParamDescriptor, Abdrmc303PluginEngine::kParamCount>& ds,
    std::string_view key) noexcept
{
    for (std::size_t i = 0; i < ds.size(); ++i) if (key == ds[i].key) return static_cast<int>(i);
    return -1;
}

float clampDescriptorValue(const abd::plugin::ParamDescriptor& d, float value) noexcept
{
    float v = std::clamp(value, d.minValue, d.maxValue);
    if ((d.flags & (abd::plugin::kParamStepped | abd::plugin::kParamBoolean)) != 0u)
        v = std::clamp(std::round(v), d.minValue, d.maxValue);
    return v;
}

bool jsonNumericValue(const choc::value::ValueView& v, float& out) noexcept
{
    if (v.isFloat() || v.isInt()) { out = static_cast<float>(v.getWithDefault<double>(0.0)); return std::isfinite(out); }
    if (v.isBool()) { out = v.getWithDefault<bool>(false) ? 1.0f : 0.0f; return true; }
    return false;
}

struct PendingParam
{
    int descriptorIndex;
    std::string key;
    float regValue;
    float engineValue;
};
} // namespace

void Abdrmc303PluginEngine::snapshotStoreFromEngineLocked(
    std::array<float, kParamCount>& regValues,
    std::array<bool, kParamCount>& hasValue) const noexcept
{
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        float v = 0.0f;
        hasValue[i] = controlEngine_.getParamByKey(descriptors_[i].key, v);
        if (hasValue[i])
            regValues[i] = std::clamp(engineToRegistry(descriptors_[i].key, v), descriptors_[i].minValue, descriptors_[i].maxValue);
    }
}

void Abdrmc303PluginEngine::applyStoreSnapshot(
    const std::array<float, kParamCount>& regValues,
    const std::array<bool, kParamCount>& hasValue) const noexcept
{
    for (std::size_t i = 0; i < kParamCount; ++i)
        paramStore_.setSlot(i, hasValue[i] ? regValues[i] : descriptors_[i].defaultValue);
}

bool Abdrmc303PluginEngine::deserializeEngineStateJson(std::string_view jsonText) noexcept
{
    if (jsonText.empty() || jsonText.size() > kMaxStateJsonBytes) return false;
    std::array<float, kParamCount> regValues {};
    std::array<bool, kParamCount> hasValue {};
    bool ok = false;
    bool drum = false;
    {
        std::lock_guard<std::mutex> lk(controlMutex_);
        drainControlSyncLocked();
        ok = controlEngine_.deserializeStateJson(jsonText);
        if (ok)
        {
            snapshotStoreFromEngineLocked(regValues, hasValue);
            updateCachedPresetNameLocked();
            applyStoreSnapshot(regValues, hasValue);
            for (std::size_t i = 0; i < kParamCount; ++i)
                if (hasValue[i]) pushAudioParam(descriptors_[i].key, registryToEngine(descriptors_[i].key, regValues[i]));
        }
        drum = controlEngine_.isActiveStateDrumMode();
    }
    drumMode_.store(drum, std::memory_order_relaxed);
    return ok;
}

std::string Abdrmc303PluginEngine::serializeStateJson() const
{
    std::array<float, kParamCount> regValues {};
    std::array<bool, kParamCount> hasValue {};
    std::string engineJson;
    int midiCh = 0;
    {
        std::lock_guard<std::mutex> lk(controlMutex_);
        drainControlSyncLocked();
        engineJson = controlEngine_.serializeStateJson();
        midiCh = controlMidiChannel_;
        snapshotStoreFromEngineLocked(regValues, hasValue);
    }

    choc::value::Value parsed;
    bool parsedOk = false;
    try
    {
        parsed = choc::json::parse(engineJson);
        parsedOk = parsed.isObject();
    }
    catch (...) { parsedOk = false; }

    int preset = 0;
    if (parsedOk) preset = static_cast<int>(parsed["preset"].getWithDefault<double>(0.0));

    std::ostringstream os;
    os.imbue(std::locale::classic());
    os << std::setprecision(6);
    os << "{\"schemaVersion\":2,\"preset\":" << preset << ",\"midiChannel\":" << midiCh;
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        const auto& d = descriptors_[i];
        const float regValue = hasValue[i] ? regValues[i] : paramStore_.getSlot(i);
        if (std::isfinite(regValue))
            os << ",\"" << d.key << "\":" << static_cast<double>(regValue);
    }
    if (parsedOk)
    {
        for (std::uint32_t j = 0; j < parsed.size(); ++j)
        {
            const auto m = parsed.getObjectMemberAt(j);
            const std::string_view name(m.name);
            if (name == "preset") continue;
            if (findParamDescriptor(descriptors_, name) >= 0) continue;
            float v = 0.0f;
            if (!jsonNumericValue(m.value, v)) continue;
            os << ",\"" << abd::plugin::jsonEscape(name) << "\":" << static_cast<double>(v);
        }
    }
    os << "}";
    return os.str();
}

bool Abdrmc303PluginEngine::deserializeStateJson(std::string_view jsonText)
{
    if (jsonText.empty() || jsonText.size() > kMaxStateJsonBytes || jsonText.front() != '{') return false;

    choc::value::Value root;
    bool parsed = false;
    try
    {
        root = choc::json::parse(jsonText);
        parsed = root.isObject();
    }
    catch (...) { parsed = false; }
    if (!parsed) return false;

    const bool isEngineDomain = root["schema"].isString()
        || (root["stateDomain"].isString() && root["stateDomain"].getWithDefault<std::string>("") == "engine");

    int presetIndex = -1;
    if (!isEngineDomain)
    {
        const auto pv = root["preset"];
        if (pv.isInt() || pv.isFloat()) presetIndex = static_cast<int>(pv.getWithDefault<double>(-1.0));
        if (presetIndex < 0)
        {
            const auto piv = root["presetIndex"];
            if (piv.isInt() || piv.isFloat()) presetIndex = static_cast<int>(piv.getWithDefault<double>(-1.0));
        }
    }

    int newMidiChannel = -1;
    std::vector<PendingParam> updates;
    if (!isEngineDomain)
    {
        auto collectMembers = [&](auto& self, const auto& obj) -> void
        {
            for (std::uint32_t i = 0; i < obj.size(); ++i)
            {
                const auto m = obj.getObjectMemberAt(i);
                const std::string_view name(m.name);
                if (name == "preset" || name == "presetIndex" || name == "presetName" || name == "schema" || name == "schemaVersion" || name == "stateDomain")
                    continue;
                if (name == "midiChannel")
                {
                    float ch = 0.0f;
                    if (jsonNumericValue(m.value, ch)) newMidiChannel = std::clamp(static_cast<int>(std::lround(ch)), 0, 16);
                    continue;
                }
                if (name == "params" && m.value.isObject())
                {
                    self(self, m.value);
                    continue;
                }
                float raw = 0.0f;
                if (!jsonNumericValue(m.value, raw)) continue;
                const int di = findParamDescriptor(descriptors_, name);
                if (di >= 0)
                {
                    const auto& d = descriptors_[static_cast<std::size_t>(di)];
                    const float regVal = clampDescriptorValue(d, raw);
                    updates.push_back({ di, std::string(d.key), regVal, registryToEngine(d.key, regVal) });
                }
                else
                    updates.push_back({ -1, std::string(name), raw, raw });
            }
        };
        collectMembers(collectMembers, root);
    }

    bool applied = false;
    bool drum = false;
    std::array<float, kParamCount> regValues {};
    std::array<bool, kParamCount> hasValue {};
    {
        std::lock_guard<std::mutex> lk(controlMutex_);
        drainControlSyncLocked();
        if (isEngineDomain)
        {
            const bool ok = controlEngine_.deserializeStateJson(jsonText);
            if (ok)
            {
                snapshotStoreFromEngineLocked(regValues, hasValue);
                updateCachedPresetNameLocked();
                applyStoreSnapshot(regValues, hasValue);
                for (std::size_t i = 0; i < kParamCount; ++i)
                    if (hasValue[i]) pushAudioParam(descriptors_[i].key, registryToEngine(descriptors_[i].key, regValues[i]));
            }
            applied = ok;
            drum = controlEngine_.isActiveStateDrumMode();
        }
        else
        {
            if (presetIndex >= 0 && presetIndex < controlEngine_.getFactoryPresetCount())
            {
                if (controlEngine_.loadFactoryPreset(presetIndex))
                {
                    applied = true;
                    pushAudioPreset(presetIndex);
                }
            }
            if (newMidiChannel >= 0)
            {
                controlMidiChannel_ = newMidiChannel;
                pushAudioMidiChannel(newMidiChannel);
            }
            for (const auto& u : updates)
            {
                if (u.descriptorIndex >= 0)
                    paramStore_.setSlot(static_cast<std::size_t>(u.descriptorIndex), u.regValue);
                if (controlEngine_.setParamByKey(u.key, u.engineValue))
                {
                    applied = true;
                    pushAudioParam(u.key, u.engineValue);
                }
            }
            snapshotStoreFromEngineLocked(regValues, hasValue);
            updateCachedPresetNameLocked();
            applyStoreSnapshot(regValues, hasValue);
            drum = controlEngine_.isActiveStateDrumMode();
        }
    }
    if (!isEngineDomain || applied) drumMode_.store(drum, std::memory_order_relaxed);
    return applied;
}

} // namespace abd::mc303::plugin
