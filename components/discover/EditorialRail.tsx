import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { NearCovers, RailScroll } from "@/components/ui/LazyCovers";
import { SectionHeader } from "@/components/ui/SectionHeader";

export const EDITORIAL_CARD_SIZE = 150;

type Props = {
  title: string;
  onNavigate?: () => void;
  trailing?: ReactNode;
  children: ReactNode;
};

/** A titled row of Browse cards that scrolls sideways. */
export function EditorialRail({
  title,
  onNavigate,
  trailing,
  children,
}: Props) {
  return (
    <NearCovers style={styles.container}>
      <SectionHeader
        title={title}
        onNavigate={onNavigate}
        trailing={trailing}
      />
      <RailScroll cardWidth={EDITORIAL_CARD_SIZE}>{children}</RailScroll>
    </NearCovers>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 12,
  },
});
