import { fireEvent, render, within } from "@testing-library/react-native";
import { RecentSearches } from "@/components/search/RecentSearches";

const entry = { type: "query", text: "Radiohead" } as const;

it("removes a search with a button outside the row that opens it", async () => {
  const onSelect = jest.fn();
  const onRemove = jest.fn();
  const { getByRole } = await render(
    <RecentSearches
      searches={[entry]}
      onSelect={onSelect}
      onRemove={onRemove}
      onClear={() => {}}
    />,
  );

  // Inside it, VoiceOver couldn't reach the button and would add its name to
  // the row's.
  const row = getByRole("button", { name: "Radiohead" });
  expect(within(row).queryByLabelText("Remove Radiohead")).toBeNull();

  await fireEvent.press(getByRole("button", { name: "Remove Radiohead" }));
  expect(onRemove).toHaveBeenCalledWith(entry);
  expect(onSelect).not.toHaveBeenCalled();

  await fireEvent.press(row);
  expect(onSelect).toHaveBeenCalledWith(entry);
});
