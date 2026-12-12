// The file import is iOS's; Android picks from its own store.
jest.mock("@/constants/platform", () => ({ IS_ANDROID: false, IS_IOS: true }));

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(),
}));

const mockDelete = jest.fn();
jest.mock("expo-file-system", () => ({
  File: jest.fn(() => ({ delete: mockDelete })),
}));

const mockImport = jest.fn();
const mockPrune = jest.fn((_keep: string[]) => Promise.resolve());
jest.mock("@/modules/tailscale/client-certificates", () => ({
  ...jest.requireActual("@/modules/tailscale/client-certificates"),
  importCertificateFile: (uri: string, password: string) =>
    mockImport(uri, password),
  pruneCertificates: (keep: string[]) => mockPrune(keep),
}));

jest.mock("@/lib/accounts", () => ({
  getAccounts: () => [{ id: "1" }, { id: "2" }, { id: "3" }],
}));

import { Alert, type AlertButton } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import {
  forgetUnusedCertificates,
  pickClientCertificate,
} from "@/lib/client-certificates";
import { AppStorage } from "@/lib/storage";
import { WrongPasswordError } from "@/modules/tailscale/client-certificates";

const CERTIFICATE = { id: "ab12", name: "Ada's iPhone", expiresAt: 1 };
const FILE = { uri: "file:///cache/ada.p12", name: "ada.p12" };

/** Answers each password prompt in turn; null presses Cancel. */
function answerPrompts(...answers: (string | null)[]) {
  return jest.spyOn(Alert, "prompt").mockImplementation((...args) => {
    const buttons = args[2] as AlertButton[];
    const answer = answers.shift();
    const button = buttons.find((b) =>
      answer === null ? b.style === "cancel" : b.style !== "cancel",
    );
    (button?.onPress as ((value?: string) => void) | undefined)?.(
      answer ?? undefined,
    );
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
    canceled: false,
    assets: [FILE],
  } as DocumentPicker.DocumentPickerResult);
});

describe("importing a .p12 file on iOS", () => {
  it("asks again after a wrong password, then deletes its copy of the file", async () => {
    const prompts = answerPrompts("wrong", "hunter2");
    mockImport
      .mockRejectedValueOnce(new WrongPasswordError())
      .mockResolvedValueOnce(CERTIFICATE);

    await expect(pickClientCertificate("https://aurral.example")).resolves.toBe(
      CERTIFICATE,
    );

    expect(mockImport).toHaveBeenLastCalledWith(FILE.uri, "hunter2");
    expect(prompts).toHaveBeenCalledTimes(2);
    expect(prompts.mock.calls[1][1]).toContain("That password doesn’t open");
    expect(mockDelete).toHaveBeenCalled();
  });

  it("keeps nothing when the password is never given", async () => {
    answerPrompts(null);

    await expect(
      pickClientCertificate("https://aurral.example"),
    ).resolves.toBeNull();

    expect(mockImport).not.toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalled();
  });
});

it("keeps every account's certificate when forgetting unused ones", async () => {
  await AppStorage.setClientCertificate(CERTIFICATE, "1");
  await AppStorage.setClientCertificate({ ...CERTIFICATE, id: "cd34" }, "3");

  await forgetUnusedCertificates();

  expect(mockPrune).toHaveBeenCalledWith(
    expect.arrayContaining(["ab12", "cd34"]),
  );
  expect(mockPrune.mock.calls[0][0]).toHaveLength(2);
});
