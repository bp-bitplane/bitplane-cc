import { Duration, Effect, Random } from "effect";

const FIRST = Duration.seconds(1);
const MAX = Duration.seconds(30);

// The wait before reconnecting after the `attempt`th failure or drop in a row
// (from 0): 1 s doubling to 30 s, each 80–100% of that so clients that
// dropped together don't retry together.
export const backoffDelay = (attempt: number): Effect.Effect<Duration.Duration> =>
  Effect.map(Random.nextBetween(0.8, 1), (jitter) =>
    Duration.times(Duration.min(Duration.times(FIRST, 2 ** attempt), MAX), jitter),
  );
