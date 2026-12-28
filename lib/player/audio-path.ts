import type { readAudioPath } from "@/lib/player/player";
export type OutputReading = NonNullable<
  Awaited<ReturnType<typeof readAudioPath>>
>;

export function processingLabels(output: OutputReading): string[] {
  const effects: string[] = [];
  if (output.playerVolume === 0) effects.push("Muted");
  else if (output.playerVolume > 0 && output.playerVolume !== 1) {
    effects.push(
      `${(20 * Math.log10(output.playerVolume)).toFixed(1)} dB gain`,
    );
  }
  if (output.boostDb > 0)
    effects.push(`+${output.boostDb.toFixed(1)} dB boost`);
  if (output.equalized) effects.push("EQ active");
  if (output.speed > 0 && output.speed !== 1)
    effects.push(`${output.speed}× speed`);
  return effects;
}
