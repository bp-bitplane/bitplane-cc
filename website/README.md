# Command Center website

The homepage at `cc.bitplane.cloud`: Docusaurus with docs and blog off, drawn with `@bitplane/ui`. The app windows on the page are the real components with the sample data in `src/components/sample.ts`, not screenshots.

```sh
pnpm --filter @bitplane/cc-website start   # dev server on :3000
pnpm --filter @bitplane/cc-website check   # typecheck, lint, build: what CI runs
```

`src/css/custom.css` maps Docusaurus' own variables to the design tokens and holds the display text sizes, which stay out of `@bitplane/ui`.

`.github/workflows/website.yml` builds every PR that touches the site or `packages/ui`, and deploys `main` to the VPS. The deploy needs `VPS_SSH_KEY` in the repo's `vps` environment.
