import type { readAudioPath } from "@/lib/player/player";
import type { StreamFormat } from "@/lib/player/player-store";
import type { AudioQuality } from "@/lib/player/audio-format";

export type OutputReading = NonNullable<
  Awaited<ReturnType<typeof readAudioPath>>
>;

type Path = {
  ios: boolean;
  source: AudioQuality;
  stream: StreamFormat | null;
  output: OutputReading | null;
  transcoded: boolean;
  remote: boolean;
  playing: boolean;
};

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

/** Compare the decoded source samples with the observable playback stages.
 * Matching formats cannot establish sample identity at the DAC. */
export function assessPath({
  ios,
  source,
  stream,
  output,
  transcoded,
  remote,
  playing,
}: Path) {
  if (remote)
    return {
      changed: false,
      reason:
        "The receiver handles playback. Its processing and output format are unavailable.",
    };
  if (!playing)
    return {
      changed: false,
      reason: "Resume playback to check the active audio path.",
    };
  const changes: string[] = [];
  if (transcoded)
    changes.push("The playing copy was transcoded to a lossy format.");
  if (
    source.sampleRate &&
    stream?.sampleRate &&
    source.sampleRate !== stream.sampleRate
  ) {
    changes.push("The stream and source have different sample rates.");
  }
  // iOS reports the shared session. Android reports the player’s AudioTrack.
  if (
    !ios &&
    stream?.sampleRate &&
    output?.sampleRate &&
    stream.sampleRate !== output.sampleRate
  ) {
    changes.push(
      `The sample rate changes from ${stream.sampleRate / 1000} to ${output.sampleRate / 1000} kHz.`,
    );
  }
  if (
    (source.bitsPerSample &&
      stream?.bitsPerSample &&
      source.bitsPerSample > stream.bitsPerSample) ||
    (!ios &&
      stream?.bitsPerSample &&
      output?.bitsPerSample &&
      stream.bitsPerSample > output.bitsPerSample)
  ) {
    changes.push("Bit depth is reduced along the path.");
  }
  if (output && processingLabels(output).length)
    changes.push("Player processing changes the samples.");
  if (changes.length) return { changed: true, reason: changes.join(" ") };
  if (output?.transport.includes("Bluetooth"))
    return {
      changed: false,
      reason:
        "The Bluetooth encoder and receiver can change the audio. The final signal is unavailable.",
    };
  if (output?.transport.includes("AirPlay"))
    return {
      changed: false,
      reason:
        "AirPlay receiver processing and the final signal are unavailable.",
    };
  if (!stream?.sampleRate || !output || (!ios && !output.sampleRate))
    return {
      changed: false,
      reason: "The player could not measure every stage of this route.",
    };
  if (!ios && output.systemVolume >= 0 && output.systemVolume < 1)
    return {
      changed: false,
      reason:
        "Sample rates match. System volume is below maximum and may change the samples.",
    };
  if (!source.sampleRate || !source.bitsPerSample || !stream.bitsPerSample)
    return {
      changed: false,
      reason: "Source or stream quality is incomplete.",
    };
  return {
    changed: false,
    likely: true,
    reason:
      "Source and stream rates match, bit depth is preserved, and no player processing was detected.",
  };
}
