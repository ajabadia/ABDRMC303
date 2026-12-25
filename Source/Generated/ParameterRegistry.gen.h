// AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.
// Source schema: roland_mc303
#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <string_view>

namespace ABDRMC303 { namespace Registry {

struct ParamSpec {
    std::uint32_t index;
    const char* id;
    const char* name;
    const char* group;
    float minValue;
    float maxValue;
    float defaultValue;
    int cc;
    int sysexOffset;
    std::uint8_t valueType;
    bool isDiscrete;
};

struct ParamLawEntry {
    float wireMin;
    float wireMax;
    float wireZeroCenter;
    float hostMin;
    float hostMax;
    float hostDefault;
    float domainMin;
    float domainMax;
    float curveP0;
    float curveP1;
    std::int32_t byteOffset;
    std::uint8_t bitShift;
    std::uint8_t bitMask;
    std::uint8_t curveType;
    bool hasWireZeroCenter;
};

inline constexpr std::size_t kParameterCount = 86;

inline constexpr std::array<ParamSpec, kParameterCount> kParameters {{
    { 0u, "p1.on", "Partial 1 On", "Partials", 0.0f, 1.0f, 1.0f, -1, 0, 3u, true },
    { 1u, "p1.wave", "Partial 1 Wave", "Partials", 0.0f, 140.0f, 0.0f, -1, 1, 1u, true },
    { 2u, "p1.coarse", "Partial 1 Coarse", "Partials", 0.0f, 127.0f, 64.0f, -1, 2, 4u, false },
    { 3u, "p1.level", "Partial 1 Level", "Partials", 0.0f, 127.0f, 100.0f, -1, 3, 0u, false },
    { 4u, "p1.fine", "Partial 1 Fine", "Partials", 0.0f, 127.0f, 64.0f, -1, 4, 4u, false },
    { 5u, "p1.pan", "Partial 1 Pan", "Partials", 0.0f, 127.0f, 64.0f, -1, 5, 4u, false },
    { 6u, "p1.velLo", "Partial 1 Vel Lo", "Partials", 1.0f, 127.0f, 1.0f, -1, 6, 1u, true },
    { 7u, "p1.velHi", "Partial 1 Vel Hi", "Partials", 1.0f, 127.0f, 127.0f, -1, 7, 1u, true },
    { 8u, "p1.pitchEnvDepth", "Partial 1 Pitch Env Depth", "Partials", 0.0f, 127.0f, 64.0f, -1, 8, 4u, false },
    { 9u, "p1.pitchAttack", "Partial 1 Pitch Attack", "Partials", 0.0f, 127.0f, 10.0f, -1, 9, 0u, false },
    { 10u, "p1.pitchDecay", "Partial 1 Pitch Decay", "Partials", 0.0f, 127.0f, 32.0f, -1, 10, 0u, false },
    { 11u, "p2.on", "Partial 2 On", "Partials", 0.0f, 1.0f, 0.0f, -1, 11, 3u, true },
    { 12u, "p2.wave", "Partial 2 Wave", "Partials", 0.0f, 140.0f, 0.0f, -1, 12, 1u, true },
    { 13u, "p2.coarse", "Partial 2 Coarse", "Partials", 0.0f, 127.0f, 64.0f, -1, 13, 4u, false },
    { 14u, "p2.level", "Partial 2 Level", "Partials", 0.0f, 127.0f, 0.0f, -1, 14, 0u, false },
    { 15u, "p2.fine", "Partial 2 Fine", "Partials", 0.0f, 127.0f, 64.0f, -1, 15, 4u, false },
    { 16u, "p2.pan", "Partial 2 Pan", "Partials", 0.0f, 127.0f, 64.0f, -1, 16, 4u, false },
    { 17u, "p2.velLo", "Partial 2 Vel Lo", "Partials", 1.0f, 127.0f, 1.0f, -1, 17, 1u, true },
    { 18u, "p2.velHi", "Partial 2 Vel Hi", "Partials", 1.0f, 127.0f, 127.0f, -1, 18, 1u, true },
    { 19u, "p2.pitchEnvDepth", "Partial 2 Pitch Env Depth", "Partials", 0.0f, 127.0f, 64.0f, -1, 19, 4u, false },
    { 20u, "p2.pitchAttack", "Partial 2 Pitch Attack", "Partials", 0.0f, 127.0f, 10.0f, -1, 20, 0u, false },
    { 21u, "p2.pitchDecay", "Partial 2 Pitch Decay", "Partials", 0.0f, 127.0f, 32.0f, -1, 21, 0u, false },
    { 22u, "part.balance", "Part Balance P1/P2", "Partials", 0.0f, 127.0f, 64.0f, -1, 22, 4u, false },
    { 23u, "tvf.cutoff", "CUTOFF", "Filter", 0.0f, 127.0f, 108.0f, 74, 23, 0u, false },
    { 24u, "tvf.resonance", "RESO", "Filter", 0.0f, 127.0f, 16.0f, 71, 24, 0u, false },
    { 25u, "tvf.envDepth", "TVF Env Depth", "Filter", 0.0f, 127.0f, 76.0f, -1, 25, 4u, false },
    { 26u, "tvf.p1CutoffOffset", "P1 Cutoff Offset", "Filter", 0.0f, 127.0f, 64.0f, -1, 26, 4u, false },
    { 27u, "tvf.p2CutoffOffset", "P2 Cutoff Offset", "Filter", 0.0f, 127.0f, 64.0f, -1, 27, 4u, false },
    { 28u, "tvf.keyfollow", "TVF Keyfollow", "Filter", 0.0f, 127.0f, 96.0f, -1, 28, 4u, false },
    { 29u, "tvf.velSens", "TVF Vel Sens", "Filter", 0.0f, 127.0f, 80.0f, -1, 29, 4u, false },
    { 30u, "tvf.attack", "TVF Attack", "Filter", 0.0f, 127.0f, 8.0f, -1, 30, 0u, false },
    { 31u, "tvf.decay", "TVF Decay", "Filter", 0.0f, 127.0f, 48.0f, -1, 31, 0u, false },
    { 32u, "tvf.sustain", "TVF Sustain", "Filter", 0.0f, 127.0f, 64.0f, -1, 32, 0u, false },
    { 33u, "tvf.release", "TVF Release", "Filter", 0.0f, 127.0f, 48.0f, -1, 33, 0u, false },
    { 34u, "tva.attack", "Attack", "Envelopes", 0.0f, 127.0f, 6.0f, 73, 34, 0u, false },
    { 35u, "tva.decay", "Decay", "Envelopes", 0.0f, 127.0f, 52.0f, 75, 35, 0u, false },
    { 36u, "tva.sustain", "Sustain", "Envelopes", 0.0f, 127.0f, 96.0f, -1, 36, 0u, false },
    { 37u, "tva.release", "Release", "Envelopes", 0.0f, 127.0f, 44.0f, 72, 37, 0u, false },
    { 38u, "tva.velSens", "TVA Vel Sens", "Envelopes", 0.0f, 127.0f, 96.0f, -1, 38, 4u, false },
    { 39u, "tva.panKeyfollow", "Pan Keyfollow", "Envelopes", 0.0f, 127.0f, 64.0f, -1, 39, 4u, false },
    { 40u, "tva.t1", "TVA Time 1", "Envelopes", 0.0f, 127.0f, 6.0f, -1, 40, 0u, false },
    { 41u, "tva.t2", "TVA Time 2", "Envelopes", 0.0f, 127.0f, 32.0f, -1, 41, 0u, false },
    { 42u, "tva.t3", "TVA Time 3", "Envelopes", 0.0f, 127.0f, 52.0f, -1, 42, 0u, false },
    { 43u, "tva.t4", "TVA Time 4", "Envelopes", 0.0f, 127.0f, 44.0f, -1, 43, 0u, false },
    { 44u, "tva.l1", "TVA Level 1", "Envelopes", 0.0f, 127.0f, 127.0f, -1, 44, 0u, false },
    { 45u, "tva.l2", "TVA Level 2", "Envelopes", 0.0f, 127.0f, 110.0f, -1, 45, 0u, false },
    { 46u, "tva.l3", "TVA Level 3", "Envelopes", 0.0f, 127.0f, 96.0f, -1, 46, 0u, false },
    { 47u, "tone.pan", "Tone Pan", "Envelopes", 0.0f, 127.0f, 64.0f, 10, 47, 4u, false },
    { 48u, "tone.level", "Tone Level", "Envelopes", 0.0f, 127.0f, 100.0f, 7, 48, 0u, false },
    { 49u, "lfo.rate", "LFO Rate", "LFO", 0.0f, 127.0f, 54.0f, -1, 49, 0u, false },
    { 50u, "lfo.depth", "Vibrato Depth", "LFO", 0.0f, 127.0f, 0.0f, -1, 50, 0u, false },
    { 51u, "lfo.delay", "LFO Delay", "LFO", 0.0f, 127.0f, 0.0f, -1, 51, 0u, false },
    { 52u, "lfo.waveform", "LFO Waveform", "LFO", 0.0f, 4.0f, 0.0f, -1, 52, 2u, true },
    { 53u, "lfo.bpmSync", "LFO BPM Sync", "LFO", 0.0f, 1.0f, 0.0f, -1, 53, 3u, true },
    { 54u, "lfo.toTvf", "LFO to TVF", "LFO", 0.0f, 127.0f, 64.0f, -1, 54, 4u, false },
    { 55u, "lfo.toTva", "LFO to TVA", "LFO", 0.0f, 127.0f, 64.0f, -1, 55, 4u, false },
    { 56u, "voice.mono", "Mono / Solo", "Voice", 0.0f, 1.0f, 0.0f, -1, 56, 3u, true },
    { 57u, "voice.portaOn", "Portamento", "Voice", 0.0f, 1.0f, 0.0f, 65, 57, 3u, true },
    { 58u, "voice.portaTime", "Porta Time", "Voice", 0.0f, 127.0f, 0.0f, 5, 58, 0u, false },
    { 59u, "voice.legato", "Legato Only", "Voice", 0.0f, 1.0f, 0.0f, -1, 59, 3u, true },
    { 60u, "voice.bendRange", "Bend Range", "Voice", 0.0f, 24.0f, 2.0f, -1, 60, 1u, true },
    { 61u, "voice.octaveShift", "Octave Shift", "Voice", -3.0f, 3.0f, 0.0f, -1, 61, 1u, true },
    { 62u, "fx.reverbSend", "Reverb Send", "Effects", 0.0f, 127.0f, 40.0f, 91, 62, 0u, false },
    { 63u, "fx.chorusSend", "Chorus Send", "Effects", 0.0f, 127.0f, 0.0f, 93, 63, 0u, false },
    { 64u, "fx.delaySend", "Delay Send", "Effects", 0.0f, 127.0f, 0.0f, 94, 64, 0u, false },
    { 65u, "fx.reverbMacro", "Reverb Macro", "Effects", 0.0f, 7.0f, 3.0f, -1, 65, 2u, true },
    { 66u, "fx.reverbTime", "Reverb Time", "Effects", 0.0f, 127.0f, 64.0f, -1, 66, 0u, false },
    { 67u, "fx.chorusMacro", "Chorus Macro", "Effects", 0.0f, 7.0f, 2.0f, -1, 67, 2u, true },
    { 68u, "fx.delayMacro", "Delay Macro", "Effects", 0.0f, 9.0f, 0.0f, -1, 68, 2u, true },
    { 69u, "fx.delayTime", "Delay Time", "Effects", 0.0f, 127.0f, 64.0f, -1, 69, 0u, false },
    { 70u, "fx.delayFeedback", "Delay Feedback", "Effects", 0.0f, 127.0f, 48.0f, -1, 70, 0u, false },
    { 71u, "fx.bypassInternal", "Bypass Internal FX", "Effects", 0.0f, 1.0f, 0.0f, -1, -1, 3u, true },
    { 72u, "mode.drum", "Drum Kit Mode", "DrumKit", 0.0f, 1.0f, 0.0f, -1, -1, 3u, true },
    { 73u, "drum.selectedNote", "Selected Drum Note", "DrumKit", 0.0f, 127.0f, 36.0f, -1, -1, 1u, true },
    { 74u, "drum.padPitch", "Drum Pad Pitch", "DrumKit", 0.0f, 127.0f, 64.0f, -1, 71, 4u, false },
    { 75u, "drum.padLevel", "Drum Pad Level", "DrumKit", 0.0f, 127.0f, 127.0f, -1, 72, 0u, false },
    { 76u, "drum.padPan", "Drum Pad Pan", "DrumKit", 0.0f, 127.0f, 64.0f, -1, 73, 4u, false },
    { 77u, "drum.padReverb", "Drum Pad Reverb", "DrumKit", 0.0f, 127.0f, 40.0f, -1, 74, 0u, false },
    { 78u, "drum.padChorus", "Drum Pad Chorus", "DrumKit", 0.0f, 127.0f, 0.0f, -1, 75, 0u, false },
    { 79u, "drum.padMuteGroup", "Drum Pad Mute Group", "DrumKit", 0.0f, 4.0f, 0.0f, -1, 76, 2u, true },
    { 80u, "drum.padWave", "Drum Pad Wave", "DrumKit", 0.0f, 297.0f, 0.0f, -1, 77, 1u, true },
    { 81u, "drum.padTrigger", "Drum Pad Trigger", "DrumKit", 0.0f, 1.0f, 0.0f, -1, 78, 2u, true },
    { 82u, "drum.padCutoff", "Drum Pad CUTOFF", "DrumKit", 0.0f, 127.0f, 127.0f, -1, 79, 0u, false },
    { 83u, "drum.padResonance", "Drum Pad RESO", "DrumKit", 0.0f, 127.0f, 0.0f, -1, 80, 0u, false },
    { 84u, "drum.padAttack", "Drum Pad Attack", "DrumKit", 0.0f, 127.0f, 0.0f, -1, 81, 0u, false },
    { 85u, "drum.padDecay", "Drum Pad Decay", "DrumKit", 0.0f, 127.0f, 64.0f, -1, 82, 0u, false }
}};

inline constexpr std::array<ParamLawEntry, kParameterCount> kParamLaws {{
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 140.0f, 0.0f, 0.0f, 140.0f, 0.0f, 0.0f, 140.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -48.0f, 48.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 100.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -100.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -64.0f, 63.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 1.0f, 127.0f, 0.0f, 1.0f, 127.0f, 1.0f, 1.0f, 127.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 1.0f, 127.0f, 0.0f, 1.0f, 127.0f, 127.0f, 1.0f, 127.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -12.0f, 12.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 10.0f, 0.5f, 5000.0f, 0.5f, 9.21034f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 32.0f, 1.0f, 10000.0f, 1.0f, 9.21034f, -1, 0u, 0u, 1u, false },
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 140.0f, 0.0f, 0.0f, 140.0f, 0.0f, 0.0f, 140.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -48.0f, 48.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -100.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -64.0f, 63.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 1.0f, 127.0f, 0.0f, 1.0f, 127.0f, 1.0f, 1.0f, 127.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 1.0f, 127.0f, 0.0f, 1.0f, 127.0f, 127.0f, 1.0f, 127.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -12.0f, 12.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 10.0f, 0.5f, 5000.0f, 0.5f, 9.21034f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 32.0f, 1.0f, 10000.0f, 1.0f, 9.21034f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -1.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 108.0f, 20.0f, 20000.0f, 20.0f, 6.907755f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 16.0f, 0.0f, 0.98f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 76.0f, -1.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -48.0f, 48.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -48.0f, 48.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 96.0f, -100.0f, 200.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 80.0f, -100.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 8.0f, 0.5f, 10000.0f, 0.5f, 9.903488f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 48.0f, 1.0f, 15000.0f, 1.0f, 9.615805f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 64.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 48.0f, 1.0f, 20000.0f, 1.0f, 9.903488f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 6.0f, 0.5f, 10000.0f, 0.5f, 9.903488f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 52.0f, 1.0f, 15000.0f, 1.0f, 9.615805f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 96.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 44.0f, 1.0f, 20000.0f, 1.0f, 9.903488f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 96.0f, -100.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -100.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 6.0f, 0.5f, 10000.0f, 0.5f, 9.903488f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 32.0f, 1.0f, 15000.0f, 1.0f, 9.615805f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 52.0f, 1.0f, 15000.0f, 1.0f, 9.615805f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 44.0f, 1.0f, 20000.0f, 1.0f, 9.903488f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 127.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 110.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 96.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -1.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 100.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 54.0f, 0.05f, 20.0f, 0.05f, 5.991465f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 5000.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 4.0f, 0.0f, 0.0f, 4.0f, 0.0f, 0.0f, 4.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -1.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -1.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 5000.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 24.0f, 0.0f, 0.0f, 24.0f, 2.0f, 0.0f, 24.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { -3.0f, 3.0f, 0.0f, -3.0f, 3.0f, 0.0f, -3.0f, 3.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 40.0f, 0.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 7.0f, 0.0f, 0.0f, 7.0f, 3.0f, 0.0f, 7.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 64.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 7.0f, 0.0f, 0.0f, 7.0f, 2.0f, 0.0f, 7.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 9.0f, 0.0f, 0.0f, 9.0f, 0.0f, 0.0f, 9.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 64.0f, 0.1f, 1000.0f, 0.1f, 9.21034f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 48.0f, 0.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 36.0f, 0.0f, 127.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -64.0f, 63.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 127.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 64.0f, 0.0f, 127.0f, 64.0f, -64.0f, 63.0f, 1.0f, 1.0f, -1, 0u, 0u, 3u, true },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 40.0f, 0.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 4.0f, 0.0f, 0.0f, 4.0f, 0.0f, 0.0f, 4.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 297.0f, 0.0f, 0.0f, 297.0f, 0.0f, 0.0f, 297.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 127.0f, 20.0f, 20000.0f, 20.0f, 6.907755f, -1, 0u, 0u, 1u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 0.0f, 0.0f, 100.0f, 1.0f, 1.0f, -1, 0u, 0u, 0u, false },
    { 0.0f, 127.0f, 0.0f, 0.0f, 127.0f, 64.0f, 10.0f, 4000.0f, 10.0f, 5.991465f, -1, 0u, 0u, 1u, false }
}};

[[nodiscard]] inline const ParamSpec* findParameterById(std::string_view id) noexcept {
    for (const auto& entry : kParameters) {
        if (entry.id != nullptr && id == entry.id) return &entry;
    }
    return nullptr;
}

} } // namespace ABDRMC303::Registry
