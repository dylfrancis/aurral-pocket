jest.mock("@expo/ui", () => require("@/test-support/expo-ui"));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(),
  impactAsync: jest.fn(),
  NotificationFeedbackType: { Success: "success", Error: "error" },
  ImpactFeedbackStyle: { Heavy: "heavy" },
}));

const CERTIFICATE = {
  id: "ab12",
  name: "Ada's iPhone",
  expiresAt: Date.UTC(2099, 5, 1),
};

const mockAuth = {
  serverUrl: "https://aurral.example.com",
  tailscale: null as { controlURL?: string } | null,
  clientCertificate: null as typeof CERTIFICATE | null,
  customHeaders: { "CF-Access-Client-Id": "client-id" } as Record<
    string,
    string
  >,
};
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => mockAuth,
}));

let mockTailscaleStatus: Record<string, unknown> = { state: "Off" };
const mockOpenSignIn = jest.fn(() => Promise.resolve());
jest.mock("@/lib/tailscale", () => ({
  useTailscaleStatus: () => mockTailscaleStatus,
  openTailscaleSignIn: () => mockOpenSignIn(),
}));

const mockRejoin = jest.fn();
jest.mock("@/hooks/auth/use-rejoin-tailnet", () => ({
  useRejoinTailnet: () => ({ mutate: mockRejoin, isPending: false }),
}));

const mockSave = jest.fn();
jest.mock("@/hooks/auth/use-save-custom-headers", () => ({
  useSaveCustomHeaders: () => ({ mutate: mockSave, isPending: false }),
}));

const mockSaveCertificate = jest.fn();
jest.mock("@/hooks/auth/use-save-client-certificate", () => ({
  useSaveClientCertificate: () => ({
    mutate: mockSaveCertificate,
    isPending: false,
  }),
}));

const mockPickCertificate = jest.fn();
jest.mock("@/lib/client-certificates", () => ({
  areClientCertificatesAvailable: true,
  pickClientCertificate: (serverUrl: string) => mockPickCertificate(serverUrl),
}));

const mockScan = jest.fn();
jest.mock("@/hooks/library/use-library-scan", () => ({
  useLibraryScan: () => ({ scan: mockScan, isScanning: false }),
}));

// The native menu renders nothing under Jest, so it stands in as a button per
// action.
jest.mock("@/components/settings/SettingsActionMenu", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  return {
    SettingsActionMenu: ({ actions }: any) =>
      React.createElement(
        View,
        null,
        actions.map((action: any) =>
          React.createElement(
            Pressable,
            { key: action.key, onPress: action.onPress },
            React.createElement(Text, null, action.label),
          ),
        ),
      ),
  };
});

import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import { ServerScreen } from "@/components/settings/ServerScreen";
import {
  castLocalAddress,
  setCastLocalAddress,
} from "@/lib/cast-local-address";
import { setPlaybackSettings } from "@/lib/player/playback-settings";

function pressAlertButton(text: string) {
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2] as
    AlertButton[] | undefined;
  buttons?.find((button) => button.text === text)?.onPress?.();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.tailscale = null;
  mockAuth.clientCertificate = null;
  mockTailscaleStatus = { state: "Off" };
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

