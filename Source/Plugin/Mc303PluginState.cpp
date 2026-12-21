#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
#include <string_view>

namespace abd::mc303::plugin
{
namespace
{
int findParamDescriptor(
    const std::array<abd::plugin::ParamDescriptor, Abdrmc303PluginEngine::kParamCount>& ds,
    std::string_view key) noexcept
{
    for (std::size_t i = 0; i < ds.size(); ++i)
    {
        if (key == ds[i].key) return static_cast<int>(i);
    }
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
    if (v.isFloat() || v.isInt())
    {
        out = static_cast<float>(v.getWithDefault<double>(0.0));
        return std::isfinite(out);
    }
    if (v.isBool())
    {
        out = v.getWithDefault<bool>(false) ? 1.0f : 0.0f;
        return true;
    }
    return false;
}
} // namespace

bool Abdrmc303PluginEngine::setParamByKey(std::string_view key, float value) noexcept
{
    if (!std::isfinite(value)) return false;
    std::lock_guard<std::mutex> lk(engineMutex_);
    const int di = findParamDescriptor(descriptors_, key);
    if (di >= 0)
    {
        const auto& d = descriptors_[static_cast<std::size_t>(di)];
        const float regVal = clampDescriptorValue(d, value);
        paramStore_.setSlot(static_cast<std::size_t>(di), regVal);
        if (std::string_view(d.key) == "midi.channel")
        {
            midiChannel_ = static_cast<int>(std::lround(regVal));
            drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
            return true;
        }
        const bool ok = engine_.setParamByKey(d.key, registryToEngine(d.key, regVal));
        drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
        return ok;
    }
    const bool ok = engine_.setParamByKey(key, registryToEngine(key, value));
    drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    return ok;
}

bool Abdrmc303PluginEngine::setEngineParamByKey(std::string_view key, float value) noexcept
{
    if (!std::isfinite(value)) return false;
    std::lock_guard<std::mutex> lk(engineMutex_);
    const bool ok = engine_.setParamByKey(key, value);
    if (ok) syncStoreFromEngine();
    drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    return ok;
}

bool Abdrmc303PluginEngine::deserializeEngineStateJson(std::string_view jsonText) noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    const bool ok = engine_.deserializeStateJson(jsonText);
    if (ok) syncStoreFromEngine();
    drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    return ok;
}

bool Abdrmc303PluginEngine::getParamByKey(std::string_view key, float& outValue) const noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    const int di = findParamDescriptor(descriptors_, key);
    if (di >= 0)
    {
        const auto& d = descriptors_[static_cast<std::size_t>(di)];
        float engineValue = 0.0f;
        if (!engine_.getParamByKey(d.key, engineValue))
        {
            outValue = paramStore_.getSlot(static_cast<std::size_t>(di));
            return false;
        }
        outValue = clampDescriptorValue(d, engineToRegistry(d.key, engineValue));
        return true;
    }
    return engine_.getParamByKey(key, outValue);
}

float Abdrmc303PluginEngine::getParamByIndex(std::uint32_t index) const noexcept
{
    if (index >= descriptors_.size()) return 0.0f;
    return paramStore_.getSlot(index);
}

void Abdrmc303PluginEngine::setParamByIndex(std::uint32_t index, float plainValue) noexcept
{
    if (index >= descriptors_.size() || !std::isfinite(plainValue)) return;
    std::lock_guard<std::mutex> lk(engineMutex_);
    const auto& d = descriptors_[index];
    const float clamped = clampDescriptorValue(d, plainValue);
    paramStore_.setSlot(index, clamped);
    if (std::string_view(d.key) == "midi.channel")
    {
        midiChannel_ = static_cast<int>(std::lround(clamped));
        return;
    }
    (void)engine_.setParamByKey(d.key, registryToEngine(d.key, clamped));
}

