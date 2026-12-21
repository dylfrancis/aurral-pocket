import {
  ActionsSheet,
  ActionsSheetHeader,
} from "@/components/actions/ActionsSheet";
import { UnfinishedSaveArtwork } from "@/components/offline/UnfinishedSaveRow";
import { useTargetSheet, type CloseThen } from "@/components/ui/AppSheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { useFavoritesSaveChoice } from "@/hooks/offline/use-favorites-save";
import { useSaveOffline } from "@/hooks/offline/use-save-offline";
import {
  unfinishedSaveNames,
  type UnfinishedSave,
} from "@/hooks/offline/use-unfinished-saves";
import { confirmDestructive } from "@/lib/feedback";
import {
  removeSaved,
  retryFavorites,
  setFavoritesSave,
  useFavoritesStatus,
  type SavedItem,
  type SaveState,
} from "@/lib/offline/saved-library";

/** Stops a save, or tries one that came up short again. Mounted while open. */
export function UnfinishedSaveSheet({
  save,
  onClose,
}: {
  save: UnfinishedSave;
  onClose: () => void;
}) {
  const { sheet, closeThen } = useTargetSheet(save, onClose);
  const { title, subtitle } = unfinishedSaveNames(save);
  return (
    <ActionsSheet sheet={sheet}>
      <ActionsSheetHeader
        art={<UnfinishedSaveArtwork save={save} />}
        title={title}
        subtitle={subtitle}
      />
      {"item" in save ? (
        <ItemActions item={save.item} title={title} closeThen={closeThen} />
      ) : (
        <FavoritesActions closeThen={closeThen} />
      )}
    </ActionsSheet>
  );
}

function ItemActions({
  item,
  title,
  closeThen,
}: {
  item: SavedItem;
  title: string;
  closeThen: CloseThen;
}) {
  const { status, retry, remove } = useSaveOffline({
    kind: item.kind,
    id: item.id,
    title,
    save: null,
  });
  return (
    <SaveActions
      state={status?.state ?? null}
      onRetry={closeThen(retry)}
      // One song goes without asking, as from its own menu.
      onRemove={closeThen(
        item.kind === "song" ? () => void removeSaved("song", item.id) : remove,
      )}
    />
  );
}

function FavoritesActions({ closeThen }: { closeThen: CloseThen }) {
  const status = useFavoritesStatus();
  const { choose } = useFavoritesSaveChoice();
  const state = status?.state ?? null;
  return (
    <SaveActions
      state={state}
      onRetry={closeThen(retryFavorites)}
      onRemove={closeThen(() => {
        if (!isRunning(state)) return void choose(null);
        // choose() would ask to remove Favorites, as Settings does.
        confirmDestructive({
          title: "Stop Saving Favorites?",
          message: "Tracks already saved are removed too.",
          confirm: "Stop",
          cancel: "Keep Saving",
          onConfirm: () => void setFavoritesSave(null),
        });
      })}
    />
  );
}

const isRunning = (state: SaveState | null) =>
  state === "saving" || state === "waiting";

/** `state` is live: a save can finish while the sheet is up. */
function SaveActions({
  state,
  onRetry,
  onRemove,
}: {
  state: SaveState | null;
  onRetry: () => void;
  onRemove: () => void;
}) {
  if (!state) return null;
  const running = isRunning(state);
  return (
    <>
      {state === "incomplete" ? (
        <SheetAction
          icon="refresh"
          label="Try Saving Again"
          onPress={onRetry}
        />
      ) : null}
      <SheetAction
        icon="removeOffline"
        label={running ? "Stop Saving" : "Remove from Phone"}
        destructive
        onPress={onRemove}
      />
    </>
  );
}
