import { File, Paths } from "expo-file-system";

/**
 * The player's recovery decisions, for a bug report: the engine's log and the
 * facade's own notes in one. Lines hold ids, seconds and reasons, never a URL,
 * a token or a title.
 */

const LINES_KEPT = 200;
const SAVE_DELAY_MS = 1_000;
const ENGINE_LOG = "player-engine.log";
const APP_LOG = "player-app.log";

let lines: string[] = [];
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let earlierLinesLoaded: Promise<void> | null = null;

function logFile(name: string): File {
  return new File(Paths.cache, name);
}

async function readLines(name: string): Promise<string[]> {
  try {
    const file = logFile(name);
    if (!file.exists) return [];
    return (await file.text()).split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

function loadEarlierLines(): Promise<void> {
  earlierLinesLoaded ??= readLines(APP_LOG).then((saved) => {
    lines = [...saved, ...lines].slice(-LINES_KEPT);
  });
  return earlierLinesLoaded;
}

function saveSoon(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void loadEarlierLines()
      .then(() => logFile(APP_LOG).write(`${lines.join("\n")}\n`))
      .catch(() => {});
  }, SAVE_DELAY_MS);
}

/** Note a decision the facade made. Never throws. */
export function notePlayer(message: string): void {
  lines.push(`${new Date().toISOString()} app ${message}`);
  if (lines.length > LINES_KEPT) lines = lines.slice(-LINES_KEPT);
  saveSoon();
}

/** Both logs in time order, oldest first. Empty when nothing was noted. */
export async function readPlayerLog(): Promise<string> {
  await loadEarlierLines().catch(() => {});
  const engine = await readLines(ENGINE_LOG);
  // Each line starts with an ISO time, which sorts as text. Lines of the same
  // millisecond stay in the order they were noted.
  const timeOf = (line: string) => line.slice(0, line.indexOf(" "));
  return [...engine, ...lines]
    .sort((a, b) => timeOf(a).localeCompare(timeOf(b)))
    .join("\n");
}
