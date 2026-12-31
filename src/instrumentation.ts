export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { logRankingStorageStartup } = await import(
      "@/lib/sg-ranking/storage-startup"
    )
    const { logDisplayStorageStartup } = await import(
      "@/lib/storage/display-startup"
    )
    const { startStoreSmsCron } = await import(
      "@/lib/store-sms/store-sms-cron"
    )
    logRankingStorageStartup()
    logDisplayStorageStartup()
    if (process.env.NEXT_PHASE !== "phase-production-build" &&
        process.env.APP_ENV !== "test" && process.env.DISABLE_STORE_RANKING_FETCH !== "1" &&
        (process.env.SG_ADMIN_ID ?? process.env.SG_ID)?.trim() &&
        (process.env.SG_ADMIN_PASSWORD ?? process.env.SG_PASSWORD)?.trim()) {
      const { startCronRefresh } = await import("@/lib/sg-ranking/cron-refresh")
      startCronRefresh()
    }
    if (process.env.ENABLE_STORE_DISPATCH === "1") startStoreSmsCron()
  }
}
