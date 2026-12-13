import { useEffect } from "react";
import { Platform } from "react-native";
import { api } from "@/data/api";
import { useAuthStore } from "@/data/auth-store";
import { getToken } from "@/data/secure-storage";
import { i18n } from "@/lib/i18n";
import {
  requestAndroidNotificationPermission,
  syncAndroidPushService,
} from "./android-push";

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "";
const WS_URL = API_URL ? `${API_URL.replace(/^http/, "ws")}/ws` : "";

export function useAndroidPushSync(
  workspaceId: string | null,
  workspaceSlug: string | null,
) {
  const userId = useAuthStore((s) => s.user?.id ?? null);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    if (!userId || !workspaceSlug || !API_URL || !WS_URL) return;

    let cancelled = false;
    const locale = i18n.resolvedLanguage ?? i18n.language ?? "zh";

    const pushSync = async (explicitToken?: string | null) => {
      const token = explicitToken ?? api.getToken() ?? (await getToken());
      if (cancelled || !token) return;
      try {
        await syncAndroidPushService({
          wsUrl: WS_URL,
          apiUrl: API_URL,
          token,
          workspaceSlug,
          workspaceId: workspaceId ?? "",
          userId,
          appVersion: "0.1.0",
          locale,
        });
      } catch (err) {
        console.warn("[android-push] sync failed", err);
      }
    };

    void (async () => {
      try {
        await requestAndroidNotificationPermission();
      } catch {
        // User can still grant permission later from Settings.
      }
      if (!cancelled) {
        await pushSync();
      }
    })();

    const unsubToken = api.onTokenChange?.((nextToken) => {
      if (nextToken && !cancelled) {
        void pushSync(nextToken);
      }
    });

    return () => {
      cancelled = true;
      unsubToken?.();
    };
  }, [userId, workspaceId, workspaceSlug]);
}
