# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root: cc's own terms.
- **The protocol's glossary**, `../bitplane-protocol/GLOSSARY.md` when that sibling checkout exists, or [online](https://protocol.bitplane.cloud/reference/glossary): the terms every bitplane tool shares, such as plane, session and agent.
- **The architecture docs**, `../bitplane-docs/docs/architecture/` or [online](https://bitplane.cloud/docs/architecture/overview): how cc, the gateway and the daemons fit together.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in the two glossaries. Don't drift to synonyms they explicitly avoid.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`). A term other tools share lands as a PR to `bitplane-protocol`, not in `GLOSSARY.md` here.

## Decisions

The reasons behind past decisions are kept outside this repo. The docs and the code say how things work today; don't look for ADRs here or add them.
