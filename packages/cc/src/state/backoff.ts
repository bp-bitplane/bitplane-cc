import { Duration, Effect, Random } from "effect";

const FIRST = Duration.seconds(1);
const MAX = Duration.seconds(30);

// `attempt` counts from 0. The 80–100% jitter keeps clients that dropped together from
// retrying together.
export const backoffDelay = (attempt: number): Effect.Effect<Duration.Duration> =>
  Effect.map(Random.nextBetween(0.8, 1), (jitter) =>
    Duration.times(Duration.min(Duration.times(FIRST, 2 ** attempt), MAX), jitter),
  );
