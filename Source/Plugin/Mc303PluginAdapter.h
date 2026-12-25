#pragma once

#include "DiagnosticProbe/DiagnosticSignalProbe.h"
#include "PluginWrapper/AudioPatchMailbox.h"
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
    std::array<std::uint8_t, 512> bytes {};
    std::uint16_t size { 0 };
};
static_assert(std::is_trivially_copyable_v<RawMidiChunk>);

struct AudioControlCmd
{
    enum class Kind : std::uint8_t
    {
        SetParam = 0,
        LoadPreset = 1,
        SetMidiChannel = 2
    };
    Kind kind { Kind::SetParam };
    int index { 0 };
    std::array<char, 48> key {};
    float engineValue { 0.0f };
};
static_assert(std::is_trivially_copyable_v<AudioControlCmd>);

struct ArpConfigSnapshot
{
    bool enabled { false };
    bool hasKeySync { false };
    bool keySync { false };
    bool patternMaskEnabled { false };
    bool turnOffNotes { false };
    int latchMode { 0 };
    int motif { 0 };
    int octaves { 1 };
    int patternLength { 16 };
    float bpm { 120.0f };
    float gate { 0.5f };
    float swingPercent { 0.0f };
    float stepBeats { 0.25f };
    std::array<bool, 32> stepActive {};
};
static_assert(std::is_trivially_copyable_v<ArpConfigSnapshot>);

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

    void syncStoreFromEngine() const noexcept;
    bool setEngineParamByKey(std::string_view key, float value) noexcept;
    bool deserializeEngineStateJson(std::string_view jsonText) noexcept;

private:
    void drainControlSyncLocked() const noexcept;
    void applyPendingProgramChangeLocked() const noexcept;
    void updateCachedPresetNameLocked() const noexcept;
    void processMidiChunkControlLocked(const RawMidiChunk& chunk) const noexcept;
    void pushAudioParam(std::string_view key, float engineVal) noexcept;
    void pushAudioPreset(int presetIndex) noexcept;
    void pushAudioMidiChannel(int ch) noexcept;
    void drainAudioQueues() noexcept;
    void processMidiChunkAudio(const RawMidiChunk& chunk) noexcept;
    [[nodiscard]] bool isAllowedBankFilePath(std::string_view rawPath) const;
    void snapshotStoreFromEngineLocked(std::array<float, kParamCount>& regValues, std::array<bool, kParamCount>& hasValue) const noexcept;
    void applyStoreSnapshot(const std::array<float, kParamCount>& regValues, const std::array<bool, kParamCount>& hasValue) const noexcept;
    [[nodiscard]] std::string getBankStatusJson() const;
    [[nodiscard]] std::string getFactoryPresetsJson() const;
    [[nodiscard]] std::string getActiveDrumKitMetaJson() const;
    bool setArpConfigFromArgs(const choc::value::ValueView& args);

    double sampleRate_ { 48000.0 };
    std::atomic<double> sampleRateAtomic_ { 48000.0 };
    std::array<abd::plugin::ParamDescriptor, kParamCount> descriptors_ {};
    mutable abd::synth::FlatParamStore<kParamCount> paramStore_ {};
    abd::plugin::ParamGroupRegistry groups_ {};
    abd::synth::DiagnosticSignalProbe probe_ {};

    mutable std::mutex controlMutex_;
    mutable abd::synth::mc303::Mc303SoundEngine controlEngine_;
    mutable int controlMidiChannel_ { 0 };
    mutable std::array<std::atomic<bool>, kParamCount> controlDirtyParams_ {};
    mutable std::atomic<bool> hasControlDirtyParams_ { false };
    mutable abd::plugin::SpscQueue<RawMidiChunk, 32> controlMidiMirrorQueue_ {};
    mutable std::array<char, 64> currentPresetName_ {};

    abd::synth::mc303::Mc303SoundEngine audioEngine_;
    int audioMidiChannel_ { 0 };
    abd::engines::EngineTransportContext audioTransport_ {};

    std::array<std::atomic<bool>, kParamCount> dirtyParams_ {};
    std::atomic<bool> hasDirtyParams_ { false };
    abd::plugin::SpscQueue<UiCommand, 256> uiCmdQueue_;
    abd::plugin::SpscQueue<RawMidiChunk, 32> audioMidiQueue_ {};
    abd::plugin::SpscQueue<AudioControlCmd, 512> audioControlQueue_ {};
    abd::plugin::AudioPatchMailbox<ArpConfigSnapshot> arpMailbox_ {};
    std::atomic<double> transportBpmAtomic_ { 0.0 };
    std::atomic<float> transportMasterTuneAtomic_ { 0.0f };
    std::atomic<bool> hasTransportUpdateAtomic_ { false };
    std::array<std::atomic<float>, static_cast<std::size_t>(abd::synth::mc303::ControlInputId::Count)> controlInputsAtomic_ {};
    std::atomic<bool> hasControlInputsAtomic_ { false };
    std::atomic<bool> clearControlInputsAtomic_ { false };

    std::atomic<float> peakL_ { 0.0f };
    std::atomic<float> peakR_ { 0.0f };
    std::atomic<int> activeVoices_ { 0 };
    std::atomic<std::uint32_t> voiceMask_ { 0u };
    mutable std::atomic<bool> drumMode_ { false };
    std::atomic<bool> bankMounted_ { false };
    std::array<std::atomic<float>, kScopeSize> scopeRing_ {};
    std::atomic<std::uint32_t> scopeWritePos_ { 0u };
};

} // namespace abd::mc303::plugin
