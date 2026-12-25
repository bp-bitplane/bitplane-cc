import { Duration, Effect } from "effect";
import { backoffDelay } from "./backoff";

const delays = (attempt: number) =>
  Effect.runSync(
    Effect.forEach(Array.from({ length: 50 }), () =>
      Effect.map(backoffDelay(attempt), Duration.toMillis),
    ),
  );

it.each([
  [0, 1],
  [1, 2],
  [2, 4],
  [3, 8],
  [4, 16],
  [5, 30],
  [9, 30],
])("waits 80–100%% of the nominal delay after attempt %i (%i s)", (attempt, seconds) => {
  for (const delay of delays(attempt)) {
    expect(delay).toBeGreaterThanOrEqual(seconds * 800);
    expect(delay).toBeLessThanOrEqual(seconds * 1000);
  }
});

it("jitters its waits", () => {
  expect(new Set(delays(0)).size).toBeGreaterThan(1);
});
