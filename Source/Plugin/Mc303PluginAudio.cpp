#include "Mc303PluginAdapter.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace abd::mc303::plugin
{

void Abdrmc303PluginEngine::noteOn(int midiNote, float velocity01, float accent01) noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    engine_.noteOn(std::clamp(midiNote, 0, 127), std::clamp(velocity01, 0.0f, 1.0f), accent01);
}

void Abdrmc303PluginEngine::noteOff(int midiNote) noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    engine_.noteOff(std::clamp(midiNote, 0, 127));
}

void Abdrmc303PluginEngine::allNotesOff() noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    engine_.allNotesOff();
}

void Abdrmc303PluginEngine::setSustainPedal(bool down) noexcept
{
    std::lock_guard<std::mutex> lk(engineMutex_);
    engine_.setSustainPedal(down);
}

void Abdrmc303PluginEngine::handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept
{
    if (!data || size == 0) return;
    std::lock_guard<std::mutex> lk(engineMutex_);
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
    std::lock_guard<std::mutex> lk(engineMutex_);
    return static_cast<std::uint32_t>(std::max(1.0, sampleRate_) * 3.5);
}

bool Abdrmc303PluginEngine::renderBlock(float* outL, float* outR, int numSamples) noexcept
{
    if (!outL || numSamples <= 0) return false;
    float* right = outR ? outR : outL;

    std::unique_lock<std::mutex> lk(engineMutex_, std::try_to_lock);
    if (!lk.owns_lock())
    {
        std::memset(outL, 0, static_cast<std::size_t>(numSamples) * sizeof(float));
        if (right != outL) std::memset(right, 0, static_cast<std::size_t>(numSamples) * sizeof(float));
        peakL_.store(0.0f, std::memory_order_relaxed);
        peakR_.store(0.0f, std::memory_order_relaxed);
        return false;
    }

    UiCommand cmd {};
    while (uiCmdQueue_.pop(cmd))
    {
        if (cmd.type == 0) engine_.noteOn(cmd.note, cmd.value, 0.0f);
        else if (cmd.type == 1) engine_.noteOff(cmd.note);
        else if (cmd.type == 2) engine_.allNotesOff();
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
    activeVoices_.store(engine_.getActiveVoiceCount(), std::memory_order_relaxed);
    voiceMask_.store(engine_.getVoiceActivityMask(), std::memory_order_relaxed);
    drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    bankMounted_.store(engine_.isBankMounted(), std::memory_order_relaxed);
    return active || probeOn;
}

void Abdrmc303PluginEngine::processBlockBypassed(float* outL, float* outR, int numSamples) noexcept
{
    std::unique_lock<std::mutex> lk(engineMutex_, std::try_to_lock);
    if (lk.owns_lock())
        engine_.processBlockBypassed(outL, outR, numSamples);
    else if (outL && numSamples > 0)
    {
        std::memset(outL, 0, static_cast<std::size_t>(numSamples) * sizeof(float));
        if (outR && outR != outL) std::memset(outR, 0, static_cast<std::size_t>(numSamples) * sizeof(float));
    }
    peakL_.store(0.0f, std::memory_order_relaxed);
    peakR_.store(0.0f, std::memory_order_relaxed);
}

} // namespace abd::mc303::plugin
