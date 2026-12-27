// PROTOTYPE: fake people, projects, conversations and reports for Conflux's rough draft (cc#130).
import type { ReactNode } from "react";

export interface Person {
  id: string;
  name: string;
  initials: string;
  color: string;
}

export const PEOPLE: Record<string, Person> = {
  you: { id: "you", name: "You", initials: "SK", color: "var(--host-1)" },
  marek: { id: "marek", name: "Marek", initials: "MV", color: "var(--host-3)" },
  jana: { id: "jana", name: "Jana", initials: "JH", color: "var(--host-2)" },
  priya: { id: "priya", name: "Priya", initials: "PR", color: "var(--host-4)" },
};

export interface Step {
  verb: string;
  target: string;
}
export interface Option {
  label: string;
  description?: string;
  input?: boolean;
}
export interface Answer {
  by: string;
  text: string;
}
export type Item =
  | { type: "message"; author: string; text: string }
  | { type: "say"; text: ReactNode }
  /** `shown`: how many of its steps are done; it runs until all are. */
  | { type: "work"; doing: string; done: string; steps: Step[]; shown: number }
  | { type: "projects"; names: string[] }
  | { type: "question"; title: string; options: Option[]; answer?: Answer }
  | { type: "approval"; title: string; detail: string; raw: string; answer?: Answer }
  | { type: "report"; report: ReportId };

export type Ask = Extract<Item, { type: "question" | "approval" }>;
export type Work = Extract<Item, { type: "work" }>;

export interface Conversation {
  id: string;
  title: string;
  owner: string;
  when: string;
  items: Item[];
  /** What the fake agent does next, one item per tick. */
  script: Item[];
  unread?: boolean;
  stopped?: boolean;
}

const steps = (verb: string, ...targets: string[]): Step[] =>
  targets.map((target) => ({ verb, target }));
const work = (doing: string, done: string, list: Step[]): Item => ({
  type: "work",
  doing,
  done,
  steps: list,
  shown: 0,
});
const OTHER: Option = { label: "Something else…", input: true };

const RESEARCH: Item[] = [
  {
    type: "message",
    author: "you",
    text: "Why do so many customers give up at checkout? Look at the last three months.",
  },
  { type: "say", text: "I'll see how checkout works first, then check it against the numbers." },
  work("Looking for the right projects", "Found the right projects", [
    { verb: "Listed", target: "all 23 projects" },
    { verb: "Read", target: "what web-shop is for" },
    { verb: "Read", target: "what payments-api is for" },
  ]),
  { type: "projects", names: ["web-shop", "payments-api"] },
  work("Reading files", "Read 12 files", [
    ...steps(
      "Read",
      "checkout/CartSummary.tsx",
      "checkout/DeliveryStep.tsx",
      "checkout/PaymentStep.tsx",
      "checkout/AccountStep.tsx",
      "checkout/validation.ts",
      "checkout/events.ts",
      "payments/authorize.ts",
      "payments/retry.ts",
      "payments/providers/card.ts",
      "payments/providers/bank.ts",
      "docs/checkout-flow.md",
      "docs/analytics-events.md",
    ),
  ]),
  {
    type: "message",
    author: "marek",
    text: "The payment step felt slower after the October release, might be worth a look.",
  },
  { type: "say", text: "Thanks Marek, I'll compare the time before and after that release." },
  {
    type: "question",
    title: "Which customers should I focus on?",
    options: [
      { label: "Everyone", description: "All 41,200 checkouts since October" },
      { label: "New customers", description: "They give up twice as often" },
      { label: "People on a phone", description: "64% of all visits" },
      OTHER,
    ],
  },
  {
    type: "approval",
    title: "Read from the analytics database?",
    detail: "It reads three months of checkout events. It changes nothing.",
    raw: "analytics query --from 2026-10-01 --to 2026-12-27 checkout_events.sql",
  },
  work("Querying analytics", "Ran 4 analytics queries", [
    { verb: "Counted", target: "checkouts by step" },
    { verb: "Compared", target: "phones and computers" },
    { verb: "Compared", target: "before and after the October release" },
    { verb: "Counted", target: "payment errors by provider" },
  ]),
  {
    type: "say",
    text: "Most people leave at the account step, not at payment. Marek was right that payment got slower, but it explains only a small part.",
  },
  { type: "report", report: "checkout" },
];

