// @vitest-environment node
import { Effect, Layer, SubscriptionRef } from "effect";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import type { DaemonState, DaemonStateData } from "../state/DaemonState";
import { DaemonStates } from "../state/DaemonStates";
import { daemonStateAtom, runtime } from "./atoms";

it("follows a host's new daemon state once it's re-added", async () => {
  const first = fakeDaemon("first");
  const second = fakeDaemon("second");
  const states = Effect.runSync(
    SubscriptionRef.make<ReadonlyMap<string, DaemonState>>(new Map([["box", first]])),
  );
  const registry = AtomRegistry.make({
    initialValues: [
      Atom.initialValue(runtime.layer, Layer.succeed(DaemonStates, { state: states })),
    ],
  });
  const atom = daemonStateAtom("box");
  registry.mount(atom);

  await until(registry, atom, (data) => reasonOf(data) === "first");

  Effect.runSync(SubscriptionRef.set(states, new Map()));
  Effect.runSync(SubscriptionRef.set(states, new Map([["box", second]])));
  await until(registry, atom, (data) => reasonOf(data) === "second");
});

// A daemon state with only its `ref`, told apart by its planes' `reason`.
const fakeDaemon = (reason: string) =>
  ({
    ref: Effect.runSync(
      SubscriptionRef.make<DaemonStateData>({
        hello: undefined,
        sessions: undefined,
        agents: undefined,
        kinds: undefined,
        jobs: undefined,
        planes: { kind: "unavailable", reason },
        jobLog: undefined,
        adjutant: undefined,
      }),
    ),
  }) as unknown as DaemonState;

const reasonOf = (data: DaemonStateData | undefined) =>
  data?.planes?.kind === "unavailable" ? data.planes.reason : undefined;

// Resolves once the atom's value satisfies `ok`, failing after a second.
const until = <A>(
  registry: AtomRegistry.AtomRegistry,
  atom: Atom.Atom<AsyncResult.AsyncResult<A, unknown>>,
  ok: (value: A) => boolean,
) =>
  vi.waitFor(() => {
    const result = registry.get(atom);
    expect(AsyncResult.isSuccess(result) && ok(result.value)).toBe(true);
  });
