/**
 * Background work is done by the worker programs (workers/*.ts, lib/work/categories.ts), not by
 * the website. Only if one of those programs is not running does the website do its work, so
 * nothing stops. (Campaigns are always sent by main-worker.)
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const g = globalThis as { __workBackupStarted?: boolean };
    if (g.__workBackupStarted) return;
    g.__workBackupStarted = true;
    const { startBackup } = await import("@/lib/work/backup");
    startBackup();
  }
}
