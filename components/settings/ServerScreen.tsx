import { useState } from "react";
import { FieldGroup, Host, TextInput } from "@expo/ui";
import {
  CERTIFICATE_NOTE,
  PICK_CERTIFICATE_LABEL,
  certificateExpiry,
} from "@/components/auth/ClientCertificatePicker";
import { SettingsActionMenu } from "@/components/settings/SettingsActionMenu";
import {
  SettingsNote,
  useFieldColors,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { useAuth } from "@/contexts/auth-context";
import { useLibraryScan } from "@/hooks/library/use-library-scan";
import { useRejoinTailnet } from "@/hooks/auth/use-rejoin-tailnet";
import { useSaveClientCertificate } from "@/hooks/auth/use-save-client-certificate";
import { useSaveCustomHeaders } from "@/hooks/auth/use-save-custom-headers";
import { ApiError } from "@/lib/api/client";
import {
  normalizeLocalAddress,
  setCastLocalAddress,
  useCastLocalAddress,
} from "@/lib/cast-local-address";
import {
  areClientCertificatesAvailable,
  pickClientCertificate,
  type ClientCertificate,
} from "@/lib/client-certificates";
import { headerRowsSchema, newHeaderRow } from "@/lib/custom-headers";
import { IS_ANDROID } from "@/constants/platform";
import { confirmDestructive, notifyDone, notifyError } from "@/lib/feedback";
import { castCanReachServer } from "@/lib/player/cast";
import { usePlaybackSettings } from "@/lib/player/playback-settings";
import { openTailscaleSignIn, useTailscaleStatus } from "@/lib/tailscale";
import type { TailscaleState } from "@/modules/tailscale";

const SCAN_NOTE =
  "A quick scan reads new and changed files. A full scan reads every file again, which takes longer. Either one also tries to match artists whose files have no MusicBrainz tags.";

const TAILSCALE_NOTE =
  "Aurral Pocket reaches this server over its own Tailscale connection, without the Tailscale app. Removing the account in Settings › Account takes this phone off your tailnet.";

const AUTH_KEY_NOTE =
  "For a phone an admin added with an auth key. Aurral Pocket joins again with this key as a new device, with a new address, and you stay signed in to Aurral. The old device stays in your admin console until you remove it.";

const TAILSCALE_STATES: Record<TailscaleState, string> = {
  Running: "Connected",
  Starting: "Connecting…",
  NoState: "Connecting…",
  NeedsLogin: "Needs Sign-In",
  NeedsMachineAuth: "Waiting for Approval",
  Stopped: "Not Connected",
  Off: "Not Connected",
};

const CERTIFICATE_CHANGE_NOTE =
  "The server has to answer with a change before it’s kept.";

const LOCAL_ADDRESS_NOTE =
  "Cast devices play from this address when it answers, so songs don’t go out to the internet and back, which can make a speaker skip. For a server you reach through aurral.dev or a reverse proxy.";

const LOCAL_ADDRESS_PROBLEM = "Address must start with http:// or https://";

const HEADERS_NOTE =
  "Sent with every request, for a reverse proxy in front of your server. The server has to answer with a change before it’s kept.";

export function ServerScreen() {
  const row = useSettingsRow();
  const { serverUrl } = useAuth();
  const headersSections = useHeadersSections();
  const tailscaleSection = useTailscaleSection();
  const certificateSection = useCertificateSection();
  const castSection = useCastSection();
  const libraryScan = useLibraryScan();

  return (
    <Host style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section>
          {row({ label: "URL", value: serverUrl })}
        </FieldGroup.Section>
        {tailscaleSection}
        {certificateSection}
        <FieldGroup.Section title="Library">
          {row({
            label: "Scan Library",
            trailing: (
              <SettingsActionMenu
                triggerLabel={libraryScan.isScanning ? "Scanning…" : "Scan"}
                accessibilityLabel="Scan Library"
                disabled={libraryScan.isScanning}
                actions={[
                  {
                    key: "quick",
                    label: "Quick Scan",
                    onPress: () =>
                      libraryScan.scan(
                        { mode: "quick" },
                        {
                          done: "Library scan complete",
                          failed: "Couldn't scan the library",
                        },
                      ),
                  },
                  {
                    key: "full",
                    label: "Full Scan",
                    onPress: () =>
                      libraryScan.scan(
                        { mode: "full" },
                        {
                          done: "Full scan complete",
                          failed: "Couldn't scan the library",
                        },
                      ),
                  },
                ]}
              />
            ),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>{SCAN_NOTE}</SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        {castSection}
        {headersSections}
      </FieldGroup>
    </Host>
  );
}

/**
 * How the app's own Tailscale node is doing, for a server reached through it,
 * and ways back onto the tailnet once it needs signing in again. Returns the
 * section elements themselves, or null: Android wraps any FieldGroup child
 * that isn't a Section in a section of its own.
 */
function useTailscaleSection() {
  const row = useSettingsRow();
  const fieldColors = useFieldColors();
  const { tailscale } = useAuth();
  const status = useTailscaleStatus();
  const rejoin = useRejoinTailnet();
  const [authKey, setAuthKey] = useState<string | null>(null);
  if (!tailscale) return null;

  const address =
    status.state === "Running"
      ? (status.tailnetIPs?.find((ip) => ip.includes(".")) ?? null)
      : null;
  const needsSignIn = status.state === "NeedsLogin";
  const joining = rejoin.isPending;
  const keyReady = !!authKey?.trim() && !joining;
  const problem =
    status.state === "NeedsMachineAuth"
      ? "An admin has to approve this phone in the Tailscale admin console."
      : status.state !== "Running" && status.error
        ? status.error
        : null;

  const signIn = () =>
    openTailscaleSignIn().catch(() =>
      notifyError(
        "Couldn't open Tailscale sign-in",
        "Check your connection and try again.",
      ),
    );

  const join = () => {
    const key = authKey?.trim();
    if (!key || joining) return;
    rejoin.mutate(key, {
      onSuccess: () => {
        setAuthKey(null);
        notifyDone("Joined the tailnet");
      },
      // Android shows only the title.
      onError: (error) => notifyError("Couldn't join the tailnet", error),
    });
  };

  return (
    <>
      <FieldGroup.Section key="tailscale" title="Tailscale">
        {row({ label: "Status", value: TAILSCALE_STATES[status.state] })}
        {address ? row({ label: "Address", value: address }) : null}
        {needsSignIn
          ? row({
              label: "Sign In to Tailscale",
              action: true,
              disabled: joining,
              onPress: () => void signIn(),
            })
          : null}
        {needsSignIn && authKey === null
          ? row({
              label: "Use a New Auth Key",
              action: true,
              disabled: joining,
              onPress: () => setAuthKey(""),
            })
          : null}
        <FieldGroup.SectionFooter>
          <SettingsNote tone={problem ? "warning" : undefined}>
            {problem ? `${problem} ${TAILSCALE_NOTE}` : TAILSCALE_NOTE}
          </SettingsNote>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>
      {authKey !== null ? (
        <FieldGroup.Section key="tailscale-auth-key" title="New Auth Key">
          <TextInput
            {...fieldColors}
            placeholder="Auth key"
            accessibilityLabel="Tailscale auth key"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            autoFocus
            editable={!joining}
            onChangeText={setAuthKey}
            onSubmitEditing={join}
          />
          {row({
            label: joining ? "Joining…" : "Join Tailnet",
            action: true,
            disabled: !keyReady,
            onPress: join,
          })}
          {row({
            label: "Cancel",
            disabled: joining,
            onPress: () => setAuthKey(null),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>{AUTH_KEY_NOTE}</SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      ) : null}
    </>
  );
}

/**
 * What went wrong, for a toast title: Android shows only the title. A server
 * says no more than that it refused the certificate, so one that has expired
 * is named here.
 */
function certificateNotSaved(
  error: Error,
  certificate: ClientCertificate | null,
): string {
  if (!(error instanceof ApiError)) return "Certificate not saved";
  switch (error.certificateProblem) {
    case "refused":
      return certificate && certificate.expiresAt < Date.now()
        ? "That certificate has expired"
        : "Server refused the certificate";
    case "needed":
      return "Server still asks for a certificate";
    case "unavailable":
      return "Couldn't use the certificate";
  }
  if (error.gatewayRefusal === "server-untrusted") {
    return "Server’s certificate isn’t trusted";
  }
  return error.isNetworkError
    ? "Couldn't reach the server"
    : "Certificate not saved";
}

/**
 * The client certificate the server is shown (mTLS), and ways to change or
 * remove it. Returns the section element itself, or null.
 */
function useCertificateSection() {
  const row = useSettingsRow();
  const { serverUrl, clientCertificate } = useAuth();
  const saveCertificate = useSaveClientCertificate();
  const [picking, setPicking] = useState(false);
  const [now] = useState(Date.now);
  if (!areClientCertificatesAvailable || !serverUrl) return null;
  const expiry = clientCertificate
    ? certificateExpiry(clientCertificate, now)
    : null;
  const busy = picking || saveCertificate.isPending;

  const save = (certificate: ClientCertificate | null, toastTitle: string) =>
    saveCertificate.mutate(certificate, {
      onSuccess: () => notifyDone(toastTitle),
      onError: (error) => {
        notifyError(
          certificateNotSaved(error, certificate),
          `Certificate not saved. ${error.message}`,
        );
      },
    });

  const pick = async () => {
    setPicking(true);
    try {
      const certificate = await pickClientCertificate(serverUrl);
      if (certificate) save(certificate, "Certificate saved");
    } catch (error) {
      notifyError("Couldn't use that certificate", error);
    } finally {
      setPicking(false);
    }
  };

  const confirmRemove = (certificate: ClientCertificate) =>
    confirmDestructive({
      title: `Remove “${certificate.name}”?`,
      message:
        "Aurral Pocket stops showing it to the server. If the server asks for it, it has to answer without it first.",
      confirm: "Remove",
      onConfirm: () => save(null, "Certificate removed"),
    });

  return (
    <FieldGroup.Section key="certificate" title="Client Certificate">
      {clientCertificate
        ? row({ label: "Certificate", value: clientCertificate.name })
        : null}
      {expiry
        ? row({
            label: expiry.expired ? "Expired" : "Expires",
            value: expiry.date,
          })
        : null}
      {row({
        label: saveCertificate.isPending
          ? "Saving…"
          : clientCertificate
            ? IS_ANDROID
              ? "Choose Another"
              : "Import Another"
            : PICK_CERTIFICATE_LABEL,
        action: true,
        disabled: busy,
        onPress: () => void pick(),
      })}
      {clientCertificate
        ? row({
            label: "Remove Certificate",
            destructive: true,
            disabled: busy,
            onPress: () => confirmRemove(clientCertificate),
          })
        : null}
      <FieldGroup.SectionFooter>
        <SettingsNote>{`${CERTIFICATE_NOTE} ${CERTIFICATE_CHANGE_NOTE}`}</SettingsNote>
      </FieldGroup.SectionFooter>
    </FieldGroup.Section>
  );
}

/**
 * The server's address on the home network, which Cast devices play from.
 * Shown while Google Cast is on, for a server they reach themselves. Returns
 * the section element itself, or null.
 */
function useCastSection() {
  const row = useSettingsRow();
  const fieldColors = useFieldColors();
  const { googleCast } = usePlaybackSettings();
  const saved = useCastLocalAddress();
  const [draft, setDraft] = useState<string | null>(null);
  if (!googleCast || !castCanReachServer()) return null;

  const address = draft === null ? null : normalizeLocalAddress(draft);
  const problem =
    draft !== null && draft.trim() && !address ? LOCAL_ADDRESS_PROBLEM : null;

  const save = () => {
    if (!address) return;
    void setCastLocalAddress(address);
    setDraft(null);
    notifyDone("Local address saved");
  };

  const remove = () => {
    void setCastLocalAddress("");
    setDraft(null);
    notifyDone("Local address removed");
  };

  return (
    <FieldGroup.Section key="cast" title="Google Cast">
      {draft === null
        ? row({
            label: "Local Address",
            value: saved || "Not Set",
            onPress: () => setDraft(saved),
          })
        : null}
      {draft !== null ? (
        <TextInput
          {...fieldColors}
          defaultValue={saved}
          placeholder="http://192.168.1.20:3001"
          accessibilityLabel="Local address"
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          onChangeText={setDraft}
          onSubmitEditing={save}
        />
      ) : null}
      {draft !== null
        ? row({
            label: "Save Address",
            action: true,
            disabled: !address || address === saved,
            onPress: save,
          })
        : null}
      {draft !== null && saved
        ? row({ label: "Remove Address", destructive: true, onPress: remove })
        : null}
      {draft !== null
        ? row({ label: "Cancel", onPress: () => setDraft(null) })
        : null}
      <FieldGroup.SectionFooter>
        <SettingsNote tone={problem ? "warning" : undefined}>
          {problem ?? LOCAL_ADDRESS_NOTE}
        </SettingsNote>
      </FieldGroup.SectionFooter>
    </FieldGroup.Section>
  );
}

/**
 * Saved values stay hidden and a header is changed by removing it and adding
 * it again, so no field ever shows a secret. That also keeps the fields plain
 * text: iOS offers to save any secure SwiftUI field as a password.
 *
 * Returns the section elements themselves, since Android wraps any FieldGroup
 * child that isn't a Section in a section of its own.
 */
function useHeadersSections() {
  const row = useSettingsRow();
  const fieldColors = useFieldColors();
  const { customHeaders } = useAuth();
  const saveHeaders = useSaveCustomHeaders();
  const [draft, setDraft] = useState<{ name: string; value: string } | null>(
    null,
  );
  const busy = saveHeaders.isPending;
  const savedHeaders = Object.entries(customHeaders);

  const draftRows = draft
    ? [
        ...savedHeaders.map(([name, value]) => newHeaderRow(name, value)),
        newHeaderRow(draft.name, draft.value),
      ]
    : [];
  const parsed = headerRowsSchema.safeParse(draftRows);
  // Only the new header's issues, and only about what's been typed: a field
  // still empty already disables Save.
  const problem = parsed.success
    ? null
    : (parsed.error.issues.find((issue) => {
        const [index, field] = issue.path as [number, "name" | "value"];
        return index === savedHeaders.length && !!draft?.[field].trim();
      })?.message ?? null);
  const draftReady =
    !!draft && !!draft.name.trim() && !!draft.value.trim() && !problem;

  const save = (headers: Record<string, string>, toastTitle: string) =>
    saveHeaders.mutate(headers, {
      onSuccess: () => {
        setDraft(null);
        notifyDone(toastTitle);
      },
      onError: (error) => {
        // Android shows only the title, so it has to say what happened.
        const offline = error instanceof ApiError && error.isNetworkError;
        notifyError(
          offline
            ? "Couldn't reach the server"
            : "Server refused these headers",
          offline
            ? "Headers not saved. Check your connection."
            : `Headers not saved. ${error.message}`,
        );
      },
    });

  const confirmRemove = (name: string) =>
    confirmDestructive({
      title: `Remove “${name}”?`,
      message:
        "Aurral Pocket stops sending it. If your proxy needs it, the server has to answer without it first.",
      confirm: "Remove",
      onConfirm: () => {
        const { [name]: _removed, ...rest } = customHeaders;
        save(rest, "Header removed");
      },
    });

  const addDraft = () => {
    if (!draft || !draftReady || busy) return;
    save(
      { ...customHeaders, [draft.name.trim()]: draft.value.trim() },
      "Header saved",
    );
  };

  return (
    <>
      {savedHeaders.length || !draft ? (
        <FieldGroup.Section key="headers" title="Custom Headers">
          {savedHeaders.map(([name]) =>
            row({
              key: name,
              label: name,
              value: "••••••",
              disabled: busy,
              onPress: () => confirmRemove(name),
            }),
          )}
          {draft
            ? null
            : row({
                label: "Add Header",
                action: true,
                disabled: busy,
                onPress: () => setDraft({ name: "", value: "" }),
              })}
          {draft ? null : (
            <FieldGroup.SectionFooter>
              <SettingsNote>
                {savedHeaders.length
                  ? `${HEADERS_NOTE} Tap a header to remove it.`
                  : HEADERS_NOTE}
              </SettingsNote>
            </FieldGroup.SectionFooter>
          )}
        </FieldGroup.Section>
      ) : null}
      {draft ? (
        <FieldGroup.Section key="new-header" title="New Header">
          <TextInput
            {...fieldColors}
            placeholder="Header name"
            accessibilityLabel="Header name"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            editable={!busy}
            onChangeText={(name) =>
              setDraft((current) => current && { ...current, name })
            }
          />
          <TextInput
            {...fieldColors}
            placeholder="Value"
            accessibilityLabel="Header value"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            editable={!busy}
            onChangeText={(value) =>
              setDraft((current) => current && { ...current, value })
            }
            onSubmitEditing={addDraft}
          />
          {row({
            label: busy ? "Saving…" : "Save Header",
            action: true,
            disabled: !draftReady || busy,
            onPress: addDraft,
          })}
          {row({
            label: "Cancel",
            disabled: busy,
            onPress: () => setDraft(null),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote tone={problem ? "warning" : undefined}>
              {problem ?? HEADERS_NOTE}
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      ) : null}
    </>
  );
}