std::string Abdrmc303PluginEngine::serializeStateJson() const
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    const_cast<Abdrmc303PluginEngine*>(this)->applyPendingProgramChangeLocked();
    const std::string engineJson = engine_.serializeStateJson();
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

    std::string json = "{\"preset\":" + std::to_string(preset);
    char buf[160] {};
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        const auto& d = descriptors_[i];
        float engineValue = 0.0f;
        float regValue = paramStore_.getSlot(i);
        if (engine_.getParamByKey(d.key, engineValue))
            regValue = clampDescriptorValue(d, engineToRegistry(d.key, engineValue));
        std::snprintf(buf, sizeof(buf), ",\"%s\":%.6g", d.key, static_cast<double>(regValue));
        json += buf;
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

            std::snprintf(buf, sizeof(buf), ",\"%s\":%.6g",
                          abd::plugin::jsonEscape(name).c_str(), static_cast<double>(v));
            json += buf;
        }
    }
    json += "}";
    return json;
}

bool Abdrmc303PluginEngine::deserializeStateJson(std::string_view jsonText)
{
    if (jsonText.empty() || jsonText.front() != '{') return false;
    std::lock_guard<std::mutex> lk(engineMutex_);
    applyPendingProgramChangeLocked();

    choc::value::Value root;
    bool parsed = false;
    try
    {
        root = choc::json::parse(jsonText);
        parsed = root.isObject();
    }
    catch (...) { parsed = false; }
    if (!parsed) return false;

    // Legacy state v1 keeps engine-space values under schema/params.
    if (root["schema"].isString())
    {
        const bool ok = engine_.deserializeStateJson(jsonText);
        if (ok)
        {
            syncStoreFromEngine();
            drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
        }
        return ok;
    }

    int presetIndex = -1;
    const auto pv = root["preset"];
    if (pv.isInt() || pv.isFloat())
        presetIndex = static_cast<int>(pv.getWithDefault<double>(-1.0));
    if (presetIndex < 0)
    {
        const auto piv = root["presetIndex"];
        if (piv.isInt() || piv.isFloat())
            presetIndex = static_cast<int>(piv.getWithDefault<double>(-1.0));
    }
    bool applied = false;
    if (presetIndex >= 0)
    {
        const int count = engine_.getFactoryPresetCount();
        if (count > 0 && presetIndex < count)
            applied = engine_.loadFactoryPreset(presetIndex) || applied;
    }

    auto applyMembers = [&](auto& self, const auto& obj) -> void
    {
        for (std::uint32_t i = 0; i < obj.size(); ++i)
        {
            const auto m = obj.getObjectMemberAt(i);
            const std::string_view name(m.name);
            if (name == "preset" || name == "presetIndex" || name == "presetName" || name == "schema")
                continue;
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
                paramStore_.setSlot(static_cast<std::size_t>(di), regVal);
                if (std::string_view(d.key) == "midi.channel")
                {
                    midiChannel_ = static_cast<int>(std::lround(regVal));
                    applied = true;
                }
                else
                    applied = engine_.setParamByKey(d.key, registryToEngine(d.key, regVal)) || applied;
            }
            else
                applied = engine_.setParamByKey(name, raw) || applied;
        }
    };
    applyMembers(applyMembers, root);
    syncStoreFromEngine();
    drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    return applied;
}

void Abdrmc303PluginEngine::applyPendingProgramChangeLocked() noexcept
{
    const int pendingPc = engine_.consumePendingProgramChange();
    if (pendingPc < 0) return;
    const int count = engine_.getFactoryPresetCount();
    if (count <= 0) return;
    if (engine_.loadFactoryPreset(pendingPc % count))
    {
        syncStoreFromEngine();
        drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    }
}

void Abdrmc303PluginEngine::syncStoreFromEngine() noexcept
{
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        float v = 0.0f;
        if (engine_.getParamByKey(descriptors_[i].key, v))
            paramStore_.setSlot(i, std::clamp(engineToRegistry(descriptors_[i].key, v), descriptors_[i].minValue, descriptors_[i].maxValue));
        else
            paramStore_.setSlot(i, descriptors_[i].defaultValue);
    }
}

} // namespace abd::mc303::plugin
