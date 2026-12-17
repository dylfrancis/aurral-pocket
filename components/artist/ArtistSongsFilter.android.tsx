import {
  DropdownMenu,
  DropdownMenuItem,
  Icon,
  IconButton,
  Text,
} from "@expo/ui/jetpack-compose";
import { useState } from "react";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { useColors } from "@/hooks/use-colors";
import {
  ARTIST_SONGS_SHOW_OPTIONS,
  artistSongsFilterLabel,
  type ArtistSongsFilterProps,
} from "./artist-songs-filter-types";
import { drawable } from "@/constants/icons";

// A clipped popup loses the status bar offset, so near the bottom of an
// edge-to-edge screen it detaches from its button.
const POPUP_PROPERTIES = { clippingEnabled: false };

export function ArtistSongsFilter({ value, onChange }: ArtistSongsFilterProps) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);

  return (
    <ThemedHost matchContents>
      <DropdownMenu
        expanded={expanded}
        onDismissRequest={() => setExpanded(false)}
        properties={POPUP_PROPERTIES}
      >
        <DropdownMenu.Trigger>
          <IconButton onClick={() => setExpanded(true)}>
            {/* Material Symbols ship outlined only, so the brand color marks
                a filter that's on. */}
            <Icon
              source={drawable("filter")}
              size={24}
              tint={value === "everything" ? colors.text : colors.brand}
              contentDescription={artistSongsFilterLabel(value)}
            />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {ARTIST_SONGS_SHOW_OPTIONS.map((option) => (
            <DropdownMenuItem
              key={option.value}
              onClick={() => {
                setExpanded(false);
                if (option.value !== value) onChange(option.value);
              }}
            >
              <DropdownMenuItem.Text>
                <Text color={colors.text}>{option.label}</Text>
              </DropdownMenuItem.Text>
              {option.value === value ? (
                <DropdownMenuItem.TrailingIcon>
                  <Icon
                    source={drawable("check")}
                    size={24}
                    tint={colors.brand}
                  />
                </DropdownMenuItem.TrailingIcon>
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenu.Items>
      </DropdownMenu>
    </ThemedHost>
  );
}
