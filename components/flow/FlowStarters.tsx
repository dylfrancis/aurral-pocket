import type { ReactNode } from "react";
import {
  ActivityIndicator,
  PixelRatio,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Image } from "expo-image";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { serverImageSource } from "@/lib/api/client";
import type { FlowTemplate } from "@/lib/types/flow";

const ART_SIZE = 56;

export const UNAVAILABLE_TEMPLATE =
  "Needs listening history. Play some music first.";
export const CUSTOM_FLOW_DESCRIPTION =
  "Choose your own sources, schedule, and filters";

type Props = {
  templates: FlowTemplate[] | undefined;
  templatesFailed: boolean;
  onRetry: () => void;
  creatingTemplateId: string | null;
  onPickTemplate: (template: FlowTemplate) => void;
  onCustom: () => void;
};

/** The Flows tab with no flows yet: the web's starters, then Custom. */
export function FlowStarters({
  templates,
  templatesFailed,
  onRetry,
  creatingTemplateId,
  onPickTemplate,
  onCustom,
}: Props) {
  const colors = useColors();
  // The server lists them in its own order. Ones it can build come first.
  const sorted = [...(templates ?? [])].sort(
    (a, b) => Number(b.available) - Number(a.available),
  );

  return (
    <View>
      <Text variant="body" style={[styles.intro, { color: colors.subtle }]}>
        Playlists that refresh themselves on a schedule. Pick one to start. You
        can change anything later.
      </Text>
      {templatesFailed ? (
        <View style={styles.failed}>
          <Text variant="caption">Couldn&apos;t load the starters.</Text>
          <Button title="Try Again" variant="inline" onPress={onRetry} />
        </View>
      ) : templates === undefined ? (
        <ActivityIndicator style={styles.loader} color={colors.brand} />
      ) : null}
      {sorted.map((template) => (
        <StarterRow
          key={template.id}
          name={template.name}
          description={
            template.available ? template.description : UNAVAILABLE_TEMPLATE
          }
          art={
            <Image
              source={serverImageSource(
                template.artworkUrl,
                ART_SIZE * PixelRatio.get(),
              )}
              style={[styles.art, { backgroundColor: colors.card }]}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          }
          disabled={!template.available || creatingTemplateId !== null}
          dimmed={!template.available}
          busy={creatingTemplateId === template.id}
          onPress={() => onPickTemplate(template)}
        />
      ))}
      <StarterRow
        name="Custom"
        description={CUSTOM_FLOW_DESCRIPTION}
        art={
          <View
            style={[styles.art, styles.plus, { backgroundColor: colors.card }]}
          >
            <AppIcon name="add" size={24} color={colors.brand} />
          </View>
        }
        disabled={creatingTemplateId !== null}
        dimmed={false}
        busy={false}
        onPress={onCustom}
      />
    </View>
  );
}

function StarterRow({
  name,
  description,
  art,
  disabled,
  dimmed,
  busy,
  onPress,
}: {
  name: string;
  description: string;
  art: ReactNode;
  disabled: boolean;
  dimmed: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.separator, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.body, dimmed && styles.dimmed]}>
        {art}
        <View style={styles.meta}>
          <Text
            variant="body"
            numberOfLines={1}
            style={[styles.name, { color: colors.text }]}
          >
            {name}
          </Text>
          <Text variant="caption" numberOfLines={2}>
            {description}
          </Text>
        </View>
      </View>
      {busy ? <ActivityIndicator color={colors.brand} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  intro: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  loader: {
    paddingVertical: 24,
  },
  failed: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  body: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  dimmed: {
    opacity: 0.5,
  },
  art: {
    width: ART_SIZE,
    height: ART_SIZE,
    borderRadius: 6,
  },
  plus: {
    alignItems: "center",
    justifyContent: "center",
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...Fonts.medium,
  },
});
