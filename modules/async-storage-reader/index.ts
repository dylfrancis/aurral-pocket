import { requireOptionalNativeModule } from "expo-modules-core";

export type AsyncStorageReaderModule = {
  /** The value AsyncStorage keeps under `key`, or null when there's none. */
  readAsync(key: string): Promise<string | null>;
};

/** Android only. Null on iOS, the web and Expo Go. */
const AsyncStorageReader =
  requireOptionalNativeModule<AsyncStorageReaderModule>("AsyncStorageReader");

export default AsyncStorageReader;
