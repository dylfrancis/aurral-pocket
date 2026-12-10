/** Who hears about a change, each told in the order they started listening. */
export type Listeners<Args extends unknown[] = []> = {
  /** Starts telling `listener`, and returns how to stop. */
  add(listener: (...args: Args) => void): () => void;
  /**
   * Tells the listeners there were when it was called. One that throws is
   * reported and skipped, so it can't keep the rest from hearing or fail the
   * change that told them.
   */
  emit(...args: Args): void;
};

export function createListeners<
  Args extends unknown[] = [],
>(): Listeners<Args> {
  const listeners = new Set<(...args: Args) => void>();
  return {
    add(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(...args) {
      for (const listener of [...listeners]) {
        try {
          listener(...args);
        } catch (error) {
          console.error(error);
        }
      }
    },
  };
}
