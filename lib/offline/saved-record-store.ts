import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, Paths } from "expo-file-system";
import { scopedName } from "@/lib/account-scope";
import AsyncStorageReader from "@/modules/async-storage-reader";

/**
 * Where each server's saves record is kept: a file beside its saves. A write
 * goes to a copy first, which then takes the record's place, so a stop midway
 * leaves a whole record either way.
 *
 * Records used to be kept in AsyncStorage, which on Android reads back no
 * value over 2 MB and holds 6 MB in all. A record still there moves at its
 * server's next open.
 */

const RECORD_NAME = "saved-offline";
const LEGACY_KEY = "saved_offline";

/** Servers whose record was read from AsyncStorage and is still there. */
const unmoved = new Set<string>();

function recordFile(serverId: string): File {
  return new File(Paths.document, `${scopedName(RECORD_NAME, serverId)}.json`);
}

/** The copy a write makes before it replaces the record. */
function copyFile(serverId: string): File {
  return new File(
    Paths.document,
    `${scopedName(RECORD_NAME, serverId)}.json.next`,
  );
}

function legacyKey(serverId: string): string {
  return scopedName(LEGACY_KEY, serverId);
}

/**
 * The server's record, or null when it has none. Throws when it has one that
 * can't be read now, which must not be taken for none.
 */
export async function readSavedRecord(
  serverId: string,
): Promise<string | null> {
  // A write that stopped after its copy was whole may have left no record.
  // One that stopped sooner left part of a copy, and the record before it.
  const copy = copyFile(serverId);
  if (copy.exists) {
    const raw = await copy.text().catch(() => null);
    if (raw !== null && isJson(raw)) return raw;
  }
  const record = recordFile(serverId);
  if (record.exists) return record.text();
  const raw = await readLegacyRecord(legacyKey(serverId));
  if (raw !== null) unmoved.add(serverId);
  return raw;
}

export async function writeSavedRecord(
  serverId: string,
  raw: string,
): Promise<void> {
  const copy = copyFile(serverId);
  await copy.write(raw);
  await copy.move(recordFile(serverId), { overwrite: true });
  if (!unmoved.delete(serverId)) return;
  try {
    await AsyncStorage.removeItem(legacyKey(serverId));
  } catch {
    unmoved.add(serverId);
  }
}

/** Whether a server has a saves record. Null when that can't be told. */
export async function hasSavedRecord(
  serverId: string,
): Promise<boolean | null> {
  try {
    if (recordFile(serverId).exists || copyFile(serverId).exists) return true;
    // By key alone: a value AsyncStorage can't read back is still there.
    const keys = await AsyncStorage.getAllKeys();
    return keys.includes(legacyKey(serverId));
  } catch {
    return null;
  }
}

export async function deleteSavedRecord(serverId: string): Promise<void> {
  for (const file of [recordFile(serverId), copyFile(serverId)]) {
    try {
      if (file.exists) file.delete();
    } catch {}
  }
  unmoved.delete(serverId);
  try {
    await AsyncStorage.removeItem(legacyKey(serverId));
  } catch {}
}

async function readLegacyRecord(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch (error) {
    // Android's AsyncStorage reads back no value over 2 MB.
    if (!AsyncStorageReader) throw error;
    return AsyncStorageReader.readAsync(key);
  }
}

/** A copy cut short is never whole JSON, since the record is an object. */
function isJson(raw: string): boolean {
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}
