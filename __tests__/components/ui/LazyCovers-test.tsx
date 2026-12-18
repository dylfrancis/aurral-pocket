import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import {
  LazyCoversPage,
  LazyCoversPanel,
  NearCovers,
  RailScroll,
  useCoversNear,
} from "@/components/ui/LazyCovers";

function Card({ name }: { name: string }) {
  return <Text>{`${name}: ${useCoversNear() ? "loads" : "waits"}`}</Text>;
}

const page = { subscribe: () => () => {}, active: true };

function Rail() {
  return (
    <RailScroll cardWidth={150}>
      {Array.from({ length: 8 }, (_, index) => (
        <Card key={index} name={`Card ${index}`} />
      ))}
    </RailScroll>
  );
}

function rail() {
  const root = screen.root;
  if (!root) throw new Error("Nothing rendered");
  return root;
}

const loading = () =>
  screen
    .getAllByText(/^Card \d: loads$/)
    .map((card) => String(card.props.children).split(":")[0]);

describe("RailScroll", () => {
  it("loads a card's covers once it comes near the rail's edge", async () => {
    await render(
      <LazyCoversPage page={page}>
        <Rail />
      </LazyCoversPage>,
    );
    expect(screen.queryAllByText(/loads$/)).toHaveLength(0);

    // 390 wide: cards start every 162 from 16, and load within 240 of the edge.
    await fireEvent(rail(), "layout", {
      nativeEvent: { layout: { width: 390 } },
    });
    expect(loading()).toEqual(["Card 0", "Card 1", "Card 2", "Card 3"]);

    await fireEvent.scroll(rail(), {
      nativeEvent: {
        contentOffset: { x: 324 },
        layoutMeasurement: { width: 390 },
      },
    });
    expect(loading()).toHaveLength(6);

    // Scrolling back keeps what already loaded.
    await fireEvent.scroll(rail(), {
      nativeEvent: {
        contentOffset: { x: 0 },
        layoutMeasurement: { width: 390 },
      },
    });
    expect(loading()).toHaveLength(6);
  });

  it("loads every card at once outside a lazy page", async () => {
    await render(<Rail />);
    expect(screen.queryAllByText(/waits$/)).toHaveLength(0);
  });
});

describe("LazyCoversPanel", () => {
  it("holds a hidden tab's covers until the tab shows", async () => {
    const tab = (active: boolean) => (
      <LazyCoversPage page={page}>
        <LazyCoversPanel active={active}>
          <NearCovers>
            <Card name="Row" />
          </NearCovers>
        </LazyCoversPanel>
      </LazyCoversPage>
    );
    await render(tab(false));
    expect(screen.getByText("Row: waits")).toBeTruthy();

    await screen.rerender(tab(true));
    expect(screen.getByText("Row: loads")).toBeTruthy();
  });
});
