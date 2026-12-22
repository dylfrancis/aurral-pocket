import {
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  Row,
  Shape,
  Surface,
  Text,
} from "@expo/ui/jetpack-compose";
import { height, padding, semantics } from "@expo/ui/jetpack-compose/modifiers";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SleepChoiceItems } from "@/components/player/SleepChoiceItems";
import {
  ADD_MINUTES,
  type SleepTimerChipProps,
} from "@/components/player/sleep-timer-types";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { drawable } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";

// A clipped popup loses the status bar offset, so near the bottom of an
// edge-to-edge screen it detaches from its button.
const POPUP_PROPERTIES = { clippingEnabled: false };

const CHIP_HEIGHT = 34;
const END = CHIP_HEIGHT / 2;
const CAPSULE = Shape.RoundedCorner({
  cornerRadii: { topStart: END, topEnd: END, bottomStart: END, bottomEnd: END },
});

/** A moon and the time left, which open a menu to change the running timer. */
export function SleepTimerChip({
  label,
  accessibilityLabel,
  heading,
  onAddTime,
  choices,
  onTurnOff,
  color,
  fill,
}: SleepTimerChipProps) {
  const colors = useColors();
  // Compose's menu has no submenus, so its items make way for the times.
  const [menu, setMenu] = useState<"closed" | "timer" | "times">("closed");
  const close = () => setMenu("closed");

  return (
    <View style={styles.chip}>
      <ThemedHost matchContents>
        <DropdownMenu
          expanded={menu !== "closed"}
          onDismissRequest={close}
          properties={POPUP_PROPERTIES}
        >
          <DropdownMenu.Trigger>
            <Surface
              color={fill}
              contentColor={color}
              shape={CAPSULE}
              onClick={() => setMenu("timer")}
              modifiers={[
                height(CHIP_HEIGHT),
                semantics({ contentDescription: accessibilityLabel }),
              ]}
            >
              <Row
                verticalAlignment="center"
                horizontalArrangement={{ spacedBy: 6 }}
                modifiers={[padding(10, 0, 12, 0), height(CHIP_HEIGHT)]}
              >
                <Icon source={drawable("sleeping")} size={17} tint={color} />
                <Text
                  color={color}
                  maxLines={1}
                  style={{ fontSize: 14, fontWeight: "600" }}
                >
                  {label}
                </Text>
              </Row>
            </Surface>
          </DropdownMenu.Trigger>
          <DropdownMenu.Items>
            {menu === "times" ? (
              <SleepChoiceItems
                choices={choices}
                android={{
                  title: "Change",
                  onBack: () => setMenu("timer"),
                  onPick: close,
                }}
              />
            ) : (
              <>
                <DropdownMenuItem enabled={false}>
                  <DropdownMenuItem.Text>
                    <Text>{heading}</Text>
                  </DropdownMenuItem.Text>
                </DropdownMenuItem>
                <HorizontalDivider />
                {onAddTime && (
                  <DropdownMenuItem
                    onClick={() => {
                      close();
                      onAddTime();
                    }}
                  >
                    <DropdownMenuItem.Text>
                      <Text>{`Add ${ADD_MINUTES} Minutes`}</Text>
                    </DropdownMenuItem.Text>
                    <DropdownMenuItem.LeadingIcon>
                      <Icon source={drawable("add")} size={24} />
                    </DropdownMenuItem.LeadingIcon>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => setMenu("times")}>
                  <DropdownMenuItem.Text>
                    <Text>Change</Text>
                  </DropdownMenuItem.Text>
                  <DropdownMenuItem.LeadingIcon>
                    <Icon source={drawable("time")} size={24} />
                  </DropdownMenuItem.LeadingIcon>
                  <DropdownMenuItem.TrailingIcon>
                    <Icon source={drawable("chevronForward")} size={24} />
                  </DropdownMenuItem.TrailingIcon>
                </DropdownMenuItem>
                <DropdownMenuItem
                  elementColors={{
                    textColor: colors.error,
                    leadingIconColor: colors.error,
                  }}
                  onClick={() => {
                    close();
                    onTurnOff();
                  }}
                >
                  <DropdownMenuItem.Text>
                    <Text>Turn Off</Text>
                  </DropdownMenuItem.Text>
                  <DropdownMenuItem.LeadingIcon>
                    <Icon source={drawable("cancel")} size={24} />
                  </DropdownMenuItem.LeadingIcon>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenu.Items>
        </DropdownMenu>
      </ThemedHost>
    </View>
  );
}

const styles = StyleSheet.create({
  // As tall as the buttons beside it, though Compose's touch target is taller.
  chip: {
    height: 44,
    justifyContent: "center",
  },
});
