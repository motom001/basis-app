# Demo pantry

A small app with an MCP endpoint that signs people in through `@basis-app/server`. It holds made-up data only: a pantry with rice, lentils and oat flakes. It shows everything an app needs in one file ([`src/app.ts`](src/app.ts)):

- accounts, sign-in with password and second factor, sessions,
- OAuth 2.1 for connectors, the consent page and the connected apps,
- rights per tool: `list_pantry` reads, `add_to_pantry` writes **only after confirmation**: the first call returns a preview and a token, the second call with the token adds the item. Both steps are in the log.

[Deutsch](README.de.md)

## Run it

```sh
npm install
npm run build
PUBLIC_URL=http://localhost:3000 npm start -w examples/demo
```

On the first start it creates the made-up account `demo@example.org` and prints its password once. Open <http://localhost:3000> to sign in and see the connected apps.

Lost the password? Write `EMERGENCY_ACCESS` into `.demo-data/RESCUE` (or `EMERGENCY_ACCESS demo@example.org`); within half a minute a one-time link for a new password appears in that file.

## Connect it to claude.ai

claude.ai reaches the app over the internet, so it needs an https address. A free tunnel is enough, for example [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/):

```sh
cloudflared tunnel --url http://localhost:3000
# prints https://<random-name>.trycloudflare.com
PUBLIC_URL=https://<random-name>.trycloudflare.com TRUST_PROXY=loopback npm start -w examples/demo
```

1. In claude.ai open **Settings → Connectors → Add custom connector**, enter `https://<random-name>.trycloudflare.com/mcp` and add it.
2. Claude registers itself and opens the sign-in page: sign in as `demo@example.org`, then allow the rights on the consent page.
3. Ask Claude "What is in my pantry?" and then "Add 2 packs of pasta". Claude shows the preview first and adds the item only after you agree.
4. Open `/account/apps` to see Claude as a connected app, or disconnect it.

The data stays in `.demo-data/` (database and server key). Delete the folder to start again.
