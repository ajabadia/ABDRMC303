#include "Mc303PluginAdapter.h"

#if defined(ABDRMC303_HAS_WORKSPACE_SEEDER)
#include "PluginWrapper/BanksWorkspaceService.h"
#include "PluginWrapper/BanksWorkspaceSeeder.h"
#endif

#include <algorithm>
#include <cctype>
#include <filesystem>
#include <string>
#include <utility>
#include <vector>

namespace abd::mc303::plugin
{
namespace
{
constexpr std::size_t kMaxBankPathLen = 1024u;
constexpr std::uintmax_t kMaxBankFileBytes = 256u * 1024u * 1024u;

bool hasAbdbankExtension(const std::filesystem::path& p)
{
    std::string ext = p.extension().string();
    std::transform(ext.begin(), ext.end(), ext.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return ext == ".abdbank";
}

bool isPathInsideDir(const std::filesystem::path& candidate, const std::filesystem::path& rootDir)
{
    if (rootDir.empty()) return false;
    std::error_code ec;
    const auto canonRoot = std::filesystem::weakly_canonical(rootDir, ec);
    if (ec || canonRoot.empty()) return false;
    const auto rel = candidate.lexically_relative(canonRoot);
    if (rel.empty() || rel.is_absolute()) return false;
    const auto first = *rel.begin();
    return first != ".." && !first.empty();
}
} // namespace

void Abdrmc303PluginEngine::updateCachedPresetNameLocked() const noexcept
{
    const char* name = controlEngine_.getCurrentPresetName();
    abd::plugin::copyFixedSynthName(
        currentPresetName_.data(),
        currentPresetName_.size(),
        (name && name[0] != '\0') ? name : "Init Acid Saw");
}

bool Abdrmc303PluginEngine::isAllowedBankFilePath(std::string_view rawPath) const
{
    if (rawPath.empty() || rawPath.size() > kMaxBankPathLen) return false;
    if (rawPath.find('\0') != std::string_view::npos) return false;

    const std::filesystem::path raw(rawPath);
    if (!hasAbdbankExtension(raw)) return false;

    std::error_code ec;
    const auto canon = std::filesystem::weakly_canonical(raw, ec);
    if (ec || canon.empty()) return false;
    if (!std::filesystem::is_regular_file(canon, ec) || ec) return false;
    const auto sz = std::filesystem::file_size(canon, ec);
    if (ec || sz == 0u || sz > kMaxBankFileBytes) return false;

#if defined(ABDRMC303_HAS_WORKSPACE_SEEDER)
    bool allowedRoot = false;
    if (abd::plugin::isSuiteWorkspaceConfigured())
    {
        abd::plugin::BanksWorkspaceService svc;
        allowedRoot = isPathInsideDir(canon, svc.getBanksRootDir());
    }
    if (!allowedRoot)
    {
        const auto modDir = abd::plugin::getCurrentModuleDirectory();
        if (!modDir.empty())
            allowedRoot = isPathInsideDir(canon, modDir / "FactoryBanks");
    }
    if (!allowedRoot) return false;
#endif
    return true;
}

bool Abdrmc303PluginEngine::bootstrapWorkspaceAndMountBank()
{
#if defined(ABDRMC303_HAS_WORKSPACE_SEEDER)
    std::vector<abd::plugin::FactoryBankSeed> seeds;
    abd::plugin::FactoryBankSeed romSeed;
    romSeed.filename = "roland_mc303.abdbank";
    seeds.push_back(std::move(romSeed));

    const auto boot = abd::plugin::ensureModelWorkspace("ABDRMC303", seeds);
    if (!boot.configured) return false;

    const auto romPath = abd::plugin::findFactoryBankInWorkspace("ABDRMC303", "roland_mc303.abdbank");
    bool mounted = false;
    bool bank = false;
    bool drum = false;
    std::array<float, kParamCount> regValues {};
    std::array<bool, kParamCount> hasValue {};
    {
        std::lock_guard<std::mutex> lk(controlMutex_);
        if (!romPath.empty())
        {
            mounted = controlEngine_.mountBankFromFile(romPath.string());
            (void)audioEngine_.mountBankFromFile(romPath.string());
        }
        snapshotStoreFromEngineLocked(regValues, hasValue);
        updateCachedPresetNameLocked();
        applyStoreSnapshot(regValues, hasValue);
        bank = controlEngine_.isBankMounted();
        drum = controlEngine_.isActiveStateDrumMode();
    }
    bankMounted_.store(bank, std::memory_order_relaxed);
    drumMode_.store(drum, std::memory_order_relaxed);
    return mounted;
#else
    return false;
#endif
}

} // namespace abd::mc303::plugin
