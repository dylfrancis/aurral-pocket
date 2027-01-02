import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as Burnt from "burnt";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/Text";
import { Input, inputThemedStyle } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { CancelToolbar } from "@/components/ui/CancelToolbar";
import { SaveToolbar } from "@/components/ui/SaveToolbar";
import {
  FlowFormNote,
  FlowFormRow,
  FlowFormSection,
} from "@/components/flow/FlowFormSection";
import { FocusEditor } from "@/components/flow/FocusEditor";
import { PlaylistCoverEditor } from "@/components/flow/PlaylistCoverEditor";
import { ScheduleDayPicker } from "@/components/flow/ScheduleDayPicker";
import { ScheduleHourPicker } from "@/components/flow/ScheduleHourPicker";
import { YearBoundInput } from "@/components/flow/YearBoundInput";
import {
  useCreateFlow,
  useDeleteFlow,
  useDownloadSavedFlowTracks,
  useEditSnapshot,
  useSetFlowEnabled,
  useUpdateFlow,
} from "@/hooks/flow";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { flowStatusQueryOptions } from "@/hooks/flow/use-flow-status";
import { Fonts, Radius } from "@/constants/theme";
import { IS_IOS } from "@/constants/platform";
import { getPlaylistCoverPick } from "@/lib/api/flow";
import { confirmDestructive, errorMessage } from "@/lib/feedback";
import {
  describeFlowRecipe,
  flowFormValues,
  flowTotal,
  formatNextRefresh,
  formRecipe,
  newFlowFormValues,
  takenNames,
  trackTotal,
} from "@/lib/flow-format";
import { flowFormSchema, type FlowFormSchema } from "@/lib/flow-form-schema";
import { flowKeys } from "@/lib/query-keys";
import {
  FLOW_SOURCE_MAX,
  FLOW_SOURCE_STEP,
  type Flow,
  type FlowJob,
  type FlowStatusSnapshot,
  type MixSource,
  type PlaylistCoverDraft,
} from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";

/** The web's labels and lines for each source (`flowFormComponents.tsx`). */
const SOURCES: Record<MixSource, { label: string; help: string }> = {
  discover: { label: "Discover", help: "Your recommendations" },
  mix: { label: "Library", help: "Artists you own, tracks you don't" },
  trending: { label: "Trending", help: "Trending this week" },
  focus: {
    label: "Artists and Tags",
    help: "From the artists below, your tags, or your recent listening",
  },
  newReleases: { label: "New Releases", help: "Recent albums you're missing" },
  favorites: {
    label: "Favorites",
    help: "Songs you've favorited or play most",
  },
};

/** A generated cover redraws its title, so it waits for typing to pause. */
const PREVIEW_DELAY_MS = 300;

export function FlowEditScreen() {
  const colors = useColors();
  const params = useLocalSearchParams<{ id?: string }>();
  const editingId = typeof params.id === "string" ? params.id : null;

  // The form edits a one-time snapshot of the flow. Subscribing to the live
  // status here would re-render on every update and reset in-progress drafts.
  const { snapshot: existingFlow, isLoading } = useEditSnapshot(
    !!editingId,
    (status) => status.flows.find((flow) => flow.id === editingId),
  );

  if (editingId && (isLoading || !existingFlow)) {
    return (
      <View
        style={[styles.placeholder, { backgroundColor: colors.background }]}
      >
        <Stack.Screen options={{ title: "Edit Flow" }} />
        <CancelToolbar />
        {isLoading ? (
          <ActivityIndicator />
        ) : (
          <Text variant="body">Flow not found.</Text>
        )}
      </View>
    );
  }

  return <FlowEditForm existingFlow={existingFlow ?? null} />;
}

