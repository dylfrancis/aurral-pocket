import { fetch } from "expo/fetch";
import { setBaseUrl, setCustomHeaders } from "@/lib/api/client";
import { fetchStreamBytes } from "@/lib/api/stream-bytes";

const mockFetch = jest.mocked(fetch);
const STREAM = "https://music.example/api/library/stream/12/77?token=token-1";
const cancel = jest.fn(async () => {});

function response(status: number, headers: Record<string, string> = {}): any {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    body: { cancel },
  };
}

beforeEach(() => {
  mockFetch.mockReset();
  cancel.mockClear();
  setBaseUrl("https://music.example");
  setCustomHeaders({ "CF-Access-Client-Id": "proxy-id" });
});

describe("fetchStreamBytes", () => {
  it("asks for one part, and reads the file's size and date with it", async () => {
    const { signal } = new AbortController();
    mockFetch.mockResolvedValueOnce(
      response(206, {
        "content-range": "bytes 10-12/400",
        "last-modified": "Fri, 18 Dec 2026 10:00:00 GMT",
      }),
    );

    await expect(fetchStreamBytes(STREAM, 10, 13, signal)).resolves.toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      totalBytes: 400,
      lastModified: Date.UTC(2026, 11, 18, 10),
    });
    expect(mockFetch).toHaveBeenCalledWith(STREAM, {
      headers: { "CF-Access-Client-Id": "proxy-id", Range: "bytes=10-12" },
      redirect: "error",
      signal,
    });
  });

  it("dates a file the server doesn't date at 0", async () => {
    mockFetch.mockResolvedValueOnce(
      response(206, { "content-range": "bytes 0-2/400" }),
    );
    const { signal } = new AbortController();
    const part = await fetchStreamBytes(STREAM, 0, 3, signal);
    expect(part?.lastModified).toBe(0);
  });

  it("leaves a whole file unread, and throws the status of a refusal", async () => {
    const { signal } = new AbortController();
    mockFetch.mockResolvedValueOnce(response(200));
    await expect(fetchStreamBytes(STREAM, 0, 3, signal)).resolves.toBeNull();
    mockFetch.mockResolvedValueOnce(response(401));
    await expect(fetchStreamBytes(STREAM, 0, 3, signal)).rejects.toThrow(
      "HTTP 401",
    );
    expect(cancel).toHaveBeenCalledTimes(2);
  });
});
