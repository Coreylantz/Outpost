// Bound each page, including decoded response bytes.
const maxBytes = 2_000_000;
export const unavailable = "Search unavailable";

async function readBody(response: Response) {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new Error(unavailable);
  }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw new Error(unavailable);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readPage(response: Response) {
  return JSON.parse((await readBody(response)).toString()) as Record<string, unknown>;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
