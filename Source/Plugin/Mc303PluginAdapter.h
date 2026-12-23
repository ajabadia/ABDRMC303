#pragma once

#include "DiagnosticProbe/DiagnosticSignalProbe.h"
#include "PluginWrapper/IPluginEngine.h"
#include "PluginWrapper/ParamGrouping.h"
#include "PluginWrapper/PluginBridgeJson.h"
#include "PluginWrapper/PluginEngineBase.h"
#include "PluginWrapper/SpscQueue.h"
#include "SynthCore/FlatParamStore.h"
#include "SynthCore/MidiChannelFilter.h"
#include "SynthEngines/Mc303/Mc303SoundEngine.h"
#include "../Generated/ParameterRegistry.gen.h"

#include <choc/text/choc_JSON.h>

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <mutex>
#include <string>
#include <string_view>
#include <type_traits>

namespace abd::mc303::plugin
{

[[nodiscard]] inline bool jsonBool(const choc::value::ValueView& v, const char* key, bool def) noexcept
{
    if (!v.hasObjectMember(key)) return def;
    const auto& m = v[key];
    if (m.isBool()) return m.getWithDefault<bool>(def);
    if (m.isInt() || m.isFloat()) return m.getWithDefault<double>(def ? 1.0 : 0.0) > 0.5;
    return def;
}

struct UiCommand
{
    int type { 0 }; // 0=noteOn, 1=noteOff, 2=allNotesOff, 3=pitchBend, 4=modWheel, 5=sustainPedal, 6=tempoBpm
    float value { 0.0f };
    bool down { false };
    int note { 60 };
};
static_assert(std::is_trivially_copyable_v<UiCommand>);

struct RawMidiChunk
{
    std::array<std::uint8_t, 1024> bytes {};
    std::uint16_t size { 0 };
};
static_assert(std::is_trivially_copyable_v<RawMidiChunk>);

class Abdrmc303PluginEngine final : public abd::plugin::PluginEngineBase
{
public:
    static constexpr std::size_t kParamCount = ABDRMC303::Registry::kParameterCount;
    static constexpr std::size_t kScopeSize = 128;

    Abdrmc303PluginEngine();
    ~Abdrmc303PluginEngine() override = default;

    void prepare(double sampleRate, int maxBlockSize) noexcept override;
    void reset() noexcept override;

    [[nodiscard]] const char* getEngineTypeId() const noexcept override;
    [[nodiscard]] const char* getEngineDisplayName() const noexcept override;
    [[nodiscard]] abd::engines::EngineDescriptor getDescriptor() const noexcept override;
    [[nodiscard]] bool supportsDrumMode() const noexcept override { return true; }

    [[nodiscard]] const abd::engines::EngineControlInputDescriptor* getControlInputDescriptors(
        std::size_t& outCount) const noexcept override;
    void setControlInputs(const float* valuesByDestId, std::size_t arraySize) noexcept override;
    void clearControlInputs() noexcept override;
    void setTransportContext(const abd::engines::EngineTransportContext& ctx) noexcept override;

    [[nodiscard]] int getFactoryPresetCount() const noexcept override;
    [[nodiscard]] const char* getFactoryPresetName(int index) const noexcept override;
    [[nodiscard]] int getFactoryPresetCategory(int index) const noexcept override;
    bool loadFactoryPreset(int index) noexcept override;
    [[nodiscard]] const char* getCurrentPresetName() const noexcept override;

    [[nodiscard]] bool setParamByKey(std::string_view key, float value) noexcept override;
    [[nodiscard]] bool getParamByKey(std::string_view key, float& outValue) const noexcept override;

    [[nodiscard]] std::string serializeStateJson() const override;
    bool deserializeStateJson(std::string_view jsonText) override;

    void noteOn(int midiNote, float velocity01, float accent01 = 0.0f) noexcept override;
    void noteOff(int midiNote) noexcept override;
    void allNotesOff() noexcept override;
    void setSustainPedal(bool down) noexcept override;
    void handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept override;

    [[nodiscard]] bool renderBlock(float* outL, float* outR, int numSamples) noexcept override;
    void processBlockBypassed(float* outL, float* outR, int numSamples) noexcept;

    [[nodiscard]] std::size_t getParamCount() const noexcept override;
    [[nodiscard]] const abd::plugin::ParamDescriptor* getParamDescriptors() const noexcept override;
    [[nodiscard]] float getParamByIndex(std::uint32_t index) const noexcept override;
    void setParamByIndex(std::uint32_t index, float plainValue) noexcept override;

    [[nodiscard]] std::uint32_t getLatencySamples() const noexcept override { return 0u; }
    [[nodiscard]] std::uint32_t getTailSamples() const noexcept override;

    std::string handleCustomBridgeCall(std::string_view method, std::string_view argsJson) override;
    [[nodiscard]] std::string getTelemetryJson() const override;
    bool bootstrapWorkspaceAndMountBank();

    void syncStoreFromEngine() noexcept;
    // Engine-unit (physical) writes used by the WebUI. Each one takes the lock and refreshes drumMode_.
    bool setEngineParamByKey(std::string_view key, float value) noexcept;
    bool deserializeEngineStateJson(std::string_view jsonText) noexcept;

private:
    void applyPendingProgramChangeLocked() noexcept;
    void updateCachedPresetNameLocked();
    [[nodiscard]] bool isAllowedBankFilePath(std::string_view rawPath) const;
    void processRawMidiLocked(const std::uint8_t* data, std::size_t size) noexcept;
    void snapshotStoreFromEngineLocked(std::array<float, kParamCount>& regValues, std::array<bool, kParamCount>& hasValue) const noexcept;
    void applyStoreSnapshot(const std::array<float, kParamCount>& regValues, const std::array<bool, kParamCount>& hasValue) noexcept;
    [[nodiscard]] std::string getBankStatusJson() const;
    [[nodiscard]] std::string getFactoryPresetsJson() const;
    [[nodiscard]] std::string getActiveDrumKitMetaJson() const;
    bool setArpConfigFromArgs(const choc::value::ValueView& args);

    double sampleRate_ { 48000.0 };
    std::atomic<double> sampleRateAtomic_ { 48000.0 };
    int midiChannel_ { 0 };
    abd::synth::mc303::Mc303SoundEngine engine_;
    std::array<abd::plugin::ParamDescriptor, kParamCount> descriptors_ {};
    abd::synth::FlatParamStore<kParamCount> paramStore_ {};
    std::array<std::atomic<bool>, kParamCount> dirtyParams_ {};
    std::atomic<bool> hasDirtyParams_ { false };
    abd::plugin::ParamGroupRegistry groups_ {};
    abd::synth::DiagnosticSignalProbe probe_ {};
    abd::plugin::SpscQueue<UiCommand, 256> uiCmdQueue_;
    abd::plugin::SpscQueue<RawMidiChunk, 32> rawMidiQueue_ {};
    std::atomic<float> peakL_ { 0.0f };
    std::atomic<float> peakR_ { 0.0f };
    std::atomic<int> activeVoices_ { 0 };
    std::atomic<std::uint32_t> voiceMask_ { 0u };
    std::atomic<bool> drumMode_ { false };
    std::atomic<bool> bankMounted_ { false };
    std::array<std::atomic<float>, kScopeSize> scopeRing_ {};
    std::atomic<std::uint32_t> scopeWritePos_ { 0u };
    mutable std::mutex presetNameMutex_;
    std::string cachedPresetName_ { "Init Acid Saw" };
    mutable std::mutex engineMutex_;
};

} // namespace abd::mc303::plugin
