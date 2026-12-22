import { Badge, Button, buttonVariants, cn } from "@bitplane/ui";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Feature from "@site/src/components/Feature";
import {
  AgentsWindow,
  HeroWindow,
  HostsWindow,
  PlanesWindow,
  SessionsWindow,
} from "@site/src/components/Windows";
import Layout from "@theme/Layout";

const REPO = "https://github.com/bp-bitplane/bitplane-cc";
const LARGE = "h-10 px-5 text-lg";

export default function Home() {
  const { siteConfig } = useDocusaurusContext();
  return (
    <Layout description={DESCRIPTION}>
      <main className="mx-auto w-full max-w-7xl px-4 sm:px-8">
        <header className="pt-16 pb-16 text-center lg:pt-24 lg:pb-24">
          <h1 className="mx-auto mb-5 max-w-4xl text-hero font-semibold tracking-tight text-balance">
            {siteConfig.tagline}
          </h1>
          <p className="mx-auto mb-8 max-w-2xl text-lead text-balance text-muted-foreground">
            {DESCRIPTION}
          </p>
          <div className="mb-4 flex flex-wrap items-center justify-center gap-3">
            <Link
              className={cn(
                buttonVariants({ variant: "primary" }),
                LARGE,
                "hover:text-primary-foreground hover:no-underline",
              )}
              to={REPO}
            >
              View on GitHub
            </Link>
            <span className="flex items-center gap-2">
              <Button variant="outline" className={LARGE} disabled>
                Install
              </Button>
              <Badge>Coming soon</Badge>
            </span>
          </div>
          <p className="mb-12 text-base text-muted-foreground lg:mb-16">
            Preview:{" "}
            <Link className="text-primary underline" to={`${REPO}#development`}>
              build from source
            </Link>{" "}
            on macOS or Linux.
          </p>
          <HeroWindow />
        </header>

        <Feature term="Planes" title="One change, every repo it touches" visual={<PlanesWindow />}>
          <p>
            A plane is a named set of git worktrees, one per project, living in one directory.
            Create one for each piece of work, and every session you open starts inside it.
          </p>
          <p>
            Your agent sees all the repos the change needs, and its worktrees are separate from the
            other work you have open on them.
          </p>
        </Feature>

        <Feature flip term="Agents" title="See which agent needs you" visual={<AgentsWindow />}>
          <p>
            Every Claude Code tab shows whether its agent is busy, idle or waiting for an answer.
            There is nothing to install in your Claude settings.
          </p>
          <p>
            Recent lists the sessions of all your planes in one place, the agent that finished last
            on top.
          </p>
        </Feature>

        <Feature
          term="Sessions"
          title="Sessions that outlive the window"
          visual={<SessionsWindow />}
        >
          <p>
            Quit the app and your sessions keep running. Open it again and every tab is back, with
            its scrollback.
          </p>
          <p>
            When Claude Code exits, its tab stays. Resume picks the conversation up where it ended.
          </p>
        </Feature>

        <Feature flip term="Hosts" title="Every host in one sidebar" visual={<HostsWindow />}>
          <p>
            Planes on your laptop, a dev box and a GPU server sit side by side, each host with its
            own icon and colour.
          </p>
          <p>A remote session opens in a tab like any other, and runs where the plane lives.</p>
        </Feature>

        <section className="border-t py-16 text-center lg:py-24">
          <h2 className="mb-4 text-title font-semibold tracking-tight">Built on bitplane</h2>
          <p className="mx-auto mb-8 max-w-2xl text-body text-balance text-muted-foreground">
            Command Center is one client of bitplane, the infrastructure for AI agents underneath
            it: planes, sessions and the gateway that reaches your hosts.
          </p>
          <Link
            className={cn(
              buttonVariants({ variant: "outline" }),
              LARGE,
              "text-foreground hover:text-foreground hover:no-underline",
            )}
            to="https://bitplane.cloud"
          >
            Explore bitplane
          </Link>
        </section>
      </main>
    </Layout>
  );
}

const DESCRIPTION =
  "Command Center is a desktop app for running agents side by side, each in its own set of git worktrees, on your machine or any host you can reach.";
