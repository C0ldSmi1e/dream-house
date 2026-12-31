# Dream House

A ChatGPT plugin that finds real US homes, to rent or buy.

> You don't have to know your dream house. You'll know it when you see it.

![Picking between two real homes in ChatGPT](docs/images/pick.webp)

## Why

**People don't know what they want until they see it.**
- In a [small study](https://pages.stern.nyu.edu/~ddzyabur/index_files/Recommending%20Products%20to%20Adaptive%20Decision%20Makers.pdf), 42 of 79 people substantially changed what they wanted in an apartment after rating 12 listings.
- In a [2026 survey](https://www.rocketmortgage.com/learn/giving-up-on-nonnegotiables), 30% of people planning to buy their first home had already changed their "nonnegotiables".

**Today's tools ask them to describe it first.** [Zillow](https://www.zillow.com/news/how-zillows-app-in-chatgpt-expands-listing-reach-and-protects-industry-rules/), [Redfin](https://www.redfin.com/news/redfin-debuts-its-home-search-app-in-chatgpt/) and [Realtor.com](https://www.realestatenews.com/2026/03/30/realtor-com-the-latest-portal-to-launch-search-app-in-chatgpt) are already in ChatGPT. You start by typing what you want, then refine by typing more.

**So Dream House turns it around: react, don't describe.**

## How it feels

1. **Tap.** Pick between two homes or two features. "Both" and "Neither" count too.
2. **See your taste.** Your taps become a ranked list. Reorder it, or mark a **Must**.
3. **Get homes.** They come sorted by % match. Open **Details** to see weak points and what we don't know.
4. **Change your mind.** Tap **More like this** in the details, or tell ChatGPT "only in Chicago". Your taps are kept.

![Real homes, best match first](docs/images/results.webp)

Already know what you want? Type it, and skip the taps.

**What makes it different**
- **No dead ends.** If nothing fits, you see the closest homes and which filter we loosened.
- **Honest.** Every fact is yes, no or unknown. If we can't check a wish, such as a sunny kitchen, we say so.
- **Few words.** Pictures carry the choice.

## Limits

- No interior photos. We found no source we're allowed to use, so **Look it up** opens a web search for the address.
- The Bay Area and Chicago area are loaded ahead of time: 16,333 homes in late December 2026. Rentals there cover Alameda, Santa Clara, San Francisco and Cook counties.
- Any other US city or ZIP is searched live, up to 500 listings, with facts from the listing and free maps. On the free data plan, only a few new places fit each month.
- Garage, basement, fireplace and central air are mostly known for houses in Cook County, around Chicago. Elsewhere they usually show as unknown.
- Listings are saved copies, so some may be gone. Each shows the date it was last seen.

## Run it

You need [Bun](https://bun.com/docs) 1.4.

```sh
bun install
bun run dev   # http://localhost:3000/mcp
bun test
```

It starts with no homes. Put a [RentCast key](https://app.rentcast.io/app/api) in `.env` as `RENTCAST_API_KEY`, and you can search any US city or ZIP. Each new place uses one of 50 free calls a month.

## Put it online

You need a server with Docker and a Cloudflare Tunnel whose container is on a Docker network named `tunnel-net`. Leave about 1.5 GB of memory free.

1. **Start it.** Fill in `.env`. The file says what each setting does.
   ```sh
   git clone https://github.com/C0ldSmi1e/dream-house && cd dream-house
   cp .env.example .env && chmod 600 .env
   docker compose up -d --build
   ```
2. **Load the Bay Area and Chicago area.** Skip this to search other places only. To load them, [build the homes](docs/SYSTEM_DESIGN.md#6-database), or copy a `dream-house.db` you already have:
   ```sh
   docker compose stop app
   docker compose run --rm -T app sh -c 'cat > data/dream-house.db' < dream-house.db
   docker compose up -d
   docker logs dream-house | grep homes   # such as "16830 real homes"
   ```
3. **Connect the tunnel.** Add a hostname that points to `http://dream-house:3000`. `https://<hostname>/health` should say `ok`. Keep Cloudflare Access, Bot Fight Mode and AI bot blocking off for it, because they can block ChatGPT.
4. **Connect ChatGPT.** In [Plugins](https://chatgpt.com/plugins), choose **+**, then **Add custom MCP server**. Enter `https://<hostname>/mcp`, with no authentication.

**To update:** run `git pull && docker compose up -d --build`. Then select **Refresh** on the plugin in ChatGPT, and start a new chat.

**Good to know**
- Keep the RentCast key on one machine. Each machine counts its own calls, so two could go past the free ones.
- There is no login. Anyone with the link can use up your free calls. Loaded places keep working.

## How it works

ChatGPT turns words into criteria. Our screen turns taps into the same criteria. One server filters by place, price, size and Musts, then ranks by everything else. The learning is simple math, with no model to train.

| Data | Source |
|---|---|
| Listings | [RentCast](https://developers.rentcast.io/reference/property-listings-schema) |
| Garage, basement, fireplace and more | Cook County and San Francisco public records |
| Parks, trains, cafes, groceries, yards | [Overture Maps](https://docs.overturemaps.org/guides/places) |
| Flood zones | FEMA |
| Pictures of homes | Free USDA aerial photos. With a Google key, Street View and satellite |
| Example photos of features | [Unsplash](src/ui/photos/README.md) |

More: [product design](docs/PRODUCT_DESIGN.md), [system design](docs/SYSTEM_DESIGN.md), [rules for coding agents](AGENTS.md).
