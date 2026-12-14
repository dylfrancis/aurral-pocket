import { Stack, useRouter } from "expo-router";
import { IS_IOS } from "@/constants/platform";
import { drawable } from "@/constants/icons";

/**
 * Cancel in the back button's place, opposite Save: a word on iOS, and
 * Material's close icon on Android. The screen hides its back button.
 */
export function CancelToolbar() {
  const router = useRouter();
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button
        icon={IS_IOS ? undefined : drawable("close")}
        accessibilityLabel="Cancel"
        onPress={() => router.back()}
      >
        Cancel
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}
