import { File, Paths } from "expo-file-system";
import {
  resetFileSystem,
  writeFakeText,
} from "@/test-support/expo-file-system";

const ENGINE_LOG = new File(Paths.cache, "player-engine.log").uri;

type PlayerLog = typeof import("@/lib/player/player-log");

function freshLog(): PlayerLog {
  let log!: PlayerLog;
  jest.isolateModules(() => {
    log = require("@/lib/player/player-log");
  });
  return log;
}

describe("player log", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-08T10:00:00.000Z"));
    resetFileSystem();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("puts the engine's lines and the app's in time order", async () => {
    writeFakeText(
      ENGINE_LOG,
      "2026-12-08T09:59:59.000Z ios stream restart track=7 at=61s\n" +
        "2026-12-08T10:00:01.000Z ios item failed track=7\n",
    );
    const log = freshLog();
    log.notePlayer("conversion stream stopped entry=7 at=61s restarts=0");

    expect((await log.readPlayerLog()).split("\n")).toEqual([
      "2026-12-08T09:59:59.000Z ios stream restart track=7 at=61s",
      "2026-12-08T10:00:00.000Z app conversion stream stopped entry=7 at=61s restarts=0",
      "2026-12-08T10:00:01.000Z ios item failed track=7",
    ]);
  });

  it("keeps an earlier run's lines and only the newest 200", async () => {
    writeFakeText(ENGINE_LOG, "");
    const first = freshLog();
    first.notePlayer("network offline");
    await jest.advanceTimersByTimeAsync(1_000);
    expect(await freshLog().readPlayerLog()).toMatch(/network offline$/);

    jest.setSystemTime(new Date("2026-12-08T11:00:00.000Z"));
    const second = freshLog();
    for (let index = 0; index < 200; index++)
      second.notePlayer(`note ${index}`);
    const kept = (await second.readPlayerLog()).split("\n");

    expect(kept).toHaveLength(200);
    expect(kept.some((line) => line.endsWith("network offline"))).toBe(false);
    expect(kept.at(-1)).toMatch(/note 199$/);
  });

  it("reads as empty when nothing was noted", async () => {
    expect(await freshLog().readPlayerLog()).toBe("");
  });
});
