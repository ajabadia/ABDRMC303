#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

#include <algorithm>
#include <cmath>
#include <iomanip>
#include <locale>
#include <sstream>
#include <string>
#include <string_view>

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

void maybeReloadBankWaveLocked(abd::synth::mc303::Mc303SoundEngine& engine, std::string_view key, float engVal) noexcept
{
    if (!engine.isBankMounted()) return;
    const auto wIdx = static_cast<std::uint16_t>(std::max(0, static_cast<int>(std::lround(engVal))));
    if (key == "p1.wave") { (void)engine.loadPartialWaveOnDemand(0u, wIdx); return; }
    if (key == "p2.wave") { (void)engine.loadPartialWaveOnDemand(1u, wIdx); return; }
    if (key == "drum.padWave") {
        float sn = 36.0f; (void)engine.getParamByKey("drum.selectedNote", sn);
        (void)engine.loadDrumWaveOnDemand(static_cast<int>(std::lround(sn)), wIdx); return;
    }
    if (key.rfind("drum.", 0) == 0 && key.size() > 5u && key.rfind(".wave") == key.size() - 5u) {
        int note = 0; for (char c : key.substr(5, key.size() - 10)) { if (c < '0' || c > '9') return; note = note * 10 + (c - '0'); }
        (void)engine.loadDrumWaveOnDemand(note, wIdx);
    }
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
        const float engVal = registryToEngine(d.key, regVal);
        const bool ok = engine_.setParamByKey(d.key, engVal);
        if (ok) maybeReloadBankWaveLocked(engine_, d.key, engVal);
        drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
        return ok;
    }
    const float engVal = registryToEngine(key, value);
    const bool ok = engine_.setParamByKey(key, engVal);
    if (ok) maybeReloadBankWaveLocked(engine_, key, engVal);
    drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    return ok;
}

bool Abdrmc303PluginEngine::setEngineParamByKey(std::string_view key, float value) noexcept
{
    if (!std::isfinite(value)) return false;
    std::lock_guard<std::mutex> lk(engineMutex_);
    const bool ok = engine_.setParamByKey(key, value);
    if (ok) { maybeReloadBankWaveLocked(engine_, key, value); syncStoreFromEngine(); }
    drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    return ok;
}

bool Abdrmc303PluginEngine::deserializeEngineStateJson(std::string_view jsonText) noexcept
{
    if (jsonText.empty() || jsonText.size() > kMaxStateJsonBytes) return false;
    std::lock_guard<std::mutex> lk(engineMutex_);
    const bool ok = engine_.deserializeStateJson(jsonText);
    if (ok)
    {
        syncStoreFromEngine();
        updateCachedPresetNameLocked();
    }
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
    const auto& d = descriptors_[index];
    const float clamped = clampDescriptorValue(d, plainValue);
    paramStore_.setSlot(index, clamped);

    std::unique_lock<std::mutex> lk(engineMutex_, std::try_to_lock);
    if (lk.owns_lock()) { (void)engine_.setParamByKey(d.key, registryToEngine(d.key, clamped)); return; }
    dirtyParams_[index].store(true, std::memory_order_release);
    hasDirtyParams_.store(true, std::memory_order_release);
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

    std::ostringstream os;
    os.imbue(std::locale::classic());
    os << std::setprecision(6);
    os << "{\"schemaVersion\":2,\"preset\":" << preset << ",\"midiChannel\":" << midiChannel_;
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        const auto& d = descriptors_[i];
        float engineValue = 0.0f;
        float regValue = paramStore_.getSlot(i);
        if (engine_.getParamByKey(d.key, engineValue))
            regValue = clampDescriptorValue(d, engineToRegistry(d.key, engineValue));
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
    std::lock_guard<std::mutex> lk(engineMutex_);
    applyPendingProgramChangeLocked();

    choc::value::Value root;
    bool parsed = false;
    try { root = choc::json::parse(jsonText); parsed = root.isObject(); }
    catch (...) { parsed = false; }
    if (!parsed) return false;

    const bool isEngineDomain = root["schema"].isString()
        || (root["stateDomain"].isString() && root["stateDomain"].getWithDefault<std::string>("") == "engine");
    if (isEngineDomain)
    {
        const bool ok = engine_.deserializeStateJson(jsonText);
        if (ok) { syncStoreFromEngine(); updateCachedPresetNameLocked(); drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed); }
        return ok;
    }

    int presetIndex = -1;
    const auto pv = root["preset"];
    if (pv.isInt() || pv.isFloat()) presetIndex = static_cast<int>(pv.getWithDefault<double>(-1.0));
    if (presetIndex < 0)
    {
        const auto piv = root["presetIndex"];
        if (piv.isInt() || piv.isFloat()) presetIndex = static_cast<int>(piv.getWithDefault<double>(-1.0));
    }
    bool applied = false;
    if (presetIndex >= 0 && presetIndex < engine_.getFactoryPresetCount())
        applied = engine_.loadFactoryPreset(presetIndex) || applied;

    auto applyMembers = [&](auto& self, const auto& obj) -> void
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
                if (jsonNumericValue(m.value, ch)) midiChannel_ = std::clamp(static_cast<int>(std::lround(ch)), 0, 16);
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
                paramStore_.setSlot(static_cast<std::size_t>(di), regVal);
                applied = engine_.setParamByKey(d.key, registryToEngine(d.key, regVal)) || applied;
            }
            else
                applied = engine_.setParamByKey(name, raw) || applied;
        }
    };
    applyMembers(applyMembers, root);
    syncStoreFromEngine();
    updateCachedPresetNameLocked();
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
        updateCachedPresetNameLocked();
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