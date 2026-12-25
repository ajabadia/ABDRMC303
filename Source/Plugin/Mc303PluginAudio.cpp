#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace abd::mc303::plugin
{

void Abdrmc303PluginEngine::noteOn(int midiNote, float velocity01, float accent01) noexcept
{
    const int note = std::clamp(midiNote, 0, 127);
    const float vel = std::isfinite(velocity01) ? std::clamp(velocity01, 0.0f, 1.0f) : 0.85f;
    (void)uiCmdQueue_.push({ 0, vel, true, note });
    (void)accent01;
}

void Abdrmc303PluginEngine::noteOff(int midiNote) noexcept
{
    (void)uiCmdQueue_.push({ 1, 0.0f, false, std::clamp(midiNote, 0, 127) });
}

void Abdrmc303PluginEngine::allNotesOff() noexcept
{
    (void)uiCmdQueue_.push({ 2, 0.0f, false, 0 });
}

void Abdrmc303PluginEngine::setSustainPedal(bool down) noexcept
{
    (void)uiCmdQueue_.push({ 5, 0.0f, down, 0 });
}

void Abdrmc303PluginEngine::setControlInputs(const float* valuesByDestId, std::size_t arraySize) noexcept
{
    if (!valuesByDestId || arraySize == 0u) return;
    const std::size_t count = std::min(arraySize, controlInputsAtomic_.size());
    for (std::size_t i = 0; i < count; ++i)
        controlInputsAtomic_[i].store(valuesByDestId[i], std::memory_order_relaxed);
    clearControlInputsAtomic_.store(false, std::memory_order_release);
    hasControlInputsAtomic_.store(true, std::memory_order_release);
}

void Abdrmc303PluginEngine::clearControlInputs() noexcept
{
    hasControlInputsAtomic_.store(false, std::memory_order_release);
    clearControlInputsAtomic_.store(true, std::memory_order_release);
}

void Abdrmc303PluginEngine::setTransportContext(const abd::engines::EngineTransportContext& ctx) noexcept
{
    // Only forward host tempo/tuning; never overwrite pitchBendSemitones (MIDI 0xE0 owns pitch bend).
    transportBpmAtomic_.store(ctx.bpm, std::memory_order_relaxed);
    transportMasterTuneAtomic_.store(ctx.masterTuneSemitones, std::memory_order_relaxed);
    hasTransportUpdateAtomic_.store(true, std::memory_order_release);
}

void Abdrmc303PluginEngine::handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept
{
    if (!data || size == 0u) return;
    RawMidiChunk chunk {};
    chunk.size = static_cast<std::uint16_t>(std::min<std::size_t>(size, chunk.bytes.size()));
    std::memcpy(chunk.bytes.data(), data, chunk.size);
    (void)audioMidiQueue_.push(chunk);
    (void)controlMidiMirrorQueue_.push(chunk);
}

void Abdrmc303PluginEngine::processMidiChunkAudio(const RawMidiChunk& chunk) noexcept
{
    if (chunk.size == 0u) return;
    const std::uint8_t* data = chunk.bytes.data();
    const std::size_t size = chunk.size;
    if (data[0] == 0xF0u && size >= 11u) { (void)audioEngine_.processSysEx(data, size); return; }
    const std::uint8_t status = data[0] & 0xF0u;
    const int ch1To16 = static_cast<int>(data[0] & 0x0Fu) + 1;
    if (status >= 0x80u && status <= 0xE0u && !abd::midi::acceptsChannel(audioMidiChannel_, ch1To16))
        return;
    if (size > 3u) return;
    abd::synth::MidiEvent ev {};
    std::memcpy(ev.data, data, size);
    ev.size = static_cast<std::uint8_t>(size);
    audioEngine_.processMidiEvent(ev);
}

void Abdrmc303PluginEngine::drainAudioQueues() noexcept
{
    AudioControlCmd acmd {};
    while (audioControlQueue_.pop(acmd))
    {
        if (acmd.kind == AudioControlCmd::Kind::LoadPreset)
        {
            (void)audioEngine_.consumePendingProgramChange();
            (void)audioEngine_.loadFactoryPreset(acmd.index);
        }
        else if (acmd.kind == AudioControlCmd::Kind::SetMidiChannel)
            audioMidiChannel_ = acmd.index;
        else
            (void)audioEngine_.setParamByKey(std::string_view(acmd.key.data()), acmd.engineValue);
    }

    if (hasDirtyParams_.exchange(false, std::memory_order_acq_rel))
    {
        for (std::size_t i = 0; i < kParamCount; ++i)
        {
            if (dirtyParams_[i].exchange(false, std::memory_order_acq_rel))
            {
                const auto& d = descriptors_[i];
                const float regVal = paramStore_.getSlot(i);
                (void)audioEngine_.setParamByKey(d.key, registryToEngine(d.key, regVal));
            }
        }
    }

    ArpConfigSnapshot arpSnap {};
    if (arpMailbox_.tryConsumeForAudio(arpSnap))
    {
        auto& arp = audioEngine_.arpeggiator();
        arp.setEnabled(arpSnap.enabled);
        if (arpSnap.turnOffNotes) audioEngine_.allNotesOff();
        if (arpSnap.hasKeySync) arp.setKeySync(arpSnap.keySync);
        arp.setLatchMode(static_cast<abd::synth::GrooveLatchMode>(arpSnap.latchMode));
        arp.setTempoBPM(arpSnap.bpm);
        arp.setMotif(static_cast<abd::synth::GrooveArpMotif>(arpSnap.motif));
        arp.setOctaveRange(arpSnap.octaves);
        arp.setGateTime(arpSnap.gate);
        arp.setSwingPercent(arpSnap.swingPercent);
        arp.setStepBeats(arpSnap.stepBeats);
        if (arpSnap.patternMaskEnabled)
        {
            arp.setPatternMaskEnabled(true);
            arp.setPatternLength(arpSnap.patternLength);
            for (int i = 0; i < arpSnap.patternLength; ++i)
                arp.setStepActive(i, arpSnap.stepActive[static_cast<std::size_t>(i)]);
        }
    }

    if (hasTransportUpdateAtomic_.exchange(false, std::memory_order_acq_rel))
    {
        audioTransport_.bpm = transportBpmAtomic_.load(std::memory_order_relaxed);
        audioTransport_.masterTuneSemitones = transportMasterTuneAtomic_.load(std::memory_order_relaxed);
        audioEngine_.setTransportContext(audioTransport_);
    }

    if (clearControlInputsAtomic_.exchange(false, std::memory_order_acq_rel))
        audioEngine_.clearControlInputs();
    if (hasControlInputsAtomic_.exchange(false, std::memory_order_acq_rel))
    {
        std::array<float, static_cast<std::size_t>(abd::synth::mc303::ControlInputId::Count)> vals {};
        for (std::size_t i = 0; i < vals.size(); ++i)
            vals[i] = controlInputsAtomic_[i].load(std::memory_order_relaxed);
        audioEngine_.setControlInputs(vals.data(), vals.size());
    }

    RawMidiChunk rawMid {};
    while (audioMidiQueue_.pop(rawMid))
        processMidiChunkAudio(rawMid);

    UiCommand cmd {};
    while (uiCmdQueue_.pop(cmd))
    {
        if (cmd.type == 0) audioEngine_.noteOn(cmd.note, cmd.value, 0.0f);
        else if (cmd.type == 1) audioEngine_.noteOff(cmd.note);
        else if (cmd.type == 2) audioEngine_.allNotesOff();
        else if (cmd.type == 3)
        {
            const int v14 = static_cast<int>(std::clamp((cmd.value * 8191.0f) + 8192.0f, 0.0f, 16383.0f));
            audioEngine_.processMidiEvent(abd::synth::MidiEvent::pitchWheel(1, v14));
        }
        else if (cmd.type == 4)
        {
            const int val7 = static_cast<int>(std::clamp(cmd.value * 127.0f, 0.0f, 127.0f));
            audioEngine_.processMidiEvent(abd::synth::MidiEvent::controller(1, 1, val7));
        }
        else if (cmd.type == 5) audioEngine_.setSustainPedal(cmd.down);
        else if (cmd.type == 6 && cmd.value > 10.0f)
            audioEngine_.setTempoBpm(static_cast<double>(cmd.value));
    }
}

std::uint32_t Abdrmc303PluginEngine::getTailSamples() const noexcept
{
    const double sr = sampleRateAtomic_.load(std::memory_order_acquire);
    return static_cast<std::uint32_t>(std::max(1.0, sr) * 3.5);
}

bool Abdrmc303PluginEngine::renderBlock(float* outL, float* outR, int numSamples) noexcept
{
    if (!outL || numSamples <= 0) return false;
    float* right = outR ? outR : outL;
    drainAudioQueues();

    const bool active = audioEngine_.renderBlock(outL, right, numSamples);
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
        float l = std::isfinite(outL[i]) ? std::clamp(outL[i], -4.0f, 4.0f) : 0.0f;
        float r = std::isfinite(right[i]) ? std::clamp(right[i], -4.0f, 4.0f) : 0.0f;
        if (std::fabs(l) < 1.0e-18f) l = 0.0f;
        if (std::fabs(r) < 1.0e-18f) r = 0.0f;
        outL[i] = l;
        right[i] = r;
        pkL = std::max(pkL, std::fabs(l));
        pkR = std::max(pkR, std::fabs(r));
        scopeRing_[wp % kScopeSize].store(0.5f * (l + r), std::memory_order_relaxed);
        ++wp;
    }
    scopeWritePos_.store(wp, std::memory_order_release);
    peakL_.store(pkL, std::memory_order_relaxed);
    peakR_.store(pkR, std::memory_order_relaxed);
    activeVoices_.store(audioEngine_.getActiveVoiceCount(), std::memory_order_relaxed);
    voiceMask_.store(audioEngine_.getVoiceActivityMask(), std::memory_order_relaxed);
    drumMode_.store(audioEngine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    bankMounted_.store(audioEngine_.isBankMounted(), std::memory_order_relaxed);
    return active || probeOn;
}

void Abdrmc303PluginEngine::processBlockBypassed(float* outL, float* outR, int numSamples) noexcept
{
    drainAudioQueues();
    audioEngine_.processBlockBypassed(outL, outR, numSamples);
    peakL_.store(0.0f, std::memory_order_relaxed);
    peakR_.store(0.0f, std::memory_order_relaxed);
}

} // namespace abd::mc303::plugin
