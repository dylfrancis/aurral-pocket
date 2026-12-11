/**
 * A stand-in for the storage-volumes module: the SD cards Android has
 * mounted. As on a phone, a card stays in across a restart, until
 * `resetFakeStorageVolumes()`. Inserting or removing one tells the latest run.
 */
import type {
  StorageVolume,
  StorageVolumesModule,
} from "@/modules/storage-volumes";

export type FakeStorageVolumes = StorageVolumesModule & {
  insert: (volume: StorageVolume) => void;
  remove: (id: string) => void;
  /** Takes a card out before Android says so, as a write to it fails first. */
  removeUnheard: (id: string) => void;
};

type VolumesState = { volumes: StorageVolume[]; emit: () => void };

const globals = globalThis as { fakeStorageVolumes?: VolumesState };

function volumesState(): VolumesState {
  globals.fakeStorageVolumes ??= { volumes: [], emit: () => {} };
  return globals.fakeStorageVolumes;
}

export function resetFakeStorageVolumes(): void {
  delete globals.fakeStorageVolumes;
}

export function createFakeStorageVolumes(): FakeStorageVolumes {
  const listeners = new Set<() => void>();
  volumesState().emit = () => listeners.forEach((listener) => listener());
  return {
    listRemovable: () => [...volumesState().volumes],
    addListener(_event, listener) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    insert(volume) {
      const state = volumesState();
      state.volumes = [...state.volumes, volume];
      state.emit();
    },
    remove(id) {
      const state = volumesState();
      state.volumes = state.volumes.filter((volume) => volume.id !== id);
      state.emit();
    },
    removeUnheard(id) {
      const state = volumesState();
      state.volumes = state.volumes.filter((volume) => volume.id !== id);
    },
  };
}
