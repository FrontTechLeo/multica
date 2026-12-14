import type { User } from "@multica/core/types";
import { api, ApiError } from "@/data/api";
import { useAuthStore } from "@/data/auth-store";
import { UserSchema } from "@/data/schemas";
import { setToken } from "@/data/secure-storage";
import { invalidateSessionEpoch } from "@/data/session-epoch";
import { createRequestId } from "@/lib/request-id";

const VERIFY_TIMEOUT_MS = 15_000;

/**
 * Verify a Personal Access Token (or bearer token) directly against `/api/me`
 * without invoking `ApiClient`'s global `onUnauthorized` redirect, then persist
 * it to SecureStore and publish the signed-in user to `useAuthStore`.
 */
export async function loginWithPat(rawToken: string, isZh = true): Promise<User> {
  const token = rawToken.trim();
  if (!token) {
    throw new Error(
      isZh
        ? "请输入个人访问令牌 (PAT)。"
        : "Please enter a Personal Access Token (PAT).",
    );
  }

  const baseUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  if (!baseUrl) {
    throw new Error("EXPO_PUBLIC_API_URL is not set");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`PAT verification timed out after ${VERIFY_TIMEOUT_MS}ms`));
  }, VERIFY_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/me`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Platform": "mobile",
        "X-Client-OS": "ios",
        "X-Client-Version": "0.1.0",
        "X-Request-ID": createRequestId(),
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiError(
        isZh
          ? "连接服务端超时，请检查网络或服务器地址。"
          : "Connection timed out while verifying token.",
        0,
      );
    }
    throw new ApiError(
      isZh
        ? "无法连接服务端，请检查网络后重试。"
        : "Can't reach the server. Check your connection and retry.",
      0,
    );
  }
  clearTimeout(timeoutId);

  if (!res.ok) {
    if (res.status === 401) {
      throw new ApiError(
        isZh
          ? "Token 无效或已过期，请确认是否完整复制。"
          : "Token is invalid or expired. Check and try again.",
        401,
      );
    }
    if (res.status === 403) {
      throw new ApiError(
        isZh
          ? "当前 Token 权限不足，请在网页端生成具备 full 权限的 PAT。"
          : "This token lacks full access permissions. Create a full-scope PAT.",
        403,
      );
    }
    throw new ApiError(
      isZh
        ? `验证失败（服务端返回 ${res.status}），请稍后重试。`
        : `Verification failed (${res.status}). Please retry.`,
      res.status,
    );
  }

  const json: unknown = await res.json();
  const parsed = UserSchema.safeParse(json);
  if (!parsed.success) {
    throw new ApiError(
      isZh
        ? "服务端返回的用户信息格式异常。"
        : "Unexpected user payload from server.",
      res.status,
      json,
    );
  }

  const user = parsed.data;
  invalidateSessionEpoch();
  await setToken(token);
  api.setToken(token);
  useAuthStore.setState({ user });
  return user;
}
