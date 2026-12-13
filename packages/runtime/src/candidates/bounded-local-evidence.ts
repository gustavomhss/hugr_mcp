// Shared by explicitly selected local evidence candidates; no network or writes.
import { constants } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";

export const MAX_FILE_BYTES = 16 * 1024 * 1024;
export type FileRead = { state: "observed"; bytes: Buffer } | { state: "unavailable" | "invalid" | "too_large" };
export async function readBounded(path: string, signal: AbortSignal): Promise<FileRead> {
  signal.throwIfAborted();
  let handle: FileHandle | undefined;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const before = await handle.stat();
    if (!before.isFile() || before.size === 0) return { state: "invalid" };
    if (before.size > MAX_FILE_BYTES) return { state: "too_large" };
    const bytes = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      signal.throwIfAborted();
      const { bytesRead } = await handle.read(bytes, offset, Math.min(64 * 1024, bytes.length - offset), offset);
      if (!bytesRead) return { state: "invalid" };
      offset += bytesRead;
    }
    const probe = await handle.read(Buffer.alloc(1), 0, 1, offset);
    const after = await handle.stat();
    signal.throwIfAborted();
    if (probe.bytesRead || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs)
      return { state: "invalid" };
    return { state: "observed", bytes };
  } catch {
    signal.throwIfAborted();
    return { state: "unavailable" };
  } finally {
    await handle?.close();
  }
}

