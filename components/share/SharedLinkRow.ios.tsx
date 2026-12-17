import { Fragment, useCallback } from "react";
import { Column, Icon, Row, Spacer, Text } from "@expo/ui";
import { Button, Divider, Menu } from "@expo/ui/swift-ui";
import {
  contentShape,
  disabled as disabledModifier,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { formModifiers } from "@/components/settings/form-modifiers";
import { nativeIcon, sfSymbol } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";
import type { SharedLinkRowBuilder } from "./shared-link-row";

const MORE = nativeIcon("more");

/**
 * A SwiftUI menu whose label is the whole row, so a tap anywhere opens it, as
 * in iOS Settings. The form's section takes it as a row of its own.
 */
export function useSharedLinkRow(): SharedLinkRowBuilder {
  const colors = useColors();
  return useCallback(
    ({ key, title, subtitle, actions, disabled }) => (
      <Menu
        key={key}
        label={
          <Row
            spacing={12}
            alignment="center"
            modifiers={[contentShape(shapes.rectangle())]}
          >
            <Column alignment="start" spacing={2}>
              <Text numberOfLines={1} textStyle={{ color: colors.text }}>
                {title}
              </Text>
              <Text
                numberOfLines={2}
                textStyle={{ fontSize: 13, color: colors.subtle }}
              >
                {subtitle}
              </Text>
            </Column>
            <Spacer />
            <Icon name={MORE} size={17} color={colors.tertiary} />
          </Row>
        }
        modifiers={[
          ...(formModifiers(colors).row ?? []),
          ...(disabled ? [disabledModifier(true)] : []),
        ]}
      >
        {actions.map((action) => (
          <Fragment key={action.key}>
            {action.separatorBefore ? <Divider /> : null}
            <Button
              label={action.label}
              systemImage={sfSymbol(action.icon)}
              role={action.destructive ? "destructive" : undefined}
              modifiers={action.disabled ? [disabledModifier(true)] : undefined}
              onPress={action.onPress}
            />
          </Fragment>
        ))}
      </Menu>
    ),
    [colors],
  );
}
