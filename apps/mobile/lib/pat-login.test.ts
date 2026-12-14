// @vitest-environment node
import type { User } from "@multica/core/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiSetToken: vi.fn(),
  storeSetToken: vi.fn(async () => {}),
  invalidateSessionEpoch: vi.fn(),
  authSetState: vi.fn(),
}));

vi.mock("@/data/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      public readonly status: number,
      public readonly body?: unknown,
    ) {
      super(message);
      this.name = "ApiError";
    }
  },
  api: { setToken: mocks.apiSetToken },
}));
vi.mock("@/data/secure-storage", () => ({
  setToken: mocks.storeSetToken,
}));
vi.mock("@/data/session-epoch", () => ({
  invalidateSessionEpoch: mocks.invalidateSessionEpoch,
}));
vi.mock("@/data/auth-store", () => ({
  useAuthStore: { setState: mocks.authSetState },
}));

import {
  getPatServerDisplayHost,
  getPatSettingsUrl,
  isPatLoginEnabled,
  isPatToken,
} from "./pat-token";
import { loginWithPat } from "./pat-login";

const sampleUser: User = {
  id: "user-1",
  name: "Alice",
  email: "alice@huya.com",
  avatar_url: null,
  onboarded_at: "2026-01-01T00:00:00Z",
  onboarding_questionnaire: {},
  language: "zh-Hans",
  profile_description: "",
  timezone: "Asia/Shanghai",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("PAT token helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("EXPO_PUBLIC_API_URL", "https://multica-api.huya.info");
    vi.stubEnv("EXPO_PUBLIC_WEB_URL", "https://multica.huya.info/");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("detects feature flag, PAT prefix, and server display URLs", () => {
    vi.stubEnv("EXPO_PUBLIC_ALLOW_TOKEN_LOGIN", undefined);
    expect(isPatLoginEnabled()).toBe(false);

    vi.stubEnv("EXPO_PUBLIC_ALLOW_TOKEN_LOGIN", "1");
    expect(isPatLoginEnabled()).toBe(true);

    vi.stubEnv("EXPO_PUBLIC_ALLOW_TOKEN_LOGIN", "true");
    expect(isPatLoginEnabled()).toBe(true);

    expect(isPatToken("mul_abc123")).toBe(true);
    expect(isPatToken("  mul_abc123 ")).toBe(true);
    expect(isPatToken("eyJhbGciOi")).toBe(false);
    expect(isPatToken(null)).toBe(false);

    expect(getPatServerDisplayHost()).toBe("multica.huya.info");
    expect(getPatSettingsUrl()).toBe("https://multica.huya.info/settings");
  });

  it("verifies PAT against /api/me, persists token, and updates auth store", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(sampleUser), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const user = await loginWithPat("  mul_valid_pat_123  ", false);
    expect(user).toEqual(sampleUser);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://multica-api.huya.info/api/me",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer mul_valid_pat_123",
        }),
      }),
    );
    expect(mocks.invalidateSessionEpoch).toHaveBeenCalledTimes(1);
    expect(mocks.storeSetToken).toHaveBeenCalledWith("mul_valid_pat_123");
    expect(mocks.apiSetToken).toHaveBeenCalledWith("mul_valid_pat_123");
    expect(mocks.authSetState).toHaveBeenCalledWith({ user: sampleUser });
  });

  it("surfaces 401 and 403 errors without touching stored credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 })),
    );
    await expect(loginWithPat("mul_bad", false)).rejects.toThrow(/invalid or expired/i);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 403 })),
    );
    await expect(loginWithPat("mul_mcp_only", false)).rejects.toThrow(/full-scope PAT/i);

    expect(mocks.storeSetToken).not.toHaveBeenCalled();
    expect(mocks.apiSetToken).not.toHaveBeenCalled();
    expect(mocks.authSetState).not.toHaveBeenCalled();
  });
});
