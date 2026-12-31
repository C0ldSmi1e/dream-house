# Put Dream House online

About 15 minutes. The app listens on port 3000 inside a container named `dream-house`, and Cloudflare Tunnel gives it HTTPS. No port is opened on the server.

## 1. Start the app

It joins the existing Docker network `tunnel-net`, which your cloudflared container must be on too.

```sh
git clone https://github.com/C0ldSmi1e/dream-house && cd dream-house
cp .env.example .env && chmod 600 .env
docker compose up -d --build
```

Fill in `.env` yourself, and never commit it:

| Setting | Needed? |
|---|---|
| `GOOGLE_MAPS_KEY`, `GOOGLE_MAPS_SECRET` | Both or neither. Without them, homes show free aerial photos and no street view |
| `RENTCAST_API_KEY` | Only to load new listings |

After changing `.env`, run `docker compose up -d` again.

## 2. Load the real homes

The homes are in one file, built on your Mac. Copying it costs no RentCast calls, and it carries the call count along.

1. On the Mac, copy it to the server:
   ```sh
   scp ~/dream-house/real-homes/data/dream-house.db <server>:dream-house/
   ```
2. On the server, in the `dream-house` folder, put it in the app's volume and restart:
   ```sh
   docker compose run --rm -T app sh -c 'cat > data/dream-house.db' < dream-house.db
   docker compose restart app
   ```
3. Check the start of the log. It should say how many real homes it has:
   ```sh
   docker logs dream-house | grep homes
   ```
   "No homes loaded, so using made-up ones" means the file isn't in place.

From then on, use the RentCast key on one machine only. Two machines would each keep their own count and could pass the free limit.

## 3. Connect Cloudflare

1. In the Cloudflare dashboard, add a hostname to your tunnel with the service `http://dream-house:3000`.
2. Open `https://<your hostname>/health`. It should say `ok`.

**Settings that can block ChatGPT**
- **Cloudflare Access:** don't put a login on this hostname. ChatGPT can't pass it.
- **[Bot Fight Mode](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/):** keep it off. It may challenge API traffic, covers the whole domain, and WAF rules can't skip it.
- **[AI crawler and agent policies](https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/):** leave Agent on Allow.

If `/health` works in your browser but ChatGPT can't connect, look for blocked requests in Cloudflare under Security, then Analytics.

There is no login, so anyone with the link can use it.

## 4. Connect ChatGPT

1. Open [ChatGPT Plugins](https://chatgpt.com/plugins), then **+**, then **Add custom MCP server**.
2. Name it Dream House and enter `https://<your hostname>/mcp`. Choose no authentication.
3. Accept the warning and select **Create as a plugin**.
4. Start a new chat, type `@` and pick Dream House.

## Update it

```sh
git pull && docker compose up -d --build
```

Then open the plugin in ChatGPT, select **Refresh**, and start a new chat. Old chats ask for the old screen, which is gone.

## Before you share the link

- **Turn off the log.** `LOG_CALLS: "1"` in `compose.yaml` records what people type. Set it to `"0"`, then run `docker compose up -d`.
- **Check the Google caps** if you added the key: 300 signed requests a day for each of the two APIs, and 0 unsigned.
