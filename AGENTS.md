# muniee

Small client-side web tools at muniee.com. One Cloudflare Worker (`worker/`) serves every site
from one assets directory and routes by hostname; see the comment at the top of `wrangler.toml`.

- `apps/*`: one Vite app per site (`landing` for muniee.com, plus one per subdomain). Solid 2, Tailwind 4, Vite 8.
- `packages/ui`: `@muniee/ui/solid` (components, page shell), `@muniee/ui/tailwind.css` (theme over the design tokens), shared theme and time code.
- `worker`: host routing, asset headers, plus the `SessionDO` WebSocket relay that sweep uses for pairing.
- `scripts/assemble.mjs`: copies built sites into `public/`, which is generated and gitignored.

## Solid 2

Solid 2 is not Solid 1. Read `node_modules/solid-js/CHEATSHEET.md` before writing components, and
https://docs.solidjs.com/migration/from-solid-1/ when converting one. The mistakes that bite here:
- `aria-*` and `data-*` need `"true"` or `"false"`. A boolean sets or removes the attribute.
- A read after a setter returns the old value until `flush()`. Do not read it back; use the value you set.
- `onSettled` with a returned cleanup replaces `onMount` and `onCleanup`. `omit` replaces `splitProps`.
- Keep logic in plain `.ts` modules with `node --test` tests, and components thin.
- Style with Tailwind utilities on the theme in `packages/ui/src/tailwind.css`. No per-app CSS beyond the import.
- `npm run dev` must show no Solid diagnostics in the console.

## Rules

- Verify with `npm run verify`.
- Deploying is CI's job. Never run `wrangler deploy` by hand from a feature branch.
- Text from users, URLs, QR codes or the sync relay is untrusted. Render it as text nodes, never as HTML.
  `apps/sweep/tests/injection.test.ts` compiles sweep and checks this.
- Tools run in the browser. No analytics, no third-party requests at runtime, no server-side user data.
- Subdomains, URL hash formats (`#c=`, `#n=`) and localStorage keys are public interfaces. Old links and
  saved settings keep working.
- `npm run build:assets` regenerates PNGs and its output differs per machine. Commit PNG changes only when
  the artwork changed.
- User-facing copy is lowercase, short and plain, and lives in each app's `src/strings.ts` once it exists.
- The visual system is `DESIGN.md`: ruled cells, and colour only where it carries meaning.

## Agent skills

### Issue tracker

Specs and tickets are GitHub issues in `jenyangk/sweep`, which is public: no secrets or unfixed vulnerabilities in
issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, each label named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single context: `GLOSSARY.md` and `docs/adr/` at the root. See `docs/agents/domain.md`.

### Workflow

The owner drives each stage: `/grill-with-docs` → `/to-spec` → `/to-tickets` → build (`/orchestrate` per ticket, or
`/implement`) → `/code-review` → `/pr`. A builder works from a snapshot of its ticket in `.scratch/specs/<task>.md`,
because it cannot run `gh`. Build reports and reviews are posted on the ticket, and the PR closes it.
