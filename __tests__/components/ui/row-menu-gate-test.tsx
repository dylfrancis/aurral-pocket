import { useEffect } from "react";
import { AccessibilityInfo, Text, type ListViewToken } from "react-native";
import { act, render, renderHook, screen } from "@testing-library/react-native";
import {
  useRowMenuGate,
  useRowMenuReady,
  type RowMenuGate,
} from "@/components/ui/row-menu-gate";

let gate: RowMenuGate;
let menusMounted: string[];

function Menu({ id }: { id: string }) {
  useEffect(() => {
    menusMounted.push(id);
  }, [id]);
  return <Text>{`${id}: menu`}</Text>;
}

function Row({ id }: { id: string }) {
  const { ready } = useRowMenuReady(gate, id);
  return ready ? <Menu id={id} /> : <Text>{`${id}: button`}</Text>;
}

/**
 * Cells as the reorderable list keys them: a moved row comes back as
 * "a#1", a new cell for the same song.
 */
function List({ cells }: { cells: string[] }) {
  return cells.map((cell) => <Row key={cell} id={cell.split("#")[0]} />);
}

/** What the list reports as it scrolls: the rows now on screen. */
const showRows = (...keys: string[]) =>
  act(() =>
    gate.onViewableItemsChanged({
      viewableItems: keys.map((key, index): ListViewToken => ({
        key,
        index,
        item: key,
        isViewable: true,
      })),
    }),
  );

const wait = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

const makeGate = async () => {
  gate = (await renderHook(() => useRowMenuGate())).result.current;
};

beforeEach(() => {
  jest.useFakeTimers();
  menusMounted = [];
});
afterEach(() => jest.useRealTimers());

describe("row menu gate", () => {
  it("mounts menus only for the rows still on screen once the list keeps still", async () => {
    await makeGate();
    await render(<List cells={["a", "b", "c"]} />);

    await showRows("a", "b");
    await wait(200);
    // Still moving: the rows on screen change before the list settles.
    await showRows("b", "c");
    await wait(200);
    expect(screen.getByText("b: button")).toBeTruthy();

    await wait(50);
    expect(screen.getByText("a: button")).toBeTruthy();
    expect(screen.getByText("b: menu")).toBeTruthy();
    expect(screen.getByText("c: menu")).toBeTruthy();
  });

  it("gives a row the list draws again after a drag its menu back once it settles", async () => {
    await makeGate();
    await render(<List cells={["a", "b"]} />);
    await showRows("a", "b");
    await wait(250);
    expect(menusMounted).toEqual(["a", "b"]);

    // The drop draws the moved row again as a new cell, in one go, while the
    // rows on screen stay the same.
    await screen.rerender(<List cells={["b", "a#1"]} />);
    expect(screen.getByText("a: button")).toBeTruthy();
    expect(menusMounted).toEqual(["a", "b"]);

    await wait(250);
    expect(screen.getByText("a: menu")).toBeTruthy();
    expect(menusMounted).toEqual(["a", "b", "a"]);
  });

  it("gives every row its menu while a screen reader runs", async () => {
    let answer!: (on: boolean) => void;
    jest.mocked(AccessibilityInfo.isScreenReaderEnabled).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await makeGate();
    await render(<List cells={["a", "b"]} />);
    expect(screen.getByText("a: button")).toBeTruthy();

    // The list hasn't reported any rows on screen yet.
    await act(async () => answer(true));
    expect(screen.getByText("a: menu")).toBeTruthy();
    expect(screen.getByText("b: menu")).toBeTruthy();

    await screen.rerender(<List cells={["a", "b", "c"]} />);
    expect(screen.getByText("c: menu")).toBeTruthy();
  });
});
