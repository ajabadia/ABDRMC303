#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

#include <algorithm>
#include <cmath>
#include <cstring>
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

void Abdrmc303PluginEngine::pushAudioParam(std::string_view key, float engineVal) noexcept
{
    AudioControlCmd cmd {};
    cmd.kind = AudioControlCmd::Kind::SetParam;
    const std::size_t len = std::min(key.size(), cmd.key.size() - 1u);
    std::memcpy(cmd.key.data(), key.data(), len);
    cmd.key[len] = '\0';
    cmd.engineValue = engineVal;
    (void)audioControlQueue_.push(cmd);
}

void Abdrmc303PluginEngine::pushAudioPreset(int presetIndex) noexcept
{
    AudioControlCmd cmd {};
    cmd.kind = AudioControlCmd::Kind::LoadPreset;
    cmd.index = presetIndex;
    (void)audioControlQueue_.push(cmd);
}

void Abdrmc303PluginEngine::pushAudioMidiChannel(int ch) noexcept
{
    AudioControlCmd cmd {};
    cmd.kind = AudioControlCmd::Kind::SetMidiChannel;
    cmd.index = ch;
    (void)audioControlQueue_.push(cmd);
}

void Abdrmc303PluginEngine::processMidiChunkControlLocked(const RawMidiChunk& chunk) const noexcept
{
    if (chunk.size == 0u) return;
    const std::uint8_t* data = chunk.bytes.data();
    const std::size_t size = chunk.size;
    if (data[0] == 0xF0u && size >= 11u) { (void)controlEngine_.processSysEx(data, size); return; }
    const std::uint8_t status = data[0] & 0xF0u;
    const int ch1To16 = static_cast<int>(data[0] & 0x0Fu) + 1;
    if (status >= 0x80u && status <= 0xE0u && !abd::midi::acceptsChannel(controlMidiChannel_, ch1To16))
        return;
    if (size > 3u) return;
    abd::synth::MidiEvent ev {};
    std::memcpy(ev.data, data, size);
    ev.size = static_cast<std::uint8_t>(size);
    controlEngine_.processMidiEvent(ev);
}

void Abdrmc303PluginEngine::drainControlSyncLocked() const noexcept
{
    if (hasControlDirtyParams_.exchange(false, std::memory_order_acq_rel))
    {
        for (std::size_t i = 0; i < kParamCount; ++i)
        {
            if (controlDirtyParams_[i].exchange(false, std::memory_order_acq_rel))
            {
                const auto& d = descriptors_[i];
                const float regVal = paramStore_.getSlot(i);
                (void)controlEngine_.setParamByKey(d.key, registryToEngine(d.key, regVal));
            }
        }
    }
    RawMidiChunk chunk {};
    while (controlMidiMirrorQueue_.pop(chunk))
        processMidiChunkControlLocked(chunk);
    applyPendingProgramChangeLocked();
}

bool Abdrmc303PluginEngine::setParamByKey(std::string_view key, float value) noexcept
{
    if (!std::isfinite(value)) return false;
    std::lock_guard<std::mutex> lk(controlMutex_);
    drainControlSyncLocked();
    const int di = findParamDescriptor(descriptors_, key);
    if (di >= 0)
    {
        const auto& d = descriptors_[static_cast<std::size_t>(di)];
        const float regVal = clampDescriptorValue(d, value);
        paramStore_.setSlot(static_cast<std::size_t>(di), regVal);
        const float engVal = registryToEngine(d.key, regVal);
        const bool ok = controlEngine_.setParamByKey(d.key, engVal);
        if (ok)
        {
            maybeReloadBankWaveLocked(controlEngine_, d.key, engVal);
            pushAudioParam(d.key, engVal);
        }
        drumMode_.store(controlEngine_.isActiveStateDrumMode(), std::memory_order_relaxed);
        return ok;
    }
    const float engVal = registryToEngine(key, value);
    const bool ok = controlEngine_.setParamByKey(key, engVal);
    if (ok)
    {
        maybeReloadBankWaveLocked(controlEngine_, key, engVal);
        pushAudioParam(key, engVal);
    }
    drumMode_.store(controlEngine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    return ok;
}

bool Abdrmc303PluginEngine::setEngineParamByKey(std::string_view key, float value) noexcept
{
    if (!std::isfinite(value)) return false;
    std::array<float, kParamCount> regValues {};
    std::array<bool, kParamCount> hasValue {};
    bool ok = false;
    bool drum = false;
    {
        std::lock_guard<std::mutex> lk(controlMutex_);
        drainControlSyncLocked();
        ok = controlEngine_.setParamByKey(key, value);
        if (ok)
        {
            maybeReloadBankWaveLocked(controlEngine_, key, value);
            snapshotStoreFromEngineLocked(regValues, hasValue);
            applyStoreSnapshot(regValues, hasValue);
            pushAudioParam(key, value);
        }
        drum = controlEngine_.isActiveStateDrumMode();
    }
    drumMode_.store(drum, std::memory_order_relaxed);
    return ok;
}

bool Abdrmc303PluginEngine::getParamByKey(std::string_view key, float& outValue) const noexcept
{
    std::lock_guard<std::mutex> lk(controlMutex_);
    drainControlSyncLocked();
    const int di = findParamDescriptor(descriptors_, key);
    if (di >= 0)
    {
        const auto& d = descriptors_[static_cast<std::size_t>(di)];
        float engineValue = 0.0f;
        if (!controlEngine_.getParamByKey(d.key, engineValue))
        {
            outValue = paramStore_.getSlot(static_cast<std::size_t>(di));
            return false;
        }
        outValue = clampDescriptorValue(d, engineToRegistry(d.key, engineValue));
        return true;
    }
    return controlEngine_.getParamByKey(key, outValue);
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
    dirtyParams_[index].store(true, std::memory_order_release);
    hasDirtyParams_.store(true, std::memory_order_release);
    controlDirtyParams_[index].store(true, std::memory_order_release);
    hasControlDirtyParams_.store(true, std::memory_order_release);
}

void Abdrmc303PluginEngine::applyPendingProgramChangeLocked() const noexcept
{
    const int pendingPc = controlEngine_.consumePendingProgramChange();
    if (pendingPc < 0) return;
    const int count = controlEngine_.getFactoryPresetCount();
    if (count <= 0) return;
    if (controlEngine_.loadFactoryPreset(pendingPc % count))
    {
        syncStoreFromEngine();
        updateCachedPresetNameLocked();
        drumMode_.store(controlEngine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    }
}

void Abdrmc303PluginEngine::syncStoreFromEngine() const noexcept
{
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        float v = 0.0f;
        if (controlEngine_.getParamByKey(descriptors_[i].key, v))
            paramStore_.setSlot(i, std::clamp(engineToRegistry(descriptors_[i].key, v), descriptors_[i].minValue, descriptors_[i].maxValue));
        else
            paramStore_.setSlot(i, descriptors_[i].defaultValue);
    }
}

} // namespace abd::mc303::plugin
