# Demo pantry

A small app with an MCP endpoint that signs people in through `@basis-app/server`. It holds made-up data only: a pantry with rice, lentils and oat flakes. It shows everything an app needs in one file ([`src/app.ts`](src/app.ts)):

- accounts, sign-in with password and second factor, sessions,
- OAuth 2.1 for connectors, the consent page and the connected apps,
- rights per tool: `list_pantry` reads, `add_to_pantry` writes **only after confirmation**: the first call returns a preview and a token, the second call with the token adds the item. Both steps are in the log,
- the log as JSON at `/api/log` for the signed-in person (admins see every entry).

[Deutsch](README.de.md)

## Try it with Docker (no Node or npm)

All you need is Docker. [`docker-compose.yml`](docker-compose.yml) starts the demo and a free Cloudflare tunnel that needs no account; the demo takes the tunnel's https address by itself.

1. Put `docker-compose.yml` into an empty folder and run `docker compose up -d` there.
2. Read the address and password: `docker compose logs demo`. The box shows the public address, the connector address (`…/mcp`) and the made-up account `demo@example.org` with its password (first start only). <http://localhost:3000/connect> shows the connector address too.
3. Second factor: open the public address in your browser, sign in as `demo@example.org` with the password, choose **Set up second factor**, scan the QR code with an authenticator app, then **Sign out**. (You can skip this step; then the sign-in asks for no code.)
4. In claude.ai, open **Settings → Connectors → Add custom connector**, enter the connector address, add it and choose **Connect**.
5. The demo's sign-in page opens: sign in as `demo@example.org` with the password and the code from the authenticator app.
6. On the consent page, choose **Allow**.
7. Ask Claude "What is in my pantry?" (reads), then "Add 2 packs of pasta": Claude shows the preview first and adds the item only once you agree.
8. Check the log: open `<public address>/api/log?action=tool.call` in the browser you signed in with in step 5 (else sign in at `/signin` first). For `pantry.add` there are two entries, `previewed` and `confirmed`; `pantry.list` shows `ok`.

Good to know:

- The tunnel gets a **new address on every start**. After `docker compose restart` or a reboot, add the connector in claude.ai again with the new address.
- **Your own reverse proxy instead of the tunnel:** point the proxy over https at port 3000 of the host and start only the demo: `PUBLIC_URL=https://demo.example.org docker compose up -d demo` (use your address, or put `PUBLIC_URL=…` into a `.env` file next to the compose file). `DEMO_PORT` changes the port on the host.
- Forgot the password? `docker compose exec --user node demo sh -c 'echo EMERGENCY_ACCESS > /data/RESCUE'`; half a minute later `docker compose exec --user node demo cat /data/RESCUE` shows the one-time link.
- Start over: `docker compose down -v` deletes the account, the pantry and the key.
- GitHub rebuilds the image `ghcr.io/motom001/basis-app-demo:next` on every change to the demo; `docker compose pull` fetches the newest one.

## Run it

```sh
npm install
npm run demo
```

`npm run demo` builds the packages the demo needs and starts it on port 3000 (`PORT` changes it).

On the first start it creates the made-up account `demo@example.org` and prints its password once. Open <http://localhost:3000> to sign in and see the connected apps.

Lost the password? Write `EMERGENCY_ACCESS` into `.demo-data/RESCUE` (or `EMERGENCY_ACCESS demo@example.org`); within half a minute a one-time link for a new password appears in that file.

## Connect it to claude.ai

claude.ai reaches the app over the internet, so it needs an https address. A free tunnel is enough, for example [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/):

```sh
cloudflared tunnel --url http://localhost:3000
# prints https://<random-name>.trycloudflare.com
# in a second terminal:
PUBLIC_URL=https://<random-name>.trycloudflare.com TRUST_PROXY=loopback npm run demo
```

1. Second factor (optional): open `https://<random-name>.trycloudflare.com`, sign in as `demo@example.org`, choose **Set up second factor**, scan the QR code with an authenticator app, then **Sign out**.
2. In claude.ai open **Settings → Connectors → Add custom connector**, enter `https://<random-name>.trycloudflare.com/mcp`, add it and choose **Connect**.
3. Claude registers itself and opens the sign-in page: sign in as `demo@example.org` (with the code from the authenticator app), then choose **Allow** on the consent page.
4. Ask Claude "What is in my pantry?" and then "Add 2 packs of pasta". Claude shows the preview first and adds the item only after you agree.
5. Open `https://<random-name>.trycloudflare.com/api/log?action=tool.call`: `pantry.add` with `previewed` and `confirmed`.
6. Open `/account/apps` to see Claude as a connected app, or disconnect it.

The test [`src/demo.test.ts`](src/demo.test.ts) takes the same way without claude.ai: registration, sign-in with the second factor, consent, token, tool calls with the official MCP client, preview, confirmation and the log.

The data stays in `.demo-data/` (database and server key). Delete the folder to start again.
