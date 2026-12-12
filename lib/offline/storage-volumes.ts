import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { createListeners } from "@/lib/listeners";
import StorageVolumes, { type StorageVolume } from "@/modules/storage-volumes";

/**
 * The SD cards offline saves can go to, as Android has them mounted now. On
 * iOS there are none.
 */

export type { StorageVolume } from "@/modules/storage-volumes";

let volumes: readonly StorageVolume[] = [];
let listening = false;
const listeners = createListeners();

function read(): readonly StorageVolume[] {
  try {
    return StorageVolumes?.listRemovable() ?? [];
  } catch {
    return [];
  }
}

function sameVolumes(
  a: readonly StorageVolume[],
  b: readonly StorageVolume[],
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (volume, index) =>
        volume.id === b[index].id &&
        volume.uri === b[index].uri &&
        volume.label === b[index].label,
    )
  );
}

/**
 * Looks again without waiting to be told, as when a write to a card fails:
 * Android can report the failure before the card's removal.
 */
export function refreshVolumes(): void {
  if (!listening) return;
  refresh();
}

function refresh(): void {
  const next = read();
  if (sameVolumes(next, volumes)) return;
  volumes = next;
  listeners.emit();
}

function listen(): void {
  if (listening || !StorageVolumes) return;
  listening = true;
  volumes = read();
  StorageVolumes.addListener("onChange", refresh);
  // Android tells only a running Pocket, so coming back looks again.
  AppState.addEventListener("change", (state) => {
    if (state === "active") refresh();
  });
}

export function mountedVolumes(): readonly StorageVolume[] {
  listen();
  return volumes;
}

/** Hear a card inserted, ejected or removed. Returns unsubscribe. */
export function onVolumesChange(listener: () => void): () => void {
  listen();
  return listeners.add(listener);
}

export function useMountedVolumes(): readonly StorageVolume[] {
  return useSyncExternalStore(onVolumesChange, mountedVolumes, mountedVolumes);
}
