const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

import { Platform } from "react-native";
import { renderHook } from "@testing-library/react-native";
import { useDeviceName } from "@/hooks/use-device-name";
import { IS_IOS } from "@/constants/platform";

async function nameAt(width: number, height: number) {
  Object.assign(mockWindow, { width, height });
  const { result } = await renderHook(() => useDeviceName());
  return result.current;
}

(IS_IOS ? it : it.skip)("names an iPhone and an iPad", async () => {
  expect(await nameAt(390, 844)).toBe("iPhone");
  jest
    .spyOn(Platform as { isPad: boolean }, "isPad", "get")
    .mockReturnValue(true);
  expect(await nameAt(820, 1180)).toBe("iPad");
});

(IS_IOS ? it.skip : it)(
  "tells a phone from a tablet, either way up",
  async () => {
    expect(await nameAt(412, 915)).toBe("phone");
    expect(await nameAt(915, 412)).toBe("phone");
    expect(await nameAt(1280, 800)).toBe("tablet");
  },
);