function FlowEditForm({ existingFlow }: { existingFlow: Flow | null }) {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const flowId = existingFlow?.id ?? null;

  const createFlow = useCreateFlow();
  const updateFlow = useUpdateFlow();
  const deleteFlow = useDeleteFlow();
  const setEnabled = useSetFlowEnabled();
  const downloadSaved = useDownloadSavedFlowTracks();
  // Aurral turns Download Automatically off for an account without addAlbum.
  const canDownload = useHasPermission()("addAlbum");

  const [defaultValues] = useState(() =>
    existingFlow
      ? flowFormValues(existingFlow)
      : newFlowFormValues(
          takenNames(
            queryClient.getQueryData<FlowStatusSnapshot>(flowKeys.status()),
          ),
        ),
  );
  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors, isDirty },
  } = useForm<FlowFormSchema>({
    resolver: zodResolver(flowFormSchema),
    defaultValues,
  });
  const values = useWatch({ control }) as FlowFormSchema;

  // Flow On acts at once on a saved flow, so it follows the server's state.
  // A new flow turns on once it's made, unless switched off here.
  const { data: liveEnabled } = useQuery({
    ...flowStatusQueryOptions(),
    select: (status) =>
      status.flows.find((flow) => flow.id === flowId)?.enabled ?? false,
    enabled: flowId !== null,
  });
  const [enableOnCreate, setEnableOnCreate] = useState(true);
  const enabled = flowId
    ? (liveEnabled ?? existingFlow?.enabled ?? false)
    : enableOnCreate;

  const [cover, setCover] = useState<PlaylistCoverDraft | null>(null);
  const [previewTitle, setPreviewTitle] = useState(defaultValues.name);
  const { data: savedPick = null } = useQuery({
    queryKey: flowKeys.coverPick(flowId ?? ""),
    queryFn: () => getPlaylistCoverPick(flowId ?? ""),
    staleTime: 0,
    enabled: flowId !== null,
  });
  useEffect(() => {
    const timer = setTimeout(
      () => setPreviewTitle(values.name ?? ""),
      PREVIEW_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [values.name]);

  const total = flowTotal(values.counts);
  const focusNeedsSeeds =
    values.counts.focus > 0 &&
    !values.recentListening &&
    values.tags.length === 0 &&
    values.relatedArtists.length === 0;
  const recipe = describeFlowRecipe(formRecipe(values));
  const nextRefresh = enabled
    ? formatNextRefresh(values.scheduleDays, values.scheduleTime)
    : null;
  // After a submit the form re-checks only the changed field, so the fields
  // that feed the Artists and Tags check also re-check its error.
  const focusSeedRules = { deps: "relatedArtists" as const };

  // The web marks a tag to leave out with a leading minus, as in -christmas.
  // Aurral ignores the minus when it matches tags, so kept in Only These Tags
  // the entry would keep those artists instead.
  const onTagsChange = (next: string[], onChange: (tags: string[]) => void) => {
    const excluded = next
      .filter((tag) => tag.startsWith("-"))
      .map((tag) => tag.replace(/^-+/, "").trim())
      .filter(Boolean);
    if (excluded.length > 0) {
      const alreadyExcluded = getValues("excludeTags");
      setValue(
        "excludeTags",
        [
          ...alreadyExcluded,
          ...excluded.filter((tag) => !alreadyExcluded.includes(tag)),
        ],
        { shouldDirty: true },
      );
    }
    onChange(next.filter((tag) => !tag.startsWith("-")));
  };

  const savedJobCount = () =>
    (flowId
      ? (queryClient.getQueryData<FlowJob[]>(flowKeys.jobs(flowId)) ?? [])
      : []
    ).filter((job) => job.status === "saved").length;

  const toggleEnabled = (next: boolean) => {
    if (!flowId || !existingFlow) {
      setEnableOnCreate(next);
      return;
    }
    if (next) {
      void Haptics.selectionAsync();
      setEnabled.mutate({ flowId, enabled: true });
      return;
    }
    const tracks =
      queryClient.getQueryData<FlowJob[]>(flowKeys.jobs(flowId))?.length ?? 0;
    confirmDestructive({
      title: `Turn Off “${existingFlow.name}”?`,
      message: `Removes its ${
        tracks > 0 ? trackTotal(tracks) : "tracks"
      } and stops refreshes. Turning it back on builds a new mix.`,
      confirm: "Turn Off",
      onConfirm: () => setEnabled.mutate({ flowId, enabled: false }),
    });
  };

  const handleDelete = () => {
    if (!flowId || !existingFlow) return;
    confirmDestructive({
      title: `Delete “${existingFlow.name}”?`,
      message: "Removes this flow, its tracks, and its schedule.",
      confirm: "Delete",
      // Past the flow's page too, which opened this one. Leaves first: the
      // refetch a delete triggers drops the flow and would unmount both.
      onConfirm: () => {
        router.dismiss(2);
        deleteFlow.mutate(flowId);
      },
    });
  };

  const isPending = createFlow.isPending || updateFlow.isPending;

  const onSubmit = (submitted: FlowFormSchema) => {
    if (!flowId || !existingFlow) {
      createFlow.mutate(
        { values: submitted, enabled: enableOnCreate },
        {
          onSuccess: (flow) =>
            router.replace({ pathname: "/flow/[id]", params: { id: flow.id } }),
          onError: (err) =>
            Alert.alert(
              "Couldn't Create Flow",
              errorMessage(err) ?? "Try again.",
            ),
        },
      );
      return;
    }

    // A generated cover shows the name, so a rename draws it again.
    const renamed = submitted.name.trim() !== existingFlow.name;
    const nextCover =
      cover ??
      (renamed && savedPick
        ? { kind: "generated" as const, pick: savedPick }
        : null);
    if (!isDirty && !nextCover) {
      router.back();
      return;
    }
    // Picks saved while it was off stay saved, so offer them, as the web does.
    const saved =
      !existingFlow.autoDownload && submitted.autoDownload
        ? savedJobCount()
        : 0;
    updateFlow.mutate(
      { flowId, values: submitted, cover: nextCover ?? undefined },
      {
        onSuccess: ({ fallback }) => {
          if (fallback) {
            Burnt.toast({
              title: "No artist photo available. Made a simple cover.",
              preset: "none",
            });
          }
          router.back();
          if (saved > 0) {
            Alert.alert(
              `Download the ${saved === 1 ? "Saved Track" : `${saved} Saved Tracks`}?`,
              "New tracks download automatically from now on.",
              [
                { text: "Not Now", style: "cancel" },
                {
                  text: "Download",
                  onPress: () => downloadSaved.mutate(flowId),
                },
              ],
            );
          }
        },
        onError: (err) =>
          Alert.alert("Couldn't Save Flow", errorMessage(err) ?? "Try again."),
      },
    );
  };

  const switchRow = (
    name:
      | "deepDive"
      | "recentListening"
      | "autoDownload"
      | "recordHistory"
      | "showInLibrary",
    label: string,
    help?: string,
    nested?: boolean,
  ) => (
    <Controller
      control={control}
      name={name}
      rules={name === "recentListening" ? focusSeedRules : undefined}
      render={({ field: { value, onChange } }) => (
        <FlowFormRow label={label} help={help} nested={nested}>
          <Switch
            value={value}
            onValueChange={onChange}
            accessibilityLabel={label}
          />
        </FlowFormRow>
      )}
    />
  );

  const sourceRow = (source: MixSource) => (
    <Controller
      key={source}
      control={control}
      name="counts"
      rules={source === "focus" ? focusSeedRules : undefined}
      render={({ field: { value, onChange } }) => (
        <FlowFormRow
          label={SOURCES[source].label}
          help={SOURCES[source].help}
          muted={value[source] === 0}
        >
          <View style={styles.count}>
            <CountField
              label={`${SOURCES[source].label} tracks`}
              value={value[source]}
              onChange={(next) => onChange({ ...value, [source]: next })}
            />
            <NumberStepper
              accessibilityLabel={`${SOURCES[source].label} tracks`}
              value={value[source]}
              min={0}
              max={FLOW_SOURCE_MAX}
              step={FLOW_SOURCE_STEP}
              onChange={(next) => {
                void Haptics.selectionAsync();
                onChange({ ...value, [source]: next });
              }}
            />
          </View>
        </FlowFormRow>
      )}
    />
  );

  const yearError = errors.yearFrom?.message ?? errors.yearTo?.message;

  return (
    <KeyboardAvoidingView
      behavior={IS_IOS ? "padding" : undefined}
      style={{ flex: 1 }}
    >
      <Stack.Screen
        options={{ title: existingFlow ? "Edit Flow" : "New Flow" }}
      />
      <CancelToolbar />
      <SaveToolbar
        label={existingFlow ? "Save" : "Create"}
        disabled={isPending}
        onPress={() => void handleSubmit(onSubmit)()}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[
          styles.content,
          { backgroundColor: colors.background },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {existingFlow ? (
          <PlaylistCoverEditor
            playlist={existingFlow}
            kind="flow"
            title={previewTitle}
            draft={cover}
            savedPick={savedPick}
            onDraft={setCover}
            disabled={isPending}
          />
        ) : null}

        <FlowFormSection footer={recipe || undefined}>
          <Controller
            control={control}
            name="name"
            render={({ field: { value, onChange, onBlur } }) => (
              <View style={styles.nameRow}>
                <Input
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Name"
                  accessibilityLabel="Flow name"
                  autoCapitalize="words"
                  style={styles.nameInput}
                />
              </View>
            )}
          />
          {errors.name?.message ? (
            <FlowFormNote tone="error">{errors.name.message}</FlowFormNote>
          ) : null}
        </FlowFormSection>

        <FlowFormSection title="Mix" meta={trackTotal(total)}>
          {sourceRow("discover")}
          {sourceRow("mix")}
          {sourceRow("trending")}
          {sourceRow("focus")}
          {values.counts.focus > 0 ? (
            <Controller
              control={control}
              name="relatedArtists"
              render={({ field: { value, onChange } }) => (
                <FlowFormRow label="Similar To" stacked nested>
                  <FocusEditor
                    label="Similar To"
                    hideLabel
                    placeholder="Add an artist"
                    value={value}
                    onChange={onChange}
                  />
                </FlowFormRow>
              )}
            />
          ) : null}
          {values.counts.focus > 0
            ? switchRow(
                "recentListening",
                "Also Use My Recent Listening",
                undefined,
                true,
              )
            : null}
          {values.counts.focus > 0 && focusNeedsSeeds ? (
            <FlowFormNote tone={errors.relatedArtists ? "error" : "warning"}>
              Add an artist, turn on recent listening, or add a tag under
              Filters. Until then this flow can&apos;t save.
            </FlowFormNote>
          ) : null}
          {sourceRow("newReleases")}
          {sourceRow("favorites")}
          {errors.counts?.message ? (
            <FlowFormNote tone="error">{errors.counts.message}</FlowFormNote>
          ) : null}
          {switchRow(
            "deepDive",
            "Deeper Cuts",
            "Prefers less popular tracks from Discover, Library, and Artists and Tags",
          )}
        </FlowFormSection>

        <FlowFormSection title="Schedule" footer={nextRefresh ?? undefined}>
          <Controller
            control={control}
            name="scheduleDays"
            render={({ field: { value, onChange } }) => (
              <FlowFormRow label="Days" stacked>
                <ScheduleDayPicker value={value} onChange={onChange} />
              </FlowFormRow>
            )}
          />
          {errors.scheduleDays?.message ? (
            <FlowFormNote tone="error">
              {errors.scheduleDays.message}
            </FlowFormNote>
          ) : null}
          <Controller
            control={control}
            name="scheduleTime"
            render={({ field: { value, onChange } }) => (
              <FlowFormRow label="Time">
                <ScheduleHourPicker value={value} onChange={onChange} />
              </FlowFormRow>
            )}
          />
        </FlowFormSection>

        <FlowFormSection title="Filters">
          <Controller
            control={control}
            name="tags"
            rules={focusSeedRules}
            render={({ field: { value, onChange } }) => (
              <FlowFormRow label="Only These Tags" stacked>
                <FocusEditor
                  label="Only These Tags"
                  hideLabel
                  placeholder="Any tag, like hip hop or 80s"
                  value={value}
                  onChange={(next) => onTagsChange(next, onChange)}
                />
              </FlowFormRow>
            )}
          />
          <Controller
            control={control}
            name="excludeTags"
            render={({ field: { value, onChange } }) => (
              <FlowFormRow label="Skip These Tags" stacked>
                <FocusEditor
                  label="Skip These Tags"
                  hideLabel
                  placeholder="Add a tag, like christmas"
                  value={value}
                  onChange={onChange}
                />
              </FlowFormRow>
            )}
          />
          <FlowFormRow label="Released">
            <View style={styles.years}>
              <Controller
                control={control}
                name="yearFrom"
                render={({ field: { value, onChange } }) => (
                  <YearBoundInput
                    label="Released from"
                    hideLabel
                    placeholder="Any"
                    testID="year-from-input"
                    value={value}
                    onChange={onChange}
                  />
                )}
              />
              <Text variant="caption">to</Text>
              <Controller
                control={control}
                name="yearTo"
                render={({ field: { value, onChange } }) => (
                  <YearBoundInput
                    label="Released to"
                    hideLabel
                    placeholder="Any"
                    testID="year-to-input"
                    value={value}
                    onChange={onChange}
                  />
                )}
              />
            </View>
          </FlowFormRow>
          {yearError ? (
            <FlowFormNote tone="error">{yearError}</FlowFormNote>
          ) : null}
        </FlowFormSection>

        <FlowFormSection title="Playlist">
          <FlowFormRow
            label="Flow On"
            help="Turning it off removes its tracks and stops refreshes"
          >
            <Switch
              value={enabled}
              onValueChange={toggleEnabled}
              disabled={setEnabled.isPending}
              accessibilityLabel="Flow On"
            />
          </FlowFormRow>
          {canDownload
            ? switchRow(
                "autoDownload",
                "Download Automatically",
                "Off saves new tracks to the flow without downloading them",
              )
            : null}
          {switchRow("recordHistory", "Scrobble Plays")}
          {switchRow(
            "showInLibrary",
            "Show in Playlists",
            "Lists it with your playlists. Aurral also shows its songs in your Library while they're in it.",
          )}
        </FlowFormSection>

        {existingFlow ? (
          <Pressable
            accessibilityRole="button"
            onPress={handleDelete}
            style={({ pressed }) => [
              styles.delete,
              { backgroundColor: colors.card, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Text
              variant="body"
              style={[styles.deleteLabel, { color: colors.error }]}
            >
              Delete Flow
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/**
 * Save doesn't blur the field, so each keystroke goes to the form, held to
 * 0–100. An emptied field counts as 0 and shows the count once typing ends.
 */
function CountField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (count: number) => void;
}) {
  const colors = useColors();
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <TextInput
      accessibilityLabel={label}
      value={draft ?? String(value)}
      onChangeText={(text) => {
        const digits = text.replace(/\D/g, "");
        const count = Math.min(FLOW_SOURCE_MAX, Number(digits || 0));
        setDraft(digits === "" ? "" : String(count));
        onChange(count);
      }}
      onEndEditing={() => setDraft(null)}
      selectTextOnFocus
      keyboardType="number-pad"
      returnKeyType="done"
      maxLength={3}
      style={[
        inputThemedStyle(colors),
        styles.countField,
        { color: value === 0 && draft === null ? colors.subtle : colors.text },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    padding: 16,
    gap: 24,
    paddingBottom: 48,
  },
  nameRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  nameInput: {
    ...Fonts.semiBold,
    fontSize: 18,
  },
  count: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  countField: {
    ...Fonts.semiBold,
    width: 52,
    height: 36,
    borderRadius: Radius.compact,
    paddingHorizontal: 6,
    fontSize: 16,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  years: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    width: 180,
  },
  delete: {
    alignItems: "center",
    borderRadius: 12,
    borderCurve: "continuous",
    paddingVertical: 14,
  },
  deleteLabel: {
    ...Fonts.medium,
  },
});