const REVIEW: Item[] = [
  {
    type: "message",
    author: "you",
    text: "Can you review the new refund flow before we ship it? github.com/northwind/payments-api/pull/482",
  },
  { type: "projects", names: ["payments-api", "handbook"] },
  work("Reading the change", "Read the change, 9 files", [
    ...steps(
      "Read",
      "refunds/create.ts",
      "refunds/partial.ts",
      "refunds/limits.ts",
      "refunds/notify.ts",
      "refunds/create.test.ts",
    ),
  ]),
  work("Checking it against the refund policy", "Checked it against the refund policy", [
    { verb: "Read", target: "handbook/refund-policy.md" },
    { verb: "Searched", target: "“14 days” in payments-api" },
    { verb: "Ran", target: "the refund tests, 31 passed" },
  ]),
  {
    type: "message",
    author: "jana",
    text: "Please check partial refunds too, support gets a lot of those.",
  },
  work("Checking partial refunds", "Checked partial refunds", [
    { verb: "Read", target: "refunds/partial.ts" },
    { verb: "Tried", target: "two partial refunds on one order" },
  ]),
  {
    type: "say",
    text: "One real problem: two partial refunds can add up to more than the customer paid. The rest is fine.",
  },
  { type: "report", report: "refunds" },
  {
    type: "approval",
    title: "Post this review on the pull request?",
    detail: "Everyone who follows the pull request will see it and get a notification.",
    raw: "gh pr comment 482 --repo northwind/payments-api --body-file review.md",
  },
  work("Posting the review", "Posted the review", [
    { verb: "Commented", target: "on pull request 482" },
  ]),
  { type: "say", text: "Done, the review is on the pull request." },
];

const PLAN: Item[] = [
  {
    type: "message",
    author: "you",
    text: "Make a plan for moving our emails to the new provider.",
  },
  { type: "projects", names: ["mailer", "web-shop"] },
  work("Finding every email we send", "Found the 17 emails we send", [
    { verb: "Searched", target: "“sendMail” in mailer" },
    { verb: "Searched", target: "“sendMail” in web-shop" },
    { verb: "Read", target: "mailer/templates (17 files)" },
  ]),
  {
    type: "say",
    text: "You send 17 different emails. Four of them, such as password resets, can't be late or lost, so the order of the move matters.",
  },
  {
    type: "question",
    title: "When does the move have to be finished?",
    options: [
      { label: "By the end of January", description: "The old contract ends on 31 January" },
      { label: "By the end of March", description: "Costs two more months of the old provider" },
      { label: "No deadline", description: "I'll plan for the lowest risk" },
      OTHER,
    ],
  },
  work("Writing the plan", "Wrote the plan", [
    { verb: "Ordered", target: "17 emails by risk" },
    { verb: "Wrote", target: "email-move-plan.md" },
  ]),
  { type: "say", text: "Here is the plan. It moves the harmless emails first." },
  { type: "report", report: "emails" },
];

const DECEMBER: Item[] = [
  {
    type: "message",
    author: "you",
    text: "What changed for customers in December? I need it for the newsletter.",
  },
  { type: "say", text: "I'll go through what was released and keep only what a customer notices." },
  { type: "projects", names: ["web-shop", "mobile-app", "payments-api"] },
  work("Reading December's releases", "Read 8 releases", [
    ...steps(
      "Read",
      "web-shop, 2 December",
      "web-shop, 9 December",
      "web-shop, 16 December",
      "mobile-app 5.1",
      "mobile-app 5.2",
      "payments-api, 4 December",
      "payments-api, 11 December",
      "payments-api, 18 December",
    ),
  ]),
  work("Sorting 64 changes", "Sorted 64 changes", [
    { verb: "Dropped", target: "41 internal changes" },
    { verb: "Grouped", target: "23 changes customers notice" },
    { verb: "Checked", target: "how each one looks in the shop" },
    { verb: "Checked", target: "which countries have it" },
    { verb: "Read", target: "handbook/tone-of-voice.md" },
    { verb: "Wrote", target: "december.md" },
  ]),
  { type: "say", text: "Three things are worth a place in the newsletter." },
  { type: "report", report: "december" },
];

const SHIPPING: Item[] = [
  { type: "message", author: "marek", text: "How do we calculate shipping prices?" },
  { type: "projects", names: ["web-shop"] },
  work("Reading files", "Read 3 files", [
    ...steps("Read", "shipping/price.ts", "shipping/zones.ts", "docs/shipping.md"),
  ]),
  {
    type: "say",
    text: "By weight and zone. There are four zones, and each has a base price plus a price per started kilogram. Orders over €60 ship free, except to zone 4.",
  },
];

