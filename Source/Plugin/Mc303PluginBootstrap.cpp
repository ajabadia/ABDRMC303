#include "Mc303PluginAdapter.h"

#if defined(ABDRMC303_HAS_WORKSPACE_SEEDER)
#include "PluginWrapper/BanksWorkspaceSeeder.h"
#endif

#include <filesystem>
#include <string>
#include <utility>
#include <vector>

namespace abd::mc303::plugin
{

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
    {
        std::lock_guard<std::mutex> lk(engineMutex_);
        if (!romPath.empty())
            mounted = engine_.mountBankFromFile(romPath.string());
        syncStoreFromEngine();
        bankMounted_.store(engine_.isBankMounted(), std::memory_order_relaxed);
        drumMode_.store(engine_.isActiveStateDrumMode(), std::memory_order_relaxed);
    }
    return mounted;
#else
    return false;
#endif
}

} // namespace abd::mc303::plugin
