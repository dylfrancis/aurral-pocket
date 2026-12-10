import { createSerialQueue } from "@/lib/serial-queue";

it("starts each task once the one before settles, and a failure reaches only its caller", async () => {
  const inTurn = createSerialQueue();
  const order: string[] = [];
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));

  void inTurn(async () => {
    await held;
    order.push("first");
  });
  const second = inTurn(() => {
    order.push("second");
    throw new Error("refused");
  });
  const third = inTurn(() => {
    order.push("third");
    return 3;
  });

  await new Promise(setImmediate);
  expect(order).toEqual([]);
  release();
  await expect(second).rejects.toThrow("refused");
  await expect(third).resolves.toBe(3);
  expect(order).toEqual(["first", "second", "third"]);
});
