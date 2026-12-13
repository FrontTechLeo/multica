// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  os: "android" as "android" | "ios",
  version: 33 as number | string,
  checkPerm: vi.fn(async () => false),
  requestPerm: vi.fn(async () => "granted"),
  nativeMod: {
    startOrUpdate: vi.fn(async () => true),
    setEnabled: vi.fn(async () => true),
    stopService: vi.fn(async () => true),
    getStatus: vi.fn(async () => ({
      running: true,
      connected: true,
      enabled: true,
      hasNotificationPermission: true,
    })),
    sendTestNotification: vi.fn(async () => true),
    openNotificationSettings: vi.fn(async () => true),
  },
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return state.os;
    },
    get Version() {
      return state.version;
    },
  },
  NativeModules: {
    get MulticaPush() {
      return state.nativeMod;
    },
  },
  PermissionsAndroid: {
    PERMISSIONS: {
      POST_NOTIFICATIONS: "android.permission.POST_NOTIFICATIONS",
    },
    RESULTS: {
      GRANTED: "granted",
      DENIED: "denied",
    },
    check: state.checkPerm,
    request: state.requestPerm,
  },
}));

import {
  getAndroidPushStatus,
  requestAndroidNotificationPermission,
  sendAndroidTestNotification,
  setAndroidPushEnabled,
  stopAndroidPushService,
  syncAndroidPushService,
} from "./android-push";

describe("android-push bridge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.os = "android";
    state.version = 33;
  });

  it("returns safe no-ops on iOS", async () => {
    state.os = "ios";
    expect(await requestAndroidNotificationPermission()).toBe(false);
    expect(
      await syncAndroidPushService({
        wsUrl: "wss://api.multica.ai/ws",
        apiUrl: "https://api.multica.ai",
        token: "tok",
        workspaceSlug: "game-tool",
        workspaceId: "ws-1",
        userId: "u-1",
      }),
    ).toBe(false);
    expect(await getAndroidPushStatus()).toEqual({
      running: false,
      connected: false,
      enabled: false,
      hasNotificationPermission: false,
    });
    expect(state.nativeMod.startOrUpdate).not.toHaveBeenCalled();
  });

  it("skips POST_NOTIFICATIONS runtime request on Android < 13", async () => {
    state.version = 31;
    expect(await requestAndroidNotificationPermission()).toBe(true);
    expect(state.checkPerm).not.toHaveBeenCalled();
    expect(state.requestPerm).not.toHaveBeenCalled();
  });

  it("requests POST_NOTIFICATIONS on Android >= 13 when missing", async () => {
    state.version = 34;
    state.checkPerm.mockResolvedValueOnce(false);
    state.requestPerm.mockResolvedValueOnce("granted");
    expect(await requestAndroidNotificationPermission()).toBe(true);
    expect(state.requestPerm).toHaveBeenCalledWith(
      "android.permission.POST_NOTIFICATIONS",
    );
  });

  it("delegates lifecycle and test alert calls to MulticaPush native module", async () => {
    await syncAndroidPushService({
      wsUrl: "wss://api.multica.ai/ws",
      apiUrl: "https://api.multica.ai",
      token: "tok",
      workspaceSlug: "game-tool",
      workspaceId: "ws-1",
      userId: "u-1",
    });
    expect(state.nativeMod.startOrUpdate).toHaveBeenCalledTimes(1);

    await setAndroidPushEnabled(false);
    expect(state.nativeMod.setEnabled).toHaveBeenCalledWith(false);

    await sendAndroidTestNotification("Title", "Body", "/game-tool/(tabs)/inbox");
    expect(state.nativeMod.sendTestNotification).toHaveBeenCalledWith(
      "Title",
      "Body",
      "/game-tool/(tabs)/inbox",
    );

    await stopAndroidPushService();
    expect(state.nativeMod.stopService).toHaveBeenCalledTimes(1);
  });
});
