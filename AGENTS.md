# muniee

Small client-side web tools at muniee.com. One Cloudflare Worker (`worker/`) serves every site
from one assets directory and routes by hostname; see the comment at the top of `wrangler.toml`.

- `apps/*`: one Vite app per site (`landing` for muniee.com, plus one per subdomain). Vanilla TypeScript, no framework.
- `packages/ui`: `@muniee/ui` shared design tokens, components, safe DOM helpers, theme, and shell.
- `worker`: host routing, asset headers, plus the `SessionDO` WebSocket relay that sweep uses for pairing.
- `scripts/assemble.mjs`: copies built sites into `public/`, which is generated and gitignored.

## Rules

- Verify with `npm run verify`.
- Deploying is CI's job. Never run `wrangler deploy` by hand from a feature branch.
- Text from users, URLs, QR codes or the sync relay is untrusted. Render it as text nodes, never as HTML.
- Tools run in the browser. No analytics, no third-party requests at runtime, no server-side user data.
- Subdomains, URL hash formats (`#c=`, `#n=`) and localStorage keys are public interfaces. Old links and
  saved settings keep working.
- `npm run build:assets` regenerates PNGs and its output differs per machine. Commit PNG changes only when
  the artwork changed.
- User-facing copy is lowercase, short and plain, and lives in each app's `src/strings.ts` once it exists.
