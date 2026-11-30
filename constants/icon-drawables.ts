import type { ImageSourcePropType } from "react-native";
import type { IconKey } from "@/constants/icons";

// iOS menus take SF Symbol names, so only Android ships the drawables.
export const ANDROID_DRAWABLES = {} as Record<IconKey, ImageSourcePropType>;
