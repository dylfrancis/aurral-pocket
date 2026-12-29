import { fetch } from "expo/fetch";
import { customHeadersFor } from "@/lib/api/client";

/**
 * Part of a track's stream, from one byte up to another, with the whole file's
 * size and when the server last changed it. Null when the server doesn't send
 * just that part. Throws "HTTP <status>" when it refuses.
 */
export async function fetchStreamBytes(
  url: string,
  from: number,
  to: number,
  signal: AbortSignal,
): Promise<{
  bytes: Uint8Array;
  totalBytes: number;
  lastModified: number;
} | null> {
  const response = await fetch(url, {
    headers: { ...customHeadersFor(url), Range: `bytes=${from}-${to - 1}` },
    // Another host mustn't get the proxy headers.
    redirect: "error",
    signal,
  });
  const range = /^bytes (\d+)-\d+\/(\d+)$/.exec(
    response.headers.get("content-range") ?? "",
  );
  if (response.status !== 206 || !range || Number(range[1]) !== from) {
    // Not read: a server without ranges sends the whole file here.
    await response.body?.cancel().catch(() => {});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return null;
  }
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    totalBytes: Number(range[2]),
    // 0 when it doesn't say, which the player takes for a file that may have
    // changed since.
    lastModified: Date.parse(response.headers.get("last-modified") ?? "") || 0,
  };
}