describe("ServerScreen", () => {
  describe("for a server reached through Tailscale", () => {
    beforeEach(() => {
      mockAuth.tailscale = {};
    });

    it("shows the node's status and tailnet address", async () => {
      mockTailscaleStatus = {
        state: "Running",
        tailnetIPs: ["100.64.0.7", "fd7a:115c:a1e0::7"],
      };
      const utils = await render(<ServerScreen />);

      expect(utils.getByText("Connected")).toBeTruthy();
      expect(utils.getByText("100.64.0.7")).toBeTruthy();
      expect(utils.queryByText("Sign In to Tailscale")).toBeNull();
    });

    it("signs the node in again when Tailscale asks", async () => {
      mockTailscaleStatus = {
        state: "NeedsLogin",
        loginURL: "https://login.tailscale.com/a/1",
      };
      const utils = await render(<ServerScreen />);

      expect(utils.getByText("Needs Sign-In")).toBeTruthy();
      await fireEvent.press(utils.getByText("Sign In to Tailscale"));
      expect(mockOpenSignIn).toHaveBeenCalled();
    });

    // An expired key leaves the node with no page until it asks for one.
    it("offers sign-in before Tailscale has sent a page", async () => {
      mockTailscaleStatus = { state: "NeedsLogin" };
      const utils = await render(<ServerScreen />);

      await fireEvent.press(utils.getByText("Sign In to Tailscale"));
      expect(mockOpenSignIn).toHaveBeenCalled();
    });

    it("joins the tailnet again with a new auth key", async () => {
      mockTailscaleStatus = { state: "NeedsLogin" };
      const utils = await render(<ServerScreen />);

      await fireEvent.press(utils.getByText("Use a New Auth Key"));
      await fireEvent.changeText(
        utils.getByPlaceholderText("Auth key"),
        " tskey-auth-2 ",
      );
      await fireEvent.press(utils.getByText("Join Tailnet"));

      expect(mockRejoin).toHaveBeenCalledWith(
        "tskey-auth-2",
        expect.anything(),
      );
    });
  });

  it("shows no Tailscale section for a server reached directly", async () => {
    const utils = await render(<ServerScreen />);
    expect(utils.queryByText("Tailscale")).toBeNull();
    expect(utils.queryByText("Status")).toBeNull();
  });

  it("adds a header to the saved ones without showing their values", async () => {
    const utils = await render(<ServerScreen />);
    expect(utils.queryByText("client-id")).toBeNull();

    await fireEvent.press(utils.getByText("Add Header"));
    await fireEvent.changeText(
      utils.getByPlaceholderText("Header name"),
      " CF-Access-Client-Secret ",
    );
    await fireEvent.changeText(utils.getByPlaceholderText("Value"), " s3cret ");
    await fireEvent.press(utils.getByText("Save Header"));

    expect(mockSave).toHaveBeenCalledWith(
      {
        "CF-Access-Client-Id": "client-id",
        "CF-Access-Client-Secret": "s3cret",
      },
      expect.anything(),
    );
  });

  it("won't add a header pocket sets itself", async () => {
    const utils = await render(<ServerScreen />);

    await fireEvent.press(utils.getByText("Add Header"));
    await fireEvent.changeText(
      utils.getByPlaceholderText("Header name"),
      "Authorization",
    );
    await fireEvent.changeText(utils.getByPlaceholderText("Value"), "x");
    await fireEvent.press(utils.getByText("Save Header"));

    expect(
      utils.getByText("Aurral Pocket sets Authorization itself."),
    ).toBeTruthy();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("removes a header after asking", async () => {
    const utils = await render(<ServerScreen />);

    await fireEvent.press(utils.getByText("CF-Access-Client-Id"));
    pressAlertButton("Remove");

    expect(mockSave).toHaveBeenCalledWith({}, expect.anything());
  });

  describe("a client certificate", () => {
    it("is checked with the server before it's kept", async () => {
      mockPickCertificate.mockResolvedValue(CERTIFICATE);
      const utils = await render(<ServerScreen />);

      await fireEvent.press(utils.getByText(/^(Import|Choose) Certificate$/));

      expect(mockPickCertificate).toHaveBeenCalledWith(
        "https://aurral.example.com",
      );
      expect(mockSaveCertificate).toHaveBeenCalledWith(
        CERTIFICATE,
        expect.anything(),
      );
    });

    it("is removed after asking", async () => {
      mockAuth.clientCertificate = CERTIFICATE;
      const utils = await render(<ServerScreen />);
      expect(utils.getByText("Ada's iPhone")).toBeTruthy();

      await fireEvent.press(utils.getByText("Remove Certificate"));
      expect(mockSaveCertificate).not.toHaveBeenCalled();
      pressAlertButton("Remove");

      expect(mockSaveCertificate).toHaveBeenCalledWith(null, expect.anything());
    });
  });

  it.each([
    ["Quick Scan", "quick"],
    ["Full Scan", "full"],
  ])("starts a library scan from %s", async (label, mode) => {
    const utils = await render(<ServerScreen />);

    await fireEvent.press(utils.getByText(label));

    expect(mockScan).toHaveBeenCalledWith({ mode }, expect.anything());
  });

  describe("the local address for Cast", () => {
    beforeEach(() => setPlaybackSettings({ googleCast: true }));

    afterEach(async () => {
      await act(async () => {
        setPlaybackSettings({ googleCast: false });
        await setCastLocalAddress("");
      });
    });

    it("keeps the address typed, without a trailing slash, until it's removed", async () => {
      const utils = await render(<ServerScreen />);

      await fireEvent.press(utils.getByText("Local Address"));
      await fireEvent.changeText(
        utils.getByPlaceholderText("http://192.168.1.20:3001"),
        " HTTP://192.168.1.20:3001/ ",
      );
      await fireEvent.press(utils.getByText("Save Address"));

      expect(await castLocalAddress()).toBe("http://192.168.1.20:3001");
      expect(utils.getByText("http://192.168.1.20:3001")).toBeTruthy();

      await fireEvent.press(utils.getByText("Local Address"));
      await fireEvent.press(utils.getByText("Remove Address"));

      expect(await castLocalAddress()).toBe("");
      expect(utils.getByText("Not Set")).toBeTruthy();
    });

    it("says what's wrong with an address it can't use, and saves nothing", async () => {
      const utils = await render(<ServerScreen />);

      await fireEvent.press(utils.getByText("Local Address"));
      await fireEvent.changeText(
        utils.getByPlaceholderText("http://192.168.1.20:3001"),
        "192.168.1.20:3001",
      );
      await fireEvent.press(utils.getByText("Save Address"));

      expect(
        utils.getByText("Address must start with http:// or https://"),
      ).toBeTruthy();
      expect(await castLocalAddress()).toBe("");
    });
  });
});
