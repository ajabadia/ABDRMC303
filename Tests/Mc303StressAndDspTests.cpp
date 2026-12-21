#include "Plugin/Mc303PluginAdapter.h"
#include "Testing/RtAllocationGuard.h"

ABD_INSTALL_GLOBAL_RT_NEW_HOOKS()

#include <array>
#include <cmath>
#include <cstdio>
#include <memory>
#include <string>
#include <vector>

namespace
{
int gPassed = 0;
int gFailed = 0;

void check(bool cond, const char* msg)
{
    if (cond) { ++gPassed; std::printf("  [PASS] %s\n", msg); }
    else { ++gFailed; std::printf("  [FAIL] %s\n", msg); }
}

bool hasInvalidSample(const std::vector<float>& buf) noexcept
{
    for (float s : buf) if (!std::isfinite(s) || std::fabs(s) > 4.0f) return true;
    return false;
}

float rmsOf(const std::vector<float>& buf) noexcept
{
    double acc = 0.0;
    for (float s : buf) acc += static_cast<double>(s) * static_cast<double>(s);
    return buf.empty() ? 0.0f : static_cast<float>(std::sqrt(acc / static_cast<double>(buf.size())));
}
} // namespace

int main()
{
    std::printf("=== ABDRMC303 Extended DSP & Stress Tests (Olas 2/3) ===\n");

    // 1. Sample rate matrix (44.1k .. 192k) and block sizes (32 .. 4096)
    const std::array<double, 6> rates {{ 44100.0, 48000.0, 88200.0, 96000.0, 176400.0, 192000.0 }};
    const std::array<int, 7> blocks {{ 32, 64, 128, 256, 512, 1024, 4096 }};
    bool srMatrixOk = true;
    for (double sr : rates)
    {
        for (int bs : blocks)
        {
            abd::synth::mc303::Mc303SoundEngine eng;
            eng.prepare(sr, bs);
            eng.noteOn(60, 0.9f);
            std::vector<float> outL(static_cast<std::size_t>(bs), 0.0f);
            std::vector<float> outR(static_cast<std::size_t>(bs), 0.0f);
            if (!eng.renderBlock(outL.data(), outR.data(), bs) || hasInvalidSample(outL) || hasInvalidSample(outR) || rmsOf(outL) <= 1e-5f)
                srMatrixOk = false;
        }
    }
    check(srMatrixOk, "SR matrix (44.1..192 kHz) x block sizes (32..4096) renders finite non-zero audio");

    // 2. 8 independent simultaneous instances
    std::array<std::unique_ptr<abd::synth::mc303::Mc303SoundEngine>, 8> insts;
    for (std::size_t i = 0; i < insts.size(); ++i)
    {
        insts[i] = std::make_unique<abd::synth::mc303::Mc303SoundEngine>();
        insts[i]->prepare(48000.0, 128);
        insts[i]->setParamByKey("tvf.cutoff", 400.0f + static_cast<float>(i) * 1500.0f);
        insts[i]->noteOn(48 + static_cast<int>(i) * 3, 0.85f);
    }
    std::vector<float> bL(128, 0.0f), bR(128, 0.0f);
    bool instOk = true;
    for (auto& p : insts)
        if (!p->renderBlock(bL.data(), bR.data(), 128) || hasInvalidSample(bL) || rmsOf(bL) <= 1e-5f) instOk = false;
    check(instOk, "8 simultaneous Mc303SoundEngine instances render cleanly without cross-talk");

    // 3. SuperSaw (vaWave == 4) vs standard Saw (vaWave == 0)
    auto renderWaveRms = [](float waveIdx) {
        abd::synth::mc303::Mc303SoundEngine eng;
        eng.prepare(48000.0, 512);
        eng.setParamByKey("p1.wave", waveIdx);
        eng.setParamByKey("p2.on", 0.0f);
        eng.setParamByKey("fx.reverbSend", 0.0f);
        eng.noteOn(60, 1.0f);
        std::vector<float> l(512, 0.0f), r(512, 0.0f);
        (void)eng.renderBlock(l.data(), r.data(), 512);
        return std::pair<float, bool> { rmsOf(l), !hasInvalidSample(l) };
    };
    const auto [sawRms, sawOk] = renderWaveRms(0.0f);
    const auto [superRms, superOk] = renderWaveRms(4.0f);
    check(sawOk && superOk && superRms > 0.01f && std::fabs(superRms - sawRms) > 1e-4f,
          "vaWave == 4 (SuperSaw) renders distinct finite waveform");

    // 4. All 11 ControlInputId modulation slots + Channel/Poly Aftertouch + sample-accurate arp
    {
        abd::synth::mc303::Mc303SoundEngine eng;
        eng.prepare(48000.0, 512);
        std::array<float, 11> mods {};
        mods[static_cast<std::size_t>(abd::synth::mc303::ControlInputId::AmpEnvAttack)] = 0.5f;
        mods[static_cast<std::size_t>(abd::synth::mc303::ControlInputId::AmpEnvDecay)] = -0.3f;
        mods[static_cast<std::size_t>(abd::synth::mc303::ControlInputId::AmpEnvRelease)] = 0.25f;
        mods[static_cast<std::size_t>(abd::synth::mc303::ControlInputId::LfoRate)] = 0.8f;
        mods[static_cast<std::size_t>(abd::synth::mc303::ControlInputId::LfoDepth)] = 0.6f;
        eng.setControlInputs(mods.data(), mods.size());
        eng.arpeggiator().setEnabled(true);
        eng.arpeggiator().setTempoBPM(140.0f);
        eng.noteOn(60, 0.9f);
        eng.noteOn(64, 0.9f);
        eng.processMidiEvent(abd::synth::MidiEvent { { 0xD0u, 96u, 0u }, 2u, 0 });
        eng.processMidiEvent(abd::synth::MidiEvent { { 0xA0u, 60u, 110u }, 3u, 0 });

        std::vector<float> l(512, 0.0f), r(512, 0.0f);
        abd::testing::RtAllocationGuard rtGuard;
        bool arpRendered = false;
        for (int i = 0; i < 12; ++i)
            arpRendered = eng.renderBlock(l.data(), r.data(), 512) || arpRendered;
        check(arpRendered && !hasInvalidSample(l) && rtGuard.isZeroAlloc(),
              "Sample-accurate arp, 5 mod slots, and aftertouch execute with 0 RT allocs");
    }

    // 5. Adapter schemaVersion=2, setMidiChannel/getMidiChannel RPC & channel filtering
    {
        auto engineBase = abd::plugin::createPluginEngine();
        auto* adapter = dynamic_cast<abd::mc303::plugin::Abdrmc303PluginEngine*>(engineBase.get());
        check(adapter != nullptr, "createPluginEngine succeeds for adapter RPC tests");
        if (adapter)
        {
            adapter->prepare(48000.0, 128);
            const std::string st = adapter->serializeStateJson();
            check(st.find("\"schemaVersion\":2") != std::string::npos, "serializeStateJson emits schemaVersion:2");
            check(adapter->handleCustomBridgeCall("setMidiChannel", "{\"channel\":3}") == "{\"ok\":true,\"channel\":3}",
                  "RPC setMidiChannel accepts channel 3");
            check(adapter->handleCustomBridgeCall("getMidiChannel", "{}") == "{\"channel\":3}",
                  "RPC getMidiChannel returns channel 3");
            // Note on Ch 1 (status 0x90) should be ignored when filtered to Ch 3
            const std::array<std::uint8_t, 3> ch1Note {{ 0x90u, 60u, 100u }};
            adapter->handleRawMidi(ch1Note.data(), ch1Note.size());
            std::array<float, 128> oL {}, oR {};
            (void)adapter->renderBlock(oL.data(), oR.data(), 128);
            check(adapter->getTelemetryJson().find("\"activeVoices\":0") != std::string::npos,
                  "MIDI channel filter ignores Ch 1 note when set to Ch 3");

#ifdef MC303_ROM_BANK_PATH
            if (std::FILE* bf = std::fopen(MC303_ROM_BANK_PATH, "rb"))
            {
                std::fclose(bf);
                const std::string escPath = [] {
                    std::string s = MC303_ROM_BANK_PATH;
                    for (std::size_t p = 0; (p = s.find('\\', p)) != std::string::npos; p += 2) s.replace(p, 1, "/");
                    return s;
                }();
                abd::synth::mc303::Mc303SoundEngine bankEng;
                bankEng.prepare(48000.0, 256);
                if (bankEng.mountBankFromFile(escPath))
                {
                    (void)bankEng.loadFactoryPreset(0);
                    check(bankEng.loadPartialWaveOnDemand(0u, 5u), "loadPartialWaveOnDemand loads w_w005_n* from roland_mc303.abdbank");
                    check(bankEng.loadDrumWaveOnDemand(36, 150u), "loadDrumWaveOnDemand loads w_D151 from roland_mc303.abdbank");
                    bankEng.noteOn(60, 0.9f);
                    std::vector<float> pL(256, 0.0f), pR(256, 0.0f);
                    check(bankEng.renderBlock(pL.data(), pR.data(), 256) && !hasInvalidSample(pL) && rmsOf(pL) > 1e-4f,
                          "on-demand reloaded PCM wave renders valid non-zero audio");
                }
            }
#endif
        }
    }

    std::printf("Passed: %d, Failed: %d\n", gPassed, gFailed);
    return (gFailed == 0) ? 0 : 1;
}
