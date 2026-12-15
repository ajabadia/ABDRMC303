#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

#include <algorithm>
#include <cmath>
#include <cstring>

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
    engine_.prepare(48000.0, 512);
    probe_.prepare(48000.0);
    syncStoreFromEngine();
}

void Abdrmc303PluginEngine::prepare(double sampleRate, int maxBlockSize) noexcept
{
    sampleRate_ = (sampleRate > 1000.0) ? sampleRate : 48000.0;
    engine_.prepare(sampleRate_, maxBlockSize);
    probe_.setSampleRate(sampleRate_);
}

void Abdrmc303PluginEngine::reset() noexcept
{
    engine_.reset();
    probe_.reset();
    peakL_.store(0.0f, std::memory_order_relaxed);
    peakR_.store(0.0f, std::memory_order_relaxed);
}

const char* Abdrmc303PluginEngine::getEngineTypeId() const noexcept { return engine_.getEngineTypeId(); }
const char* Abdrmc303PluginEngine::getEngineDisplayName() const noexcept { return engine_.getEngineDisplayName(); }

const abd::engines::EngineControlInputDescriptor*
Abdrmc303PluginEngine::getControlInputDescriptors(std::size_t& outCount) const noexcept
{
    return engine_.getControlInputDescriptors(outCount);
}
void Abdrmc303PluginEngine::setControlInputs(const float* v, std::size_t n) noexcept { engine_.setControlInputs(v, n); }
void Abdrmc303PluginEngine::clearControlInputs() noexcept { engine_.clearControlInputs(); }
void Abdrmc303PluginEngine::setTransportContext(const abd::engines::EngineTransportContext& ctx) noexcept
{
    engine_.setTransportContext(ctx);
}

int Abdrmc303PluginEngine::getFactoryPresetCount() const noexcept { return engine_.getFactoryPresetCount(); }
const char* Abdrmc303PluginEngine::getFactoryPresetName(int i) const noexcept { return engine_.getFactoryPresetName(i); }
int Abdrmc303PluginEngine::getFactoryPresetCategory(int i) const noexcept { return engine_.getFactoryPresetCategory(i); }
bool Abdrmc303PluginEngine::loadFactoryPreset(int index) noexcept
{
    const bool ok = engine_.loadFactoryPreset(index);
    if (ok) syncStoreFromEngine();
    return ok;
}
const char* Abdrmc303PluginEngine::getCurrentPresetName() const noexcept { return engine_.getCurrentPresetName(); }

bool Abdrmc303PluginEngine::setParamByKey(std::string_view key, float value) noexcept
{
    if (!std::isfinite(value)) return false;
    const bool ok = engine_.setParamByKey(key, value);
    for (std::size_t i = 0; i < kParamCount; ++i)
    {
        if (key == descriptors_[i].key)
        {
            const float regVal = engineToRegistry(key, value);
            paramStore_.setSlot(i, std::clamp(regVal, descriptors_[i].minValue, descriptors_[i].maxValue));
            break;
        }
    }
    return ok;
}

bool Abdrmc303PluginEngine::getParamByKey(std::string_view key, float& outValue) const noexcept
{
    return engine_.getParamByKey(key, outValue);
}

std::size_t Abdrmc303PluginEngine::getParamCount() const noexcept { return descriptors_.size(); }
const abd::plugin::ParamDescriptor* Abdrmc303PluginEngine::getParamDescriptors() const noexcept { return descriptors_.data(); }

float Abdrmc303PluginEngine::getParamByIndex(std::uint32_t index) const noexcept
{
    if (index >= descriptors_.size()) return 0.0f;
    return paramStore_.getSlot(index);
}

void Abdrmc303PluginEngine::setParamByIndex(std::uint32_t index, float plainValue) noexcept
{
    if (index >= descriptors_.size() || !std::isfinite(plainValue)) return;
    const auto& d = descriptors_[index];
    float clamped = std::clamp(plainValue, d.minValue, d.maxValue);
    if ((d.flags & (abd::plugin::kParamStepped | abd::plugin::kParamBoolean)) != 0u)
        clamped = std::clamp(std::round(clamped), d.minValue, d.maxValue);
    paramStore_.setSlot(index, clamped);
    if (std::string_view(d.key) == "midi.channel")
    {
        midiChannel_ = static_cast<int>(std::lround(clamped));
        return;
    }
    (void)engine_.setParamByKey(d.key, registryToEngine(d.key, clamped));
}

