import { Duration, Effect, Latch, Random, Ref } from "effect";

const FIRST = Duration.seconds(1);
const MAX = Duration.seconds(30);

// `attempt` counts from 0. The 80–100% jitter keeps clients that dropped together from
// retrying together.
export const backoffDelay = (attempt: number): Effect.Effect<Duration.Duration> =>
  Effect.map(Random.nextBetween(0.8, 1), (jitter) =>
    Duration.times(Duration.min(Duration.times(FIRST, 2 ** attempt), MAX), jitter),
  );

// The waits between a reconnect loop's passes. `wait` sleeps the next delay; `reset` starts the
// delays again from the first; `retryNow` does both and ends the wait under way.
export const makeBackoff = Effect.gen(function* () {
  const attempts = yield* Ref.make(0);
  const trigger = yield* Latch.make(false);
  const reset = Ref.set(attempts, 0);
  return {
    wait: Effect.gen(function* () {
      const delay = yield* backoffDelay(yield* Ref.getAndUpdate(attempts, (n) => n + 1));
      yield* Effect.raceFirst(Effect.sleep(delay), trigger.await);
    }),
    reset,
    retryNow: Effect.andThen(reset, trigger.release),
  };
});
