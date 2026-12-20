// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "./api";
import { isStorageLimitReached } from "@/lib/upload-error";

// api.ts refuses to load without a base URL; set it before the import runs.
vi.hoisted(() => {
  process.env.EXPO_PUBLIC_API_URL = "https://api.example.test";
});

// The real store pulls in expo-secure-store; the client only needs the slug.
vi.mock("@/data/workspace-store", () => ({ getCurrentSlug: () => null }));

describe("api.listAgents", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [undefined, "/api/agents"],
    [{ includeArchived: false }, "/api/agents"],
    [{ includeArchived: true }, "/api/agents?include_archived=true"],
  ])("with %j requests %s", async (opts, path) => {
    const fetchMock = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", fetchMock);
    await expect(api.listAgents(opts)).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`https://api.example.test${path}`, expect.any(Object));
  });
});

// The server leaves guests out of the member list unless the caller declares
// it can render them; useIsGuest reads the caller's own row from that list.
describe("api.listMembers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("advertises the guest capability", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json([]));
    vi.stubGlobal("fetch", fetchMock);
    await api.listMembers("ws-1");
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers["X-Client-Capabilities"]).toBe("workspace-guests-v1");
  });
});

describe("api.deleteComment", () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));

  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // #8296: servers that keep a deleted comment's replies also route
  // /keep-replies; older servers do not, so a keep-replies delete that reaches
  // one fails instead of deleting the replies too.
  it.each([
    [{ keepReplies: true }, "https://api.example.test/api/comments/comment-1/keep-replies"],
    [{ keepReplies: false }, "https://api.example.test/api/comments/comment-1"],
    [undefined, "https://api.example.test/api/comments/comment-1"],
  ])("with %j sends DELETE %s", async (opts, url) => {
    await api.deleteComment("comment-1", opts);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({ method: "DELETE" }));
  });
});


describe("api.listIssues requester compatibility", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([false, true])("checks server support before returning Created rows (supported=%s)", async (supported) => {
    const fetchMock = vi.fn(async (_url: string) => Response.json({ issues: [], total: 0, ...(supported ? { created_by_user_id: "me" } : {}) }));
    vi.stubGlobal("fetch", fetchMock);
    await api.listIssues({ created_by_user_id: "me" });
    expect(fetchMock).toHaveBeenCalledTimes(supported ? 1 : 2);
    if (!supported) expect(String(fetchMock.mock.calls[1]?.[0])).toContain("creator_id=me");
  });
});

describe("api.sendChatMessage steering", () => {
  const accepted = {
    message_id: "message-1",
    task_id: "task-1",
    created_at: "2026-11-16T00:00:00Z",
  };

  afterEach(() => vi.unstubAllGlobals());

  // The server decides whether a send can join the running reply; the client
  // only states intent. Default sends ask to steer, the explicit queue does not.
  it.each([
    [undefined, true],
    [{ attachmentIds: ["attachment-1"] }, true],
    [{ queue: false }, true],
    [{ queue: true }, false],
  ])("with %j sends steer=%s", async (opts, steer) => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json(accepted, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await api.sendChatMessage("session-1", "use the new path", opts);

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.steer).toBe(steer);
    expect(body.content).toBe("use the new path");
  });
});

// RN's FormData takes `{ uri, name, type }` file parts; Node's does not, so
// stand in with the same minimal shape the native body serialises.
class FormDataStub {
  parts: [string, unknown][] = [];
  append(name: string, value: unknown) {
    this.parts.push([name, value]);
  }
}

interface UploadRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

// Records what `uploadFile` hands to React Native's XMLHttpRequest, then
// answers each request with the given status + body.
function stubUploadXHR(status: number, responseBody: string): UploadRequest[] {
  const requests: UploadRequest[] = [];
  vi.stubGlobal(
    "XMLHttpRequest",
    class {
      status = 0;
      responseText = "";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private request?: UploadRequest;

      open(method: string, url: string) {
        this.request = { method, url, headers: {}, body: undefined };
        requests.push(this.request);
      }

      setRequestHeader(name: string, value: string) {
        if (this.request) this.request.headers[name] = value;
      }

      send(payload: unknown) {
        if (!this.request) return;
        this.request.body = payload;
        this.status = status;
        this.responseText = responseBody;
        this.onload?.();
      }
    },
  );
  return requests;
}

describe("api.uploadFile", () => {
  const asset = {
    uri: "file:///cache/ImagePicker/shot.png",
    name: "shot.png",
    type: "image/png",
  };
  const attachment = {
    id: "attachment-1",
    filename: "shot.png",
    url: "mc://file/attachment-1",
  };

  beforeEach(() => {
    vi.stubGlobal("FormData", FormDataStub);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    api.setToken(null);
    api.setOptions({ onUnauthorized: undefined });
  });

  // Expo SDK 57 installs expo/fetch as the global fetch, and its FormData
  // conversion rejects React Native's `{ uri, name, type }` file parts. The
  // upload goes through XMLHttpRequest so the native body streams the file.
  it("streams the file part through XMLHttpRequest, not the global fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    api.setToken("token-1");
    const requests = stubUploadXHR(200, JSON.stringify(attachment));

    await expect(
      api.uploadFile(asset, { issueId: "issue-1" }),
    ).resolves.toMatchObject({ id: "attachment-1" });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      method: "POST",
      url: "https://api.example.test/api/upload-file",
    });
    expect(requests[0]?.headers["Authorization"]).toBe("Bearer token-1");
    expect(requests[0]?.headers["Content-Type"]).toBeUndefined();
    expect(requests[0]?.body).toMatchObject({
      parts: [
        ["file", asset],
        ["issue_id", "issue-1"],
      ],
    });
  });

  // MUL-9489: a full workspace refuses the upload with a machine-readable
  // code, which the composer turns into a localized message.
  it("keeps the storage-limit refusal readable", async () => {
    stubUploadXHR(
      403,
      JSON.stringify({ code: "storage_limit_reached", message: "Storage limit reached" }),
    );

    const error = await api.uploadFile(asset).catch((err: unknown) => err);

    expect(isStorageLimitReached(error)).toBe(true);
  });

  // The server's writeError uses `error`, not `message`; the chip's failed
  // state must not collapse this to "Upload failed: 400".
  it("surfaces the server's error sentence", async () => {
    stubUploadXHR(400, JSON.stringify({ error: "invalid issue_id" }));

    await expect(api.uploadFile(asset)).rejects.toMatchObject({
      status: 400,
      message: "invalid issue_id",
    });
  });

  it("signs out when the token is rejected", async () => {
    const onUnauthorized = vi.fn();
    api.setOptions({ onUnauthorized });
    stubUploadXHR(401, JSON.stringify({ message: "unauthorized" }));

    await expect(api.uploadFile(asset)).rejects.toMatchObject({
      status: 401,
      message: "unauthorized",
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
