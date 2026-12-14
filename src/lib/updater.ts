import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { toast } from "sonner";

const EVERY = 3 * 60 * 60 * 1000;
const UPDATE_TOAST = "app-update";

function notifyInstalled(version: string) {
  toast(`새 버전 ${version}이 설치됐어요`, {
    id: UPDATE_TOAST,
    description: "다시 시작하면 적용돼요.",
    duration: Infinity,
    action: {
      label: "다시 시작",
      onClick: () => void invoke("restart_installed_app").catch((error) => {
        toast.error("다시 시작하지 못했어요", { description: String(error) });
      }),
    },
  });
}

/**
 * Checks for a signed update at launch, every three hours, and from the macOS
 * menu. Automatic and manual checks share the same download and install.
 */
export function startAutoUpdate() {
  if (!isTauri() || import.meta.env.DEV) return;
  let checking = false;
  let reportResult = false;
  let installedVersion: string | undefined;
  let disposed = false;
  let unlisten: (() => void) | undefined;
  const run = async (manual = false) => {
    if (disposed) return;
    if (installedVersion) {
      if (manual) notifyInstalled(installedVersion);
      return;
    }
    if (manual) {
      reportResult = true;
      toast.loading("업데이트를 확인하는 중…", { id: UPDATE_TOAST });
    }
    if (checking) return;
    checking = true;
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const update = await check();
      if (update) {
        await update.downloadAndInstall().finally(() =>
          update.close().catch((error) => console.warn("update cleanup failed", error)),
        );
        installedVersion = update.version;
        if (!disposed) notifyInstalled(installedVersion);
      } else if (reportResult && !disposed) {
        toast.success("최신 버전을 사용 중이에요", { id: UPDATE_TOAST });
      }
    } catch (error) {
      console.warn("update check failed", error);
      if (reportResult && !disposed) {
        toast.error("업데이트를 확인하거나 설치하지 못했어요", { id: UPDATE_TOAST });
      }
    } finally {
      checking = false;
      reportResult = false;
    }
  };
  void listen("check-for-updates", () => void run(true))
    .then((disposeListener) => {
      if (disposed) disposeListener();
      else unlisten = disposeListener;
    })
    .catch((error) => console.warn("update menu listener failed", error));
  void run();
  const timer = setInterval(() => void run(), EVERY);
  return () => {
    disposed = true;
    clearInterval(timer);
    unlisten?.();
  };
}