const HELP: Item[] = [
  { type: "message", author: "jana", text: "Which of our help pages are out of date?" },
  { type: "projects", names: ["help-center", "web-shop"] },
  work("Comparing pages with the shop", "Compared 58 pages with the shop", [
    { verb: "Read", target: "58 help pages" },
    { verb: "Compared", target: "them with web-shop" },
  ]),
  {
    type: "question",
    title: "9 pages are out of date. Should I rewrite them?",
    options: [
      { label: "Only list them" },
      { label: "Rewrite them as drafts", description: "Nothing gets published" },
      OTHER,
    ],
  },
  { type: "say", text: "All right, I'll have that for you shortly." },
];

const PASSKEYS: Item[] = [
  { type: "message", author: "priya", text: "Compare passkey providers for our sign-in." },
  { type: "projects", names: ["accounts"] },
  work(
    "Searching the web",
    "Read 14 web pages",
    steps("Read", ...Array.from({ length: 14 }, (_, i) => `result ${i + 1}`)),
  ),
  { type: "say", text: "Two providers fit. Both work with the accounts you have today." },
];

/** The first `count` items as the past, with work done and asks answered, except for the last one. */
function seed(
  base: Pick<Conversation, "id" | "title" | "owner" | "when" | "unread">,
  all: Item[],
  count = all.length,
): Conversation {
  const items = all.slice(0, count).map((item, i): Item => {
    const last = i === count - 1;
    if (item.type === "work") return { ...item, shown: last ? 2 : item.steps.length };
    if (item.type === "question" && !last)
      return { ...item, answer: { by: base.owner, text: item.options[0]?.label ?? "" } };
    if (item.type === "approval" && !last)
      return { ...item, answer: { by: "marek", text: "Allow" } };
    return item;
  });
  return { ...base, items, script: all.slice(count) };
}

export const seedConversations = (): Conversation[] => [
  seed(
    { id: "emails", title: "Move our emails to the new provider", owner: "you", when: "5 min" },
    PLAN,
    5,
  ),
  seed(
    { id: "refunds", title: "Review the new refund flow", owner: "you", when: "12 min" },
    REVIEW,
    9,
  ),
  seed(
    { id: "december", title: "What changed in December", owner: "you", when: "now" },
    DECEMBER,
    4,
  ),
  seed(
    {
      id: "checkout",
      title: "Why customers give up at checkout",
      owner: "you",
      when: "1 h",
      unread: true,
    },
    RESEARCH,
  ),
  seed({ id: "help", title: "Outdated help pages", owner: "jana", when: "20 min" }, HELP, 4),
  seed(
    { id: "passkeys", title: "Compare passkey providers", owner: "priya", when: "now" },
    PASSKEYS,
    3,
  ),
  seed(
    {
      id: "shipping",
      title: "How we calculate shipping prices",
      owner: "marek",
      when: "Yesterday",
    },
    SHIPPING,
  ),
];

/** What a new conversation plays, whatever the user wrote. */
export function scriptFor(task: TaskId | undefined): Item[] {
  const all = task === "review" ? REVIEW : task === "plan" ? PLAN : RESEARCH;
  return all.slice(1);
}

export type TaskId = "research" | "review" | "plan" | "explain";
export interface Task {
  id: TaskId;
  name: string;
  description: string;
  starter: string;
  fields: { label: string; placeholder: string; long?: boolean }[];
}

export const TASKS: Task[] = [
  {
    id: "research",
    name: "Research",
    description: "Answer a question from our projects, data and the web",
    starter: "Find out ",
    fields: [
      {
        label: "What do you want to know?",
        placeholder: "Why do customers give up at checkout?",
        long: true,
      },
      { label: "What is it for?", placeholder: "A decision, a newsletter, a meeting…" },
    ],
  },
  {
    id: "review",
    name: "Review a change",
    description: "Look for problems before something ships",
    starter: "Review this change: ",
    fields: [
      { label: "Link to the change", placeholder: "https://github.com/…/pull/482" },
      { label: "Anything to look at closely?", placeholder: "Partial refunds", long: true },
    ],
  },
  {
    id: "plan",
    name: "Make a plan",
    description: "Break work into steps, with the risks",
    starter: "Make a plan for ",
    fields: [
      {
        label: "What should be done?",
        placeholder: "Move our emails to the new provider",
        long: true,
      },
      { label: "By when?", placeholder: "End of January" },
    ],
  },
  {
    id: "explain",
    name: "Explain how it works",
    description: "How a part of our product behaves, in plain words",
    starter: "Explain how ",
    fields: [
      { label: "What should be explained?", placeholder: "How shipping prices work", long: true },
    ],
  },
];

