#include "Mc303PluginAdapter.h"
#include "Mc303ParamBridge.h"

#include <algorithm>
#include <cmath>
#include <locale>
#include <sstream>
#include <string>
#include <string_view>
#include <vector>

namespace abd::mc303::plugin
{

std::string Abdrmc303PluginEngine::getBankStatusJson() const
{
    bool mounted = false;
    int count = 0;
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        mounted = engine_.isBankMounted();
        count = engine_.getFactoryPresetCount();
    }
    return std::string("{\"bankMounted\":") + (mounted ? "true" : "false")
        + ",\"waveCount\":0,\"presetCount\":" + std::to_string(count) + "}";
}

std::string Abdrmc303PluginEngine::getFactoryPresetsJson() const
{
    struct PresetInfo
    {
        int index;
        std::string name;
        int category;
        bool drum;
    };
    int count = 0;
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        count = engine_.getFactoryPresetCount();
    }
    std::vector<PresetInfo> items;
    if (count > 0) items.reserve(static_cast<std::size_t>(count));
    bool mounted = false;
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        mounted = engine_.isBankMounted();
        count = engine_.getFactoryPresetCount();
        for (int i = 0; i < count; ++i)
        {
            const char* nm = engine_.getFactoryPresetName(i);
            items.push_back({ i, nm ? nm : "", engine_.getFactoryPresetCategory(i), engine_.isFactoryPresetDrumMode(i) });
        }
    }
    std::ostringstream os;
    os.imbue(std::locale::classic());
    os << "{\"bankMounted\":" << (mounted ? "true" : "false") << ",\"presets\":[";
    for (std::size_t i = 0; i < items.size(); ++i)
    {
        if (i > 0) os << ',';
        const auto& item = items[i];
        os << "{\"index\":" << item.index
           << ",\"name\":\"" << abd::plugin::jsonEscape(item.name) << "\""
           << ",\"categoryId\":" << item.category
           << ",\"isDrum\":" << (item.drum ? "true" : "false") << "}";
    }
    os << "]}";
    return os.str();
}

std::string Abdrmc303PluginEngine::getActiveDrumKitMetaJson() const
{
    struct SlotInfo
    {
        int note;
        std::string name;
    };
    std::vector<SlotInfo> slots;
    slots.reserve(128);
    std::string kitName;
    bool hasKit = false;
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        const auto* kit = engine_.getActiveDrumKit();
        if (kit)
        {
            hasKit = true;
            kitName = kit->name;
            for (int n = 0; n < 128; ++n)
            {
                const auto& sl = kit->slots[static_cast<std::size_t>(n)];
                if (sl.waveId.empty() && sl.name.empty()) continue;
                slots.push_back({ n, sl.name });
            }
        }
    }
    if (!hasKit) return "{\"kitName\":\"\",\"slots\":[]}";
    std::ostringstream os;
    os.imbue(std::locale::classic());
    os << "{\"kitName\":\"" << abd::plugin::jsonEscape(kitName) << "\",\"slots\":[";
    for (std::size_t i = 0; i < slots.size(); ++i)
    {
        if (i > 0) os << ',';
        os << "{\"note\":" << slots[i].note << ",\"name\":\"" << abd::plugin::jsonEscape(slots[i].name) << "\"}";
    }
    os << "]}";
    return os.str();
}

bool Abdrmc303PluginEngine::setArpConfigFromArgs(const choc::value::ValueView& args)
{
    const bool hasEnabled = args.hasObjectMember("enabled");
    const bool enabledArg = jsonBool(args, "enabled", false);
    const bool hasKeySync = args.hasObjectMember("keySync");
    const bool keySyncArg = jsonBool(args, "keySync", false);
    const double latchRaw = args["latch"].getWithDefault<double>(0.0);
    const bool latchOk = std::isfinite(latchRaw);
    const double bpmVal = args["bpm"].getWithDefault<double>(0.0);
    const bool bpmOk = std::isfinite(bpmVal) && bpmVal >= 20.0 && bpmVal <= 300.0;
    const double motifRaw = args["motif"].getWithDefault<double>(0.0);
    const bool motifOk = std::isfinite(motifRaw);
    const double octRaw = args["octaves"].getWithDefault<double>(1.0);
    const bool octOk = std::isfinite(octRaw);
    const double gatePct = args["gate"].getWithDefault<double>(50.0);
    const bool gateOk = std::isfinite(gatePct);
    const double swingPct = args["swing"].getWithDefault<double>(50.0);
    const bool swingOk = std::isfinite(swingPct);
    const double spb = args["stepsPerBeat"].getWithDefault<double>(4.0);
    const bool spbOk = std::isfinite(spb) && spb >= 0.25 && spb <= 16.0;

    const bool hasSteps = args.hasObjectMember("steps") && args["steps"].isArray();
    std::array<bool, 32> stepActive {};
    std::size_t stepLen = 0;
    if (hasSteps)
    {
        const auto& arr = args["steps"];
        const std::uint32_t len = arr.size();
        stepLen = std::min<std::size_t>(len, stepActive.size());
        for (std::uint32_t i = 0; i < len && i < stepActive.size(); ++i)
        {
            const auto& st = arr[i];
            bool on = true;
            if (st.isObject()) on = jsonBool(st, "active", true);
            else if (st.isBool()) on = st.getBool();
            else if (st.isInt() || st.isFloat()) on = (st.getWithDefault<double>(1.0) != 0.0);
            stepActive[i] = on;
        }
    }

    std::lock_guard<std::mutex> lk(engineMutex_);
    auto& arp = engine_.arpeggiator();
    const bool wasEnabled = arp.isEnabled();
    const bool enabled = hasEnabled ? enabledArg : wasEnabled;
    arp.setEnabled(enabled);
    if (wasEnabled && !enabled) engine_.allNotesOff();
    if (hasKeySync) arp.setKeySync(keySyncArg);
    if (latchOk)
        arp.setLatchMode(static_cast<abd::synth::GrooveLatchMode>(std::clamp(static_cast<int>(latchRaw), 0, 2)));
    if (bpmOk) arp.setTempoBPM(static_cast<float>(bpmVal));
    if (motifOk)
        arp.setMotif(static_cast<abd::synth::GrooveArpMotif>(std::clamp(static_cast<int>(motifRaw), 0, 11)));
    if (octOk) arp.setOctaveRange(std::clamp(static_cast<int>(octRaw), 1, 6));
    if (gateOk) arp.setGateTime(std::clamp(static_cast<float>(gatePct / 100.0), 0.05f, 1.0f));
    if (swingOk)
        arp.setSwingPercent(std::clamp(static_cast<float>((std::clamp(swingPct, 0.0, 100.0) - 50.0) * 2.0), -100.0f, 100.0f));
    if (spbOk) arp.setStepBeats(static_cast<float>(1.0 / spb));
    if (hasSteps)
    {
        arp.setPatternMaskEnabled(stepLen > 0u);
        arp.setPatternLength(static_cast<int>(std::clamp<std::size_t>(stepLen, 1u, 32u)));
        for (std::size_t i = 0; i < stepLen; ++i) arp.setStepActive(static_cast<int>(i), stepActive[i]);
    }
    return true;
}

} // namespace abd::mc303::plugin
