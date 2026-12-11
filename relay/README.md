# Breeze relay

Passes collaborative-session messages between a Breeze host and its guests. Stores nothing.

## Deploy (once)

1. `cd relay && npm install`
2. `npx wrangler login` (opens Cloudflare in the browser; the free plan is enough)
3. `npx wrangler deploy`, then copy the `https://breeze-relay.<you>.workers.dev` URL it prints
4. Put it in `breeze.config.json`: `"collab": { "relayUrl": "https://breeze-relay.<you>.workers.dev" }`

## Check

- `npm run check`: type-check
- `npm test`: routing rules (src/room.ts) on plain Node 22.18+