export type ReportId = "checkout" | "refunds" | "emails" | "december";
export const REPORTS: Record<ReportId, { title: string; summary: string; body: ReactNode }> = {
  checkout: {
    title: "Why customers give up at checkout",
    summary: "Most leave when asked to create an account. Guest checkout is the biggest win.",
    body: (
      <>
        <h1>Why customers give up at checkout</h1>
        <p>
          <strong>Most customers leave when we ask them to create an account.</strong> That step
          loses 31% of them, more than all other steps together. A slower payment step since October
          adds a little.
        </p>
        <h2>Where people leave</h2>
        <table>
          <thead>
            <tr>
              <th>Step</th>
              <th>Reached it</th>
              <th>Left there</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Cart</td>
              <td>41,200</td>
              <td>9%</td>
            </tr>
            <tr>
              <td>Account</td>
              <td>37,500</td>
              <td>31%</td>
            </tr>
            <tr>
              <td>Delivery</td>
              <td>25,900</td>
              <td>6%</td>
            </tr>
            <tr>
              <td>Payment</td>
              <td>24,300</td>
              <td>11%</td>
            </tr>
          </tbody>
        </table>
        <h2>What causes it</h2>
        <ol>
          <li>
            <strong>There is no guest checkout.</strong> New customers must choose a password before
            they see the delivery price.
          </li>
          <li>
            <strong>Payment is slower.</strong> Since the October release it takes 4.1 seconds
            instead of 2.3, because every card is checked twice.
          </li>
          <li>
            <strong>Errors on phones are hidden.</strong> The keyboard covers the message about a
            wrong card number.
          </li>
        </ol>
        <h2>What I would do</h2>
        <ul>
          <li>Offer guest checkout, and suggest an account after the order.</li>
          <li>Remove the second card check. It is a small change in payments-api.</li>
          <li>Show card errors above the field.</li>
        </ul>
        <h2>How sure this is</h2>
        <p>
          The numbers cover 1 October to 27 December. They show where people leave, not why, so the
          first cause is worth a test with a small share of visitors.
        </p>
      </>
    ),
  },
  refunds: {
    title: "Review of the new refund flow",
    summary: "One problem to fix before shipping, two smaller remarks.",
    body: (
      <>
        <h1>Review of the new refund flow</h1>
        <p>
          <strong>Fix one problem before shipping.</strong> The rest follows the refund policy, and
          all 31 tests pass.
        </p>
        <h2>Must be fixed</h2>
        <p>
          <strong>Partial refunds can exceed the order.</strong> Each one is compared with the full
          price, not with what is left. Two refunds of €40 on a €60 order both go through.
        </p>
        <p>
          Where: <code>refunds/partial.ts</code>, line 48
        </p>
        <h2>Smaller remarks</h2>
        <ul>
          <li>The customer's email says “3 days”, the policy says “up to 5 days”.</li>
          <li>There is no test for a refund on the 14th day.</li>
        </ul>
      </>
    ),
  },
  emails: {
    title: "Plan: move our emails to the new provider",
    summary: "Four steps, harmless emails first and password resets last.",
    body: (
      <>
        <h1>Plan: move our emails to the new provider</h1>
        <p>
          <strong>Four steps, with the harmless emails first.</strong> Each step can be undone
          within minutes, because both providers stay connected until the end.
        </p>
        <h2>Steps</h2>
        <ol>
          <li>Connect the new provider next to the old one.</li>
          <li>Move 9 newsletters and tips, and compare how many arrive.</li>
          <li>Move 4 order emails.</li>
          <li>Move password resets and sign-in codes, then switch the old provider off.</li>
        </ol>
        <h2>Risks</h2>
        <ul>
          <li>A new sender may land in spam, so step 2 starts with 5% of emails.</li>
          <li>Two templates use a feature the new provider doesn't have.</li>
        </ul>
      </>
    ),
  },
  december: {
    title: "What changed for customers in December",
    summary: "Three changes for the newsletter and a list of the rest.",
    body: (
      <>
        <h1>What changed for customers in December</h1>
        <h2>For the newsletter</h2>
        <ul>
          <li>
            <strong>Pay in three parts</strong> on orders over €100.
          </li>
          <li>
            <strong>Follow your parcel in the app</strong>, without opening the carrier's site.
          </li>
          <li>
            <strong>Save items for later</strong> from the cart.
          </li>
        </ul>
        <h2>Smaller changes</h2>
        <p>20 fixes, mostly in search and on the order page.</p>
      </>
    ),
  },
};

/** Where each project is on the company's forge. */
export const PROJECT_PATHS: Record<string, string> = {
  "web-shop": "northwind/shop/web-shop",
  "mobile-app": "northwind/shop/mobile-app",
  "payments-api": "northwind/platform/payments-api",
  accounts: "northwind/platform/accounts",
  mailer: "northwind/platform/mailer",
  handbook: "northwind/handbook",
  "help-center": "northwind/help-center",
};
