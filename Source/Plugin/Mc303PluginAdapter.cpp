#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

namespace abd::mc303::plugin
{

Abdrmc303PluginEngine::Abdrmc303PluginEngine()
{
    groups_.addGroup({ 1u, "Partials", 0u });
    groups_.addGroup({ 2u, "Filter", 0u });
    groups_.addGroup({ 3u, "Envelopes", 0u });
    groups_.addGroup({ 4u, "LFO", 0u });
    groups_.addGroup({ 5u, "Voice", 0u });
    groups_.addGroup({ 6u, "FX", 0u });
    groups_.addGroup({ 7u, "Drum", 0u });
    groups_.addGroup({ 8u, "System", 0u });

    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        const auto& s = ABDRMC303::Registry::kParameters[i];
        std::uint32_t flags = abd::plugin::kParamAutomatable;
        if (s.valueType == 3u) flags |= abd::plugin::kParamBoolean;
        else if (s.isDiscrete) flags |= abd::plugin::kParamStepped;
        descriptors_[i] = { s.index, s.id, s.name, s.group, s.minValue, s.maxValue, s.defaultValue, flags };
        paramStore_.registerSlot(abd::synth::FlatParamSlotMeta {
            s.id, s.minValue, s.maxValue, s.defaultValue, s.isDiscrete
        });
        groups_.assignParam(s.index, groupIdForName(s.group));
    }
    controlEngine_.prepare(48000.0, 512);
    audioEngine_.prepare(48000.0, 512);
    probe_.prepare(48000.0);
    syncStoreFromEngine();
    updateCachedPresetNameLocked();
}

void Abdrmc303PluginEngine::prepare(double sampleRate, int maxBlockSize) noexcept
{
    std::lock_guard<std::mutex> lk(controlMutex_);
    sampleRate_ = (sampleRate > 1000.0) ? sampleRate : 48000.0;
    sampleRateAtomic_.store(sampleRate_, std::memory_order_release);
    controlEngine_.prepare(sampleRate_, maxBlockSize);
    audioEngine_.prepare(sampleRate_, maxBlockSize);
    probe_.setSampleRate(sampleRate_);
}

void Abdrmc303PluginEngine::reset() noexcept
{
    std::lock_guard<std::mutex> lk(controlMutex_);
    controlEngine_.reset();
    audioEngine_.reset();
    probe_.reset();
    uiCmdQueue_.clear();
    audioMidiQueue_.clear();
    controlMidiMirrorQueue_.clear();
    audioControlQueue_.clear();
    arpMailbox_.reset();
    hasDirtyParams_.store(false, std::memory_order_release);
    hasControlDirtyParams_.store(false, std::memory_order_release);
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        dirtyParams_[i].store(false, std::memory_order_relaxed);
        controlDirtyParams_[i].store(false, std::memory_order_relaxed);
    }
    audioTransport_ = {};
    transportBpmAtomic_.store(0.0, std::memory_order_relaxed);
    transportMasterTuneAtomic_.store(0.0f, std::memory_order_relaxed);
    hasTransportUpdateAtomic_.store(false, std::memory_order_relaxed);
    hasControlInputsAtomic_.store(false, std::memory_order_relaxed);
    clearControlInputsAtomic_.store(false, std::memory_order_relaxed);
    peakL_.store(0.0f, std::memory_order_relaxed);
    peakR_.store(0.0f, std::memory_order_relaxed);
    for (auto& s : scopeRing_) s.store(0.0f, std::memory_order_relaxed);
    scopeWritePos_.store(0u, std::memory_order_release);
}

const char* Abdrmc303PluginEngine::getEngineTypeId() const noexcept { return controlEngine_.getEngineTypeId(); }
const char* Abdrmc303PluginEngine::getEngineDisplayName() const noexcept { return controlEngine_.getEngineDisplayName(); }
abd::engines::EngineDescriptor Abdrmc303PluginEngine::getDescriptor() const noexcept { return controlEngine_.getDescriptor(); }

const abd::engines::EngineControlInputDescriptor*
Abdrmc303PluginEngine::getControlInputDescriptors(std::size_t& outCount) const noexcept
{
    return controlEngine_.getControlInputDescriptors(outCount);
}

int Abdrmc303PluginEngine::getFactoryPresetCount() const noexcept
{
    std::lock_guard<std::mutex> lk(controlMutex_);
    return controlEngine_.getFactoryPresetCount();
}

const char* Abdrmc303PluginEngine::getFactoryPresetName(int i) const noexcept
{
    std::lock_guard<std::mutex> lk(controlMutex_);
    return controlEngine_.getFactoryPresetName(i);
}

int Abdrmc303PluginEngine::getFactoryPresetCategory(int i) const noexcept
{
    std::lock_guard<std::mutex> lk(controlMutex_);
    return controlEngine_.getFactoryPresetCategory(i);
}

bool Abdrmc303PluginEngine::loadFactoryPreset(int index) noexcept
{
    std::array<float, kParamCount> regValues {};
    std::array<bool, kParamCount> hasValue {};
    bool ok = false;
    bool drum = false;
    {
        std::lock_guard<std::mutex> lk(controlMutex_);
        drainControlSyncLocked();
        (void)controlEngine_.consumePendingProgramChange();
        ok = controlEngine_.loadFactoryPreset(index);
        if (ok)
        {
            snapshotStoreFromEngineLocked(regValues, hasValue);
            updateCachedPresetNameLocked();
            drum = controlEngine_.isActiveStateDrumMode();
            applyStoreSnapshot(regValues, hasValue);
            pushAudioPreset(index);
        }
    }
    if (ok) drumMode_.store(drum, std::memory_order_relaxed);
    return ok;
}

const char* Abdrmc303PluginEngine::getCurrentPresetName() const noexcept
{
    return currentPresetName_.data();
}

std::size_t Abdrmc303PluginEngine::getParamCount() const noexcept { return descriptors_.size(); }
const abd::plugin::ParamDescriptor* Abdrmc303PluginEngine::getParamDescriptors() const noexcept { return descriptors_.data(); }

} // namespace abd::mc303::plugin

namespace abd::plugin
{

const PluginDescriptor& getPluginDescriptor()
{
    static const PluginDescriptor kDesc {
        "com.abdsynths.abdrmc303",
        "ABDRMC-303",
        "ABD Synths",
        "https://abdsynths.com",
        "0.1.0",
        "Roland MC-303 Groovebox Sound Module Synthesizer",
        'M303',
        1024,
        768,
        true,
        true,
        0u,
    };
    return kDesc;
}

std::unique_ptr<IPluginEngine> createPluginEngine()
{
    return std::make_unique<abd::mc303::plugin::Abdrmc303PluginEngine>();
}

} // namespace abd::plugin
