import { useCallback, useState } from "react";
import { Alert, RefreshControl } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Stack, useRouter } from "expo-router";
import { FlowRow } from "@/components/flow/FlowRow";
import {
  CUSTOM_FLOW_DESCRIPTION,
  FlowStarters,
  UNAVAILABLE_TEMPLATE,
} from "@/components/flow/FlowStarters";
import { FlowAccessGate } from "@/components/flow/FlowAccessGate";
import {
  useCreateFlowFromTemplate,
  useFlowStatusSuspense,
  useFlowTemplates,
} from "@/hooks/flow";
import { nativeIcon } from "@/constants/icons";
import { IS_IOS } from "@/constants/platform";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";
import { useAuth } from "@/contexts/auth-context";
import { errorMessage } from "@/lib/feedback";
import { flowActivity } from "@/lib/flow-format";
import type { Flow, FlowTemplate } from "@/lib/types/flow";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { useColors } from "@/hooks/use-colors";

/**
 * Without `accessFlows`, the flow templates answer 403, and a link can still
 * open this screen, so it guards its own read.
 */
export function FlowsScreen() {
  return (
    <FlowAccessGate
      permission="accessFlows"
      message="You don't have access to Flows"
    >
      <FlowScreenContent />
    </FlowAccessGate>
  );
}

function FlowScreenContent() {
  const colors = useColors();
  const router = useRouter();
  const { user } = useAuth();
  const { data, refetch } = useFlowStatusSuspense();

  const { refreshing, onRefresh } = usePullToRefresh(
    refetch,
    "Couldn't refresh flows",
  );

  const openFlow = useCallback(
    (flow: Pick<Flow, "id">) =>
      router.push({ pathname: "/flow/[id]", params: { id: flow.id } }),
    [router],
  );

  const renderItem = useCallback(
    ({ item: flow }: { item: Flow }) => {
      const stats = data.flowStats[flow.id];
      return (
        <FlowRow
          flow={flow}
          stats={stats}
          activity={flowActivity({ flow, status: data, stats })}
          owner={
            flow.ownerUsername && flow.ownerUsername !== user?.username
              ? flow.ownerUsername
              : null
          }
          onPress={() => openFlow(flow)}
        />
      );
    },
    [data, user?.username, openFlow],
  );

  const openCustomFlow = useCallback(() => router.push("/flow-edit"), [router]);

  const {
    data: templates,
    isError: templatesFailed,
    refetch: refetchTemplates,
  } = useFlowTemplates();
  const createFromTemplate = useCreateFlowFromTemplate();
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(
    null,
  );
  const pickTemplate = (template: FlowTemplate) => {
    setCreatingTemplateId(template.id);
    createFromTemplate.mutate(template, {
      onSuccess: openFlow,
      onError: (err) =>
        Alert.alert("Couldn't Create Flow", errorMessage(err) ?? "Try again."),
      onSettled: () => setCreatingTemplateId(null),
    });
  };

  return (
    <>
      <SettingsToolbar />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon={nativeIcon("add")}
          accessibilityLabel="New Flow"
          disabled={creatingTemplateId !== null}
        >
          {/* An inline menu's title is a bare divider on Android, and the
              descriptions show only on iOS. */}
          <Stack.Toolbar.Menu inline title="Start a Flow">
            {[...(templates ?? [])]
              .sort((a, b) => Number(b.available) - Number(a.available))
              .map((template) => (
                <Stack.Toolbar.MenuAction
                  key={template.id}
                  icon={nativeIcon("flow")}
                  subtitle={
                    !IS_IOS
                      ? undefined
                      : template.available
                        ? template.description
                        : UNAVAILABLE_TEMPLATE
                  }
                  disabled={!template.available}
                  onPress={() => pickTemplate(template)}
                >
                  {template.name}
                </Stack.Toolbar.MenuAction>
              ))}
            <Stack.Toolbar.MenuAction
              icon={nativeIcon("customFlow")}
              subtitle={IS_IOS ? CUSTOM_FLOW_DESCRIPTION : undefined}
              onPress={openCustomFlow}
            >
              Custom Flow
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <FlashList
        data={data.flows}
        renderItem={renderItem}
        keyExtractor={(flow) => flow.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingBottom: 32,
          backgroundColor: colors.background,
        }}
        ListEmptyComponent={
          <FlowStarters
            templates={templates}
            templatesFailed={templatesFailed && templates === undefined}
            onRetry={() => void refetchTemplates()}
            creatingTemplateId={creatingTemplateId}
            onPickTemplate={pickTemplate}
            onCustom={openCustomFlow}
          />
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brand}
          />
        }
      />
    </>
  );
}