std::string Abdrmc303PluginEngine::serializeStateJson() const { return engine_.serializeStateJson(); }

bool Abdrmc303PluginEngine::deserializeStateJson(std::string_view jsonText)
{
    const bool ok = engine_.deserializeStateJson(jsonText);
    if (ok) syncStoreFromEngine();
    return ok;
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

void Abdrmc303PluginEngine::noteOn(int midiNote, float velocity01, float accent01) noexcept
{
    engine_.noteOn(std::clamp(midiNote, 0, 127), std::clamp(velocity01, 0.0f, 1.0f), accent01);
}

void Abdrmc303PluginEngine::noteOff(int midiNote) noexcept
{
    engine_.noteOff(std::clamp(midiNote, 0, 127));
}

void Abdrmc303PluginEngine::allNotesOff() noexcept { engine_.allNotesOff(); }
void Abdrmc303PluginEngine::setSustainPedal(bool down) noexcept { engine_.setSustainPedal(down); }

void Abdrmc303PluginEngine::handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept
{
    if (!data || size == 0) return;
    if (data[0] == 0xF0u && size >= 11u) { (void)engine_.processSysEx(data, size); return; }
    const std::uint8_t status = data[0] & 0xF0u;
    const int ch1To16 = static_cast<int>(data[0] & 0x0Fu) + 1;
    if (status >= 0x80u && status <= 0xE0u && !abd::midi::acceptsChannel(midiChannel_, ch1To16))
        return;
    if (size > 3) return;
    abd::synth::MidiEvent ev {};
    std::memcpy(ev.data, data, size);
    ev.size = static_cast<std::uint8_t>(size);
    engine_.processMidiEvent(ev);
}

std::uint32_t Abdrmc303PluginEngine::getTailSamples() const noexcept
{
    return static_cast<std::uint32_t>(std::max(1.0, sampleRate_) * 3.5);
}

bool Abdrmc303PluginEngine::renderBlock(float* outL, float* outR, int numSamples) noexcept
{
    if (!outL || numSamples <= 0) return false;
    float* right = outR ? outR : outL;

    UiCommand cmd {};
    while (uiCmdQueue_.pop(cmd))
    {
        if (cmd.type == 2) engine_.allNotesOff();
        else if (cmd.type == 3)
        {
            const int v14 = static_cast<int>(std::clamp((cmd.value * 8191.0f) + 8192.0f, 0.0f, 16383.0f));
            const auto ev = abd::synth::MidiEvent::pitchWheel(1, v14);
            engine_.processMidiEvent(ev);
        }
        else if (cmd.type == 4)
        {
            const auto ev = abd::synth::MidiEvent::controller(1, 1, static_cast<int>(std::clamp(cmd.value * 127.0f, 0.0f, 127.0f)));
            engine_.processMidiEvent(ev);
        }
        else if (cmd.type == 5) engine_.setSustainPedal(cmd.down);
        else if (cmd.type == 6 && cmd.value > 10.0f)
            engine_.setTransportContext({ static_cast<double>(cmd.value), 0.0f, 0.0f, 0.0f, 0.0f });
    }

    const bool active = engine_.renderBlock(outL, right, numSamples);
    const bool probeOn = probe_.isEnabled();
    if (probeOn)
    {
        for (int i = 0; i < numSamples; ++i)
        {
            const float s = probe_.nextSample();
            outL[i] += s;
            right[i] += s;
        }
    }

    float pkL = 0.0f;
    float pkR = 0.0f;
    std::uint32_t wp = scopeWritePos_.load(std::memory_order_relaxed);
    for (int i = 0; i < numSamples; ++i)
    {
        pkL = std::max(pkL, std::fabs(outL[i]));
        pkR = std::max(pkR, std::fabs(right[i]));
        scopeRing_[wp % kScopeSize] = 0.5f * (outL[i] + right[i]);
        ++wp;
    }
    scopeWritePos_.store(wp, std::memory_order_release);
    peakL_.store(pkL, std::memory_order_relaxed);
    peakR_.store(pkR, std::memory_order_relaxed);
    return active || probeOn;
}

void Abdrmc303PluginEngine::processBlockBypassed(float* outL, float* outR, int numSamples) noexcept
{
    engine_.processBlockBypassed(outL, outR, numSamples);
    peakL_.store(0.0f, std::memory_order_relaxed);
    peakR_.store(0.0f, std::memory_order_relaxed);
}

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
        1280,
        800,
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
