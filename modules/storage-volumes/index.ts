import {
  requireOptionalNativeModule,
  type EventSubscription,
} from "expo-modules-core";

/** An SD card, or another removable volume, mounted for writing. */
export type StorageVolume = {
  /** The card's own id, the same each time it's inserted. */
  id: string;
  /** As the system names it, such as "SanDisk SD card". */
  label: string;
  /** The file URI of Pocket's folder on it. */
  uri: string;
};

export type StorageVolumesModule = {
  listRemovable(): StorageVolume[];
  /** A card was inserted, ejected or removed. List them again to see which. */
  addListener(event: "onChange", listener: () => void): EventSubscription;
};

/** Android only. Null on iOS, the web and Expo Go. */
const StorageVolumes =
  requireOptionalNativeModule<StorageVolumesModule>("StorageVolumes");

export default StorageVolumes;
