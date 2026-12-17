import { Column } from "@expo/ui";
import { useColors } from "@/hooks/use-colors";
import type { Palette } from "@/lib/theme/palette";

const DOT = 12;
const PADDING = 7;
const SIZE = DOT + PADDING * 2;

/** A theme's accent on its background, ahead of its name in a Settings row. */
export function ThemeSwatch({ palette }: { palette: Palette }) {
  const colors = useColors();
  return (
    <Column
      style={{
        padding: PADDING,
        backgroundColor: palette.background,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.separator,
      }}
    >
      <Dot color={palette.brand} size={DOT} />
    </Column>
  );
}

export function ColorSwatch({ color }: { color: string }) {
  return <Dot color={color} size={SIZE} />;
}

function Dot({ color, size }: { color: string; size: number }) {
  return (
    <Column
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
      }}
    />
  );
}
