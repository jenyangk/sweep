# One Worker serves every tool

A single Cloudflare Worker serves all the tools and the landing page from one assets directory, and routes by hostname
(`wrangler.toml` lists the mapping). The tools share one UI package, one design and one deploy, and the sweep relay
lives in the same Worker. A tool cannot be deployed alone: every merge to master deploys them all.
