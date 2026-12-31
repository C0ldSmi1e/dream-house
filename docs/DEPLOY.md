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
| `GOOGLE_MAPS_KEY`, `GOOGLE_MAPS_SECRET` | Both or neither. Without them, homes show free USDA aerial photos and no street view |
| `RENTCAST_API_KEY` | Leave it empty until step 2.5. For live searches outside the Bay Area and Chicago area. Without it, those say the place isn't loaded |
| `RENTCAST_MONTHLY_CALLS` | Optional. Live searches stop here, 45 by default. Calls past 50 cost $0.20 each, so 150 means at most $20 a month |

Leave about 1.5 GB of memory free. The first start with the RentCast key spends about a minute preparing public maps, and each new place reads them for a few seconds.

After changing `.env`, run `docker compose up -d` again.

## 2. Load the real homes

The homes and the RentCast call count are in one file on your Mac. Copying it uses no calls.

1. **Take the key off the Mac.** Empty `RENTCAST_API_KEY` in `test-plugin/.env` and `matching-test/.env`, both in `~/dream-house`. Then restart or stop the test plugin. Otherwise a search there could miss the copy's count. Until ChatGPT uses the new server, new cities won't load.
2. On the Mac, make a safe copy and send it to the server:
   ```sh
   cd ~/dream-house/test-plugin/data
   sqlite3 dream-house.db ".backup dream-house-copy.db"
   scp dream-house-copy.db <server>:dream-house/dream-house.db
   ```
3. On the server, in the `dream-house` folder, put it in the app's volume:
   ```sh
   docker compose stop app
   docker compose run --rm -T app sh -c 'cat > data/dream-house.db' < dream-house.db
   docker compose up -d
   ```
4. Check the log:
   ```sh
   docker logs dream-house | grep homes
   ```
   The last line should say `16830 real homes`, or more if you searched new cities. "No homes loaded, so using made-up ones" means the file isn't in place.
5. Now put the RentCast key in the server's `.env`, and run `docker compose up -d`. It prepares public maps for about a minute.

**Keep the key on the server only.** Each machine keeps its own count, so two could pass the 50 free calls and cost money. 39 calls were used by 2026-12-31, and live search stops at 45 by default. That leaves 6 new places until late January 2027.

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

- **Live searches are shared.** Anyone with the link can use up the 6 new places. The Bay Area and Chicago area keep working. To save the places for yourself, leave out the RentCast key until you record.
- **Turn off the log.** `LOG_CALLS: "1"` in `compose.yaml` records what people type. Set it to `"0"`, then run `docker compose up -d`.
- **Check the Google caps** if you added the key: 300 signed requests a day for each of the two APIs, and 0 unsigned.
