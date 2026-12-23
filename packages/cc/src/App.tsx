import { EmptyState } from "@bitplane/ui/patterns";
import { HelloPanel } from "./hello/HelloPanel";

export function App({ gatewayUrl }: { gatewayUrl: string }) {
  return (
    <main className="flex h-full bg-background text-foreground">
      <EmptyState title="bitplane Command Center" actions={<HelloPanel gatewayUrl={gatewayUrl} />}>
        <p className="m-0 text-muted-foreground">
          Gateway: <code>{gatewayUrl}</code>
        </p>
      </EmptyState>
    </main>
  );
}
