const mockImportFile = jest.fn();

// requireOptionalNativeModule reads Expo's module stubs here under Jest.
beforeAll(() => {
  globalThis.expo.modules.ClientCertificates = {
    isAvailable: true,
    importFile: (uri: string, password: string) =>
      mockImportFile(uri, password),
    prune: () => Promise.resolve(),
  };
});

afterAll(() => {
  delete globalThis.expo.modules.ClientCertificates;
});

/** Loaded fresh, so it reads the mocked native module. */
function load(): typeof import("@/modules/tailscale/client-certificates") {
  let module!: typeof import("@/modules/tailscale/client-certificates");
  jest.isolateModules(() => {
    module = require("@/modules/tailscale/client-certificates");
  });
  return module;
}

/** What a rejected Expo module function hands to JavaScript. */
function expoError(code: string, reason: string) {
  return Object.assign(
    new Error(
      `Calling the 'importFile' function has failed\n→ Caused by: ${reason}`,
    ),
    { code },
  );
}

it("passes on only the module's own reason for a file it can't read", async () => {
  mockImportFile.mockRejectedValue(
    expoError(
      "ERR_CERTIFICATE_FILE",
      "This file doesn't hold a certificate with its private key.",
    ),
  );

  const { importCertificateFile } = load();
  await expect(
    importCertificateFile("file:///ada.p12", "hunter2"),
  ).rejects.toThrow(
    /^This file doesn't hold a certificate with its private key\.$/,
  );
});

it("reads a wrong password from the error's code", async () => {
  mockImportFile.mockRejectedValue(
    expoError("ERR_WRONG_PASSWORD", "The password is wrong."),
  );

  const { importCertificateFile, WrongPasswordError } = load();
  await expect(
    importCertificateFile("file:///ada.p12", "nope"),
  ).rejects.toBeInstanceOf(WrongPasswordError);
});
