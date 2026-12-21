#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <string_view>

namespace abd::mc303::plugin
{

[[nodiscard]] inline std::uint32_t groupIdForName(std::string_view group) noexcept
{
    if (group == "Partials") return 1u;
    if (group == "Filter") return 2u;
    if (group == "Envelopes") return 3u;
    if (group == "LFO") return 4u;
    if (group == "Voice") return 5u;
    if (group == "FX" || group == "Effects") return 6u;
    if (group == "Drum" || group == "DrumKit") return 7u;
    return 8u;
}

[[nodiscard]] inline float registryToEngine(std::string_view key, float v) noexcept
{
    if (key == "tvf.cutoff") return 20.0f * std::pow(1000.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "tvf.resonance") return std::clamp(v / 127.0f, 0.0f, 1.0f) * 0.98f;
    if (key == "tvf.envDepth" || key == "tvf.velSens" || key == "tva.velSens" ||
        key == "tva.panKeyfollow" || key == "lfo.toTvf" || key == "lfo.toTva" ||
        key == "part.balance" || key == "p1.pan" || key == "p2.pan" || key == "tone.pan" ||
        key == "drum.padPan")
        return std::clamp((v - 64.0f) / 63.5f, -1.0f, 1.0f);
    if (key == "tvf.keyfollow") return std::clamp((v - 64.0f) / 32.0f, -1.0f, 2.0f);
    if (key == "tvf.p1CutoffOffset" || key == "tvf.p2CutoffOffset")
        return std::clamp((v - 64.0f) * (48.0f / 63.0f), -48.0f, 48.0f);
    if (key == "p1.pitchAttack" || key == "p2.pitchAttack")
        return 0.5f * std::pow(10000.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "tvf.attack" || key == "tva.attack" || key == "tva.t1")
        return 0.5f * std::pow(20000.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "p1.pitchDecay" || key == "p2.pitchDecay")
        return 1.0f * std::pow(10000.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "tvf.decay" || key == "tva.decay" || key == "tva.t2" || key == "tva.t3")
        return 1.0f * std::pow(15000.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "tvf.release" || key == "tva.release" || key == "tva.t4")
        return 1.0f * std::pow(20000.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "tvf.sustain" || key == "tva.sustain" || key == "tva.l1" || key == "tva.l2" || key == "tva.l3" ||
        key == "p1.level" || key == "p2.level" || key == "tone.level" || key == "lfo.depth" ||
        key == "fx.reverbSend" || key == "fx.chorusSend" || key == "fx.delaySend" ||
        key == "fx.reverbTime" || key == "fx.chorusRate" || key == "fx.delayFeedback" ||
        key == "drum.padLevel" || key == "drum.padReverb" || key == "drum.padChorus")
        return std::clamp(v / 127.0f, 0.0f, 1.0f);
    if (key == "drum.padPitch") return std::clamp(v - 64.0f, -64.0f, 63.0f);
    if (key == "drum.padCutoff") return 20.0f * std::pow(1000.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "drum.padResonance") return std::clamp(v / 127.0f, 0.0f, 1.0f) * 0.98f;
    if (key == "drum.padAttack") return std::clamp(v / 127.0f, 0.0f, 1.0f) * 100.0f;
    if (key == "drum.padDecay") return 10.0f * std::pow(400.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "p1.coarse" || key == "p2.coarse") return std::clamp(v - 64.0f, -48.0f, 48.0f);
    if (key == "p1.fine" || key == "p2.fine") return std::clamp((v - 64.0f) * (100.0f / 63.0f), -100.0f, 100.0f);
    if (key == "p1.pitchEnvDepth" || key == "p2.pitchEnvDepth") return std::clamp((v - 64.0f) * (12.0f / 63.0f), -12.0f, 12.0f);
    if (key == "lfo.rate") return 0.05f * std::pow(400.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    if (key == "lfo.delay") return std::clamp(v / 127.0f, 0.0f, 1.0f) * 5000.0f;
    if (key == "voice.portaTime") return (std::clamp(v, 0.0f, 127.0f) / 127.0f) * 5000.0f;
    if (key == "fx.delayTime") return 0.1f * std::pow(10000.0f, std::clamp(v, 0.0f, 127.0f) / 127.0f);
    return v;
}

[[nodiscard]] inline float engineToRegistry(std::string_view key, float e) noexcept
{
    if (key == "tvf.cutoff") return std::clamp(127.0f * std::log(std::max(e, 20.0f) / 20.0f) / std::log(1000.0f), 0.0f, 127.0f);
    if (key == "tvf.resonance") return std::clamp((e / 0.98f) * 127.0f, 0.0f, 127.0f);
    if (key == "tvf.envDepth" || key == "tvf.velSens" || key == "tva.velSens" ||
        key == "tva.panKeyfollow" || key == "lfo.toTvf" || key == "lfo.toTva" ||
        key == "part.balance" || key == "p1.pan" || key == "p2.pan" || key == "tone.pan" ||
        key == "drum.padPan")
        return std::clamp(64.0f + e * 63.5f, 0.0f, 127.0f);
    if (key == "tvf.keyfollow") return std::clamp(64.0f + e * 32.0f, 0.0f, 127.0f);
    if (key == "tvf.p1CutoffOffset" || key == "tvf.p2CutoffOffset")
        return std::clamp(64.0f + e * (63.0f / 48.0f), 0.0f, 127.0f);
    if (key == "p1.pitchAttack" || key == "p2.pitchAttack")
        return std::clamp(127.0f * std::log(std::max(e, 0.5f) / 0.5f) / std::log(10000.0f), 0.0f, 127.0f);
    if (key == "tvf.attack" || key == "tva.attack" || key == "tva.t1")
        return std::clamp(127.0f * std::log(std::max(e, 0.5f) / 0.5f) / std::log(20000.0f), 0.0f, 127.0f);
    if (key == "p1.pitchDecay" || key == "p2.pitchDecay")
        return std::clamp(127.0f * std::log(std::max(e, 1.0f)) / std::log(10000.0f), 0.0f, 127.0f);
    if (key == "tvf.decay" || key == "tva.decay" || key == "tva.t2" || key == "tva.t3")
        return std::clamp(127.0f * std::log(std::max(e, 1.0f)) / std::log(15000.0f), 0.0f, 127.0f);
    if (key == "tvf.release" || key == "tva.release" || key == "tva.t4")
        return std::clamp(127.0f * std::log(std::max(e, 1.0f)) / std::log(20000.0f), 0.0f, 127.0f);
    if (key == "tvf.sustain" || key == "tva.sustain" || key == "tva.l1" || key == "tva.l2" || key == "tva.l3" ||
        key == "p1.level" || key == "p2.level" || key == "tone.level" || key == "lfo.depth" ||
        key == "fx.reverbSend" || key == "fx.chorusSend" || key == "fx.delaySend" ||
        key == "fx.reverbTime" || key == "fx.chorusRate" || key == "fx.delayFeedback" ||
        key == "drum.padLevel" || key == "drum.padReverb" || key == "drum.padChorus")
        return std::clamp(e * 127.0f, 0.0f, 127.0f);
    if (key == "drum.padPitch") return std::clamp(64.0f + e, 0.0f, 127.0f);
    if (key == "drum.padCutoff") return std::clamp(127.0f * std::log(std::max(e, 20.0f) / 20.0f) / std::log(1000.0f), 0.0f, 127.0f);
    if (key == "drum.padResonance") return std::clamp((e / 0.98f) * 127.0f, 0.0f, 127.0f);
    if (key == "drum.padAttack") return std::clamp((e / 100.0f) * 127.0f, 0.0f, 127.0f);
    if (key == "drum.padDecay") return std::clamp(127.0f * std::log(std::max(e, 10.0f) / 10.0f) / std::log(400.0f), 0.0f, 127.0f);
    if (key == "p1.coarse" || key == "p2.coarse") return std::clamp(64.0f + e, 0.0f, 127.0f);
    if (key == "p1.fine" || key == "p2.fine") return std::clamp(64.0f + e * (63.0f / 100.0f), 0.0f, 127.0f);
    if (key == "p1.pitchEnvDepth" || key == "p2.pitchEnvDepth") return std::clamp(64.0f + e * (63.0f / 12.0f), 0.0f, 127.0f);
    if (key == "lfo.rate") return std::clamp(127.0f * std::log(std::max(e, 0.05f) / 0.05f) / std::log(400.0f), 0.0f, 127.0f);
    if (key == "lfo.delay") return std::clamp((e / 5000.0f) * 127.0f, 0.0f, 127.0f);
    if (key == "voice.portaTime") return std::clamp((e / 5000.0f) * 127.0f, 0.0f, 127.0f);
    if (key == "fx.delayTime") return std::clamp(127.0f * std::log(std::max(e, 0.1f) / 0.1f) / std::log(10000.0f), 0.0f, 127.0f);
    return e;
}

} // namespace abd::mc303::plugin
