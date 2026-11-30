# Turtle Yard relay

A tiny Cloudflare Worker that passes messages between two games so friends can visit each other's yards, give turtles as gifts and send daily care packages and star gifts. No accounts, no yards, no names: every game connects with a random device id. Apart from cloud saves (below), the only stored data is for care packages and star gifts: each game's list of friend ids (forgotten after 90 days away) and a mailbox (packages wait up to 7 days; star gifts not picked up by then go back to the sender, who has 90 days to collect them). Gift ids are kept 90 days so a resent gift isn't counted twice.

- **Visit codes:** the host gets a 6-digit code that works for 10 minutes and lets one visitor in. The host still has to tap **Let them in**.
- **Friends:** after one visit both games remember each other on the device. Mutual friends can see each other online and visit without a code. The host's game lets friends straight in (decided in the game, not here).
- **Safety:** no chat. Knocking is rate limited (per connection and per IP) so codes can't be guessed. Only the game's own pages can connect (`ALLOWED_ORIGINS` in `wrangler.toml`).

- **Cloud saves** (`src/saves.js`, `POST /save`): an optional encrypted copy of a game. The address and the encryption key both come from a code the player keeps, and the code is never sent here, so saves can't be read. Each save is its own Durable Object: the latest save, 5 older copies, 600 KB at most, deleted after 365 days without an update. Never put the device id in charge of a save: friends know it.

## Run it locally

```sh
cd server
npm install
npm run dev                 # relay on ws://127.0.0.1:8787
node test/relay.test.mjs    # protocol checks against the running relay
node test/saves.test.mjs    # cloud saves (uses up the rate limit: wait a minute before running it again)
```

Then, from the project root, run `npm run dev` and open two players. They need different origins, so each gets its own save:

- http://localhost:5200/?relay=ws://127.0.0.1:8787
- http://127.0.0.1:5200/?relay=ws://127.0.0.1:8787

The `?relay=` override only works on localhost, so a link can't point the real site at another server.

If the relay test stops at `stars-sent` with a UNIQUE error, the local database predates star gifts: run with a fresh one (`npx wrangler dev --persist-to <new folder>`).

## Deploy

1. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up.
2. Sign in from this folder with `npx wrangler login`, then run `npm run deploy`.
3. Wrangler prints the address, e.g. `https://turtle-yard-relay.<your-subdomain>.workers.dev`.
4. In `js/game.js`, set `RELAY_DEFAULT` to the same address with `wss://` in front:
   `const RELAY_DEFAULT = 'wss://turtle-yard-relay.<your-subdomain>.workers.dev';`
   Until this is set, the 👫 button stays hidden and the game never goes online.
5. Push to `main` (GitHub Pages updates), then rebuild the Android app (`npm run build`, `npx cap sync android`).
6. Update the Play Console answers as described in `store/LISTING.md` (content rating and Data safety).

The free Workers plan should cover a hobby game. One Durable Object holds every connection, and it hibernates while nobody is sending anything. Live visits send about 4 small messages a second.

If you move the website to another domain, add it to `ALLOWED_ORIGINS` and deploy again.
