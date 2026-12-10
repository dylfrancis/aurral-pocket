import { createListeners } from "@/lib/listeners";

afterEach(() => jest.restoreAllMocks());

it("tells every listener, reporting one that throws, until each stops listening", () => {
  const reported = jest.spyOn(console, "error").mockImplementation(() => {});
  const listeners = createListeners<[change: string]>();
  const heard: string[] = [];
  const failure = new Error("CarPlay went away");
  listeners.add(() => {
    throw failure;
  });
  const stop = listeners.add((change) => heard.push(change));

  expect(() => listeners.emit("signedOut")).not.toThrow();
  stop();
  listeners.emit("signedIn");

  expect(heard).toEqual(["signedOut"]);
  expect(reported).toHaveBeenCalledWith(failure);
});

it("tells only the listeners there were when it was called", () => {
  const listeners = createListeners();
  const heard: string[] = [];
  listeners.add(() => {
    heard.push("first");
    listeners.add(() => heard.push("added"));
  });

  listeners.emit();

  expect(heard).toEqual(["first"]);
});
