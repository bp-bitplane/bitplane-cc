import { Button } from "@bitplane/ui";
import { useState } from "react";
import { type GatewayHelloResult, gatewayHello, type LogEntry } from "./gatewayHello";

export function HelloPanel({ gatewayUrl }: { gatewayUrl: string }) {
  const [log, setLog] = useState<LogEntry[]>([]);
  const [result, setResult] = useState<GatewayHelloResult>();
  const [running, setRunning] = useState(false);

  const sayHello = async () => {
    setLog([]);
    setResult(undefined);
    setRunning(true);
    try {
      setResult(await gatewayHello(gatewayUrl, (entry) => setLog((log) => [...log, entry])));
    } catch {
      // Already in the log.
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="flex w-full max-w-3xl flex-col gap-3">
      <Button onClick={sayHello} disabled={running} className="self-center">
        Say hello to the gateway
      </Button>
      {result && (
        <p className="m-0 text-center">
          protocol {result.protocolVersion} · {result.gateway.name} {result.gateway.version} (
          {result.gateway.mode}) · daemon {result.daemonVersion}
        </p>
      )}
      {log.length > 0 && (
        <ol aria-label="Messages" className="m-0 list-none p-0 text-left font-mono text-xs">
          {log.map((entry, index) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: the log only grows
              key={index}
              className={entry.kind === "error" ? "text-destructive" : "text-muted-foreground"}
            >
              <span className="text-foreground">{entry.kind.padEnd(9)}</span>
              {entry.text}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
