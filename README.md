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
3. **Get homes.** They come sorted by % match. Open one to see its weak points and what we don't know.
4. **Change your mind.** Tap **More like this**, or tell ChatGPT "only in Chicago". Your taps are kept.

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
- Garage, basement and fireplace are only known for part of the Chicago area, mostly houses. Elsewhere they show as unknown.
- Listings are saved copies, so some may be gone. Each shows the date it was last seen.

## Run it

You need [Bun](https://bun.com/docs) 1.4.

```sh
bun install
bun run dev   # http://localhost:3000/mcp
bun test
```

Without loaded homes, it uses made-up ones and says so.

- **Use it in ChatGPT:** [docs/DEPLOY.md](docs/DEPLOY.md)
- **Record the demo:** [docs/DEMO.md](docs/DEMO.md)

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
