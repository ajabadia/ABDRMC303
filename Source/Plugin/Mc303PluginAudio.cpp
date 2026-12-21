#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <iomanip>
#include <locale>
#include <sstream>

namespace abd::mc303::plugin
{

void Abdrmc303PluginEngine::noteOn(int midiNote, float velocity01, float accent01) noexcept
{
    const int note = std::clamp(midiNote, 0, 127);
    const float vel = std::isfinite(velocity01) ? std::clamp(velocity01, 0.0f, 1.0f) : 0.85f;
    std::unique_lock<std::mutex> lk(engineMutex_, std::try_to_lock);
    if (lk.owns_lock()) engine_.noteOn(note, vel, accent01);
    else uiCmdQueue_.push({ 0, vel, true, note });
}

void Abdrmc303PluginEngine::noteOff(int midiNote) noexcept
{
    const int note = std::clamp(midiNote, 0, 127);
    std::unique_lock<std::mutex> lk(engineMutex_, std::try_to_lock);
    if (lk.owns_lock()) engine_.noteOff(note);
    else uiCmdQueue_.push({ 1, 0.0f, false, note });
}

void Abdrmc303PluginEngine::allNotesOff() noexcept
{
    std::unique_lock<std::mutex> lk(engineMutex_, std::try_to_lock);
    if (lk.owns_lock()) engine_.allNotesOff();
    else uiCmdQueue_.push({ 2, 0.0f, false });
}

void Abdrmc303PluginEngine::setSustainPedal(bool down) noexcept
{
    std::unique_lock<std::mutex> lk(engineMutex_, std::try_to_lock);
    if (lk.owns_lock()) engine_.setSustainPedal(down);
    else uiCmdQueue_.push({ 5, 0.0f, down });
}

void Abdrmc303PluginEngine::handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept
{
    if (!data || size == 0) return;
    std::unique_lock<std::mutex> lk(engineMutex_, std::try_to_lock);
    if (!lk.owns_lock())
    {
        if (size >= 3u)
        {
            const std::uint8_t st = data[0] & 0xF0u;
            if (st == 0x90u && data[2] > 0u) uiCmdQueue_.push({ 0, static_cast<float>(data[2]) / 127.0f, true, static_cast<int>(data[1] & 0x7Fu) });
            else if (st == 0x80u || (st == 0x90u && data[2] == 0u)) uiCmdQueue_.push({ 1, 0.0f, false, static_cast<int>(data[1] & 0x7Fu) });
            else if (st == 0xB0u && (data[1] == 120u || data[1] == 123u)) uiCmdQueue_.push({ 2, 0.0f, false });
            else if (st == 0xB0u && data[1] == 64u) uiCmdQueue_.push({ 5, 0.0f, (data[2] & 0x7Fu) >= 64u });
        }
        return;
    }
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
    const double sr = sampleRateAtomic_.load(std::memory_order_acquire);
    return static_cast<std::uint32_t>(std::max(1.0, sr) * 3.5);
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

    if (hasDirtyParams_.exchange(false, std::memory_order_acq_rel))
    {
        for (std::size_t i = 0; i < kParamCount; ++i)
        {
            if (dirtyParams_[i].exchange(false, std::memory_order_acq_rel))
            {
                const auto& d = descriptors_[i];
                const float regVal = paramStore_.getSlot(i);
                (void)engine_.setParamByKey(d.key, registryToEngine(d.key, regVal));
            }
        }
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
            engine_.processMidiEvent(abd::synth::MidiEvent::pitchWheel(1, v14));
        }
        else if (cmd.type == 4)
        {
            const int val7 = static_cast<int>(std::clamp(cmd.value * 127.0f, 0.0f, 127.0f));
            engine_.processMidiEvent(abd::synth::MidiEvent::controller(1, 1, val7));
        }
        else if (cmd.type == 5) engine_.setSustainPedal(cmd.down);
        else if (cmd.type == 6 && cmd.value > 10.0f)
            engine_.setTempoBpm(static_cast<double>(cmd.value));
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
        float l = std::isfinite(outL[i]) ? std::clamp(outL[i], -4.0f, 4.0f) : 0.0f;
        float r = std::isfinite(right[i]) ? std::clamp(right[i], -4.0f, 4.0f) : 0.0f;
        if (std::fabs(l) < 1.0e-18f) l = 0.0f;
        if (std::fabs(r) < 1.0e-18f) r = 0.0f;
        outL[i] = l;
        right[i] = r;
        pkL = std::max(pkL, std::fabs(l));
        pkR = std::max(pkR, std::fabs(r));
        scopeRing_[wp % kScopeSize] = 0.5f * (l + r);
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

std::string Abdrmc303PluginEngine::getTelemetryJson() const
{
    if (engine_.hasPendingProgramChange())
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        const_cast<Abdrmc303PluginEngine*>(this)->applyPendingProgramChangeLocked();
    }
    std::string presetName;
    {
        std::lock_guard<std::mutex> nameLk(presetNameMutex_);
        presetName = cachedPresetName_;
    }
    std::array<float, kScopeSize> scope {};
    const std::uint32_t wp = scopeWritePos_.load(std::memory_order_acquire);
    for (std::size_t i = 0; i < kScopeSize; ++i)
    {
        const float s = scopeRing_[(wp + i) % kScopeSize];
        scope[i] = std::isfinite(s) ? s : 0.0f;
    }

    std::ostringstream os;
    os.imbue(std::locale::classic());
    os << std::setprecision(6);
    os << "{\"activeVoices\":" << activeVoices_.load(std::memory_order_relaxed)
       << ",\"voiceMask\":" << voiceMask_.load(std::memory_order_relaxed)
       << ",\"presetName\":\"" << abd::plugin::jsonEscape(presetName) << "\""
       << ",\"drumMode\":" << (drumMode_.load(std::memory_order_relaxed) ? "true" : "false")
       << ",\"bankMounted\":" << (bankMounted_.load(std::memory_order_relaxed) ? "true" : "false")
       << ",\"peakL\":" << peakL_.load(std::memory_order_relaxed)
       << ",\"peakR\":" << peakR_.load(std::memory_order_relaxed)
       << ",\"scope\":[";
    for (std::size_t i = 0; i < kScopeSize; ++i)
    {
        if (i > 0) os << ',';
        os << scope[i];
    }
    os << "]}";
    return os.str();
}

} // namespace abd::mc303::plugin