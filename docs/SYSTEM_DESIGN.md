# Dream House: system design

How we build what [PRODUCT_DESIGN.md](PRODUCT_DESIGN.md) describes, for $0 a month in data costs.

- **Stage:** proposal, nothing built yet. Last updated 2026-12-31.
- **How to read this:** facts with links come from public docs. No real home record has been checked yet. Section 8 lists what could prove this design wrong.

## 1. Overview

One Docker container on Daniel's server, with one SQLite file.

```mermaid
flowchart LR
  User -->|types| ChatGPT
  User -->|taps| Screen[Screen inside ChatGPT]
  ChatGPT -->|criteria| Server
  Screen -->|taps, no AI call| Server
  Server <--> DB[(SQLite)]
  Loader --> DB
  RentCast --> Loader
  County[City records] --> Loader
  Maps[Overture, FEMA] --> Loader
```

| Part | Job | Built with |
|---|---|---|
| ChatGPT | Turns typed wishes into criteria. Never picks or invents homes | - |
| Screen | Pairs, ranking, results, details | React |
| Server | Filters, ranks, learns, chooses the next pair | TypeScript, MCP over HTTPS at `/mcp` |
| Loader | Builds home profiles before anyone searches | A command in the same container |
| Database | Homes, searches, RentCast call count | SQLite file on a Docker volume |

**Why SQLite:** one server, mostly reads, a few thousand homes per area, nothing extra to run.

## 2. Data

| Need | Source | Cost |
|---|---|---|
| Current listings: price, beds, baths, size, year | [RentCast](https://developers.rentcast.io/reference/property-listings-schema) | 50 calls a month free |
| New York City buildings: year built, floors, elevator or walk-up, historic district. Basement mainly for 1 to 3 family homes | [PLUTO](https://s-media.nyc.gov/agencies/dcp/assets/files/pdf/data-tools/bytes/PLUTODD.pdf) | Free |
| San Francisco: some property characteristics. Exact fields not checked | [City tax rolls](https://catalog.data.gov/dataset/assessor-historical-secured-property-tax-rolls) | Free |
| Yard size, estimated as lot minus building | Listing lot size and [Overture building outlines](https://docs.overturemaps.org/guides/buildings) | Free |
| Nearby shops, cafes and parks | [Overture Maps](https://docs.overturemaps.org/guides/places) | Free |
| Flood zones | FEMA | Free. Usage limits not checked |
| Home fronts | [Google Street View](https://developers.google.com/maps/billing-and-pricing/pricing), loaded live and never stored | 10,000 a month free |
| Lots from above | USGS aerial photos | Free |

**Two kinds of place**
- **Prepared areas** (Bay Area, Manhattan and Brooklyn): all sale listings, joined to city records and maps ahead of time.
- **Anywhere else in the US:** one live RentCast call returns up to 500 real listings. We save them. These homes have basic facts only, and the rest is `unknown`.

**Rules**
- Every fact stores its value (`yes`, `no`, `unknown`), source and date.
- Price and status come from the listing. Building facts come from city records.
- If an address could match two city records, we match neither. We never guess.
- We don't store owner names.

**What we give up by using these areas**
- We found no free record of garage, pool, fireplace, porch or deck for most homes. They stay `unknown`, so we don't ask about them there.
- Free San Francisco records cover only about [645](https://fred.stlouisfed.org/data/ACTLISCOU6075) of the Bay Area's 6,919 listings. [Alameda County](https://acgovd.alamedacountyca.gov/assessor/resources/records.htm) sells its records, and we found no free file for the other counties.
- Picking leans on what we do know: price, size, home type, age, yard, building type, and what is nearby.

## 3. RentCast budget

One account, 50 calls a month. [The terms](https://www.rentcast.io/terms-api) (section 2) bar extra accounts that get around the free limit.

| Use | Calls a month |
|---|---|
| Bay Area sale listings | about 14 |
| Manhattan and Brooklyn sale listings | about 18 |
| Rentals, partial | 5 |
| Live searches elsewhere | 8 |
| Never used, safety margin | 5 |

Counts come from Realtor.com, at 500 per call: Bay Area 6,919 ([San Francisco-Oakland](https://fred.stlouisfed.org/series/ACTLISCOU41860) plus [San Jose](https://fred.stlouisfed.org/series/ACTLISCOU41940)), and Manhattan 5,868 plus Brooklyn 2,977. RentCast can't search by county, so the real number may be higher. The first test tells us the city totals. If they are too high, we load fewer neighborhoods, not more calls.

**Not prepared:** Queens, the Bronx and Staten Island. All five boroughs need about 31 calls, which doesn't fit next to the Bay Area. They still work through live search.

**No surprise bills**
- RentCast has [no hard cap](https://developers.rentcast.io/reference/billing-and-pricing) and charges [$0.20 per extra call](https://www.rentcast.io/api), so we enforce our own.
- Every call goes through one function. It adds 1 to a counter in SQLite *before* calling and refuses at 45. Retries count too. The reset day follows RentCast's billing date.
- The key lives only in `.env` on the server. It never goes in git, chat, logs or a second machine.
- Every raw response is saved. Development and tests replay saved copies and never call RentCast.
- One search can use at most 2 live calls. When they run out, we say so and offer places already loaded.
- Google: set its own [daily quota](https://developers.google.com/maps/billing-and-pricing/manage-costs) to 320, which blocks further requests. After that we show aerial photos.

**Trade-off:** listings refresh monthly, so some will be gone. Every result shows its "as of" date. Refresh right before the demo.

## 4. ChatGPT tools

> Still being discussed. Tool names and count may change.

| Tool | Who calls it | Does |
|---|---|---|
| `find_homes` | ChatGPT | Starts or changes a search. Returns a search ID and a short summary |
| `show_homes` | ChatGPT | Opens the screen for a search |
| `get_home` | ChatGPT, screen | Everything about one home, including weak points and unknowns |
| `save_pick` | Screen | Records a tap, returns the next pair |
| `set_ranking` | Screen | Saves a manual reorder or a Must |

- **Taps skip the AI**, so they stay quick and don't add chat messages.
- **Picking opens fullscreen**, because [UI rules](https://developers.openai.com/plugins/concepts/ui-guidelines) don't allow multi-step flows in a chat card. Results can also show in chat as 3 to 8 cards.
- **ChatGPT stays in sync.** After taps, the screen sends it a short taste summary, so "make it cheaper" works.
- **Wishes we can't check** come back as `can't confirm`. They are never dropped silently.
- **No login in v1.** A search has a random ID and isn't saved across chats.

## 5. Matching and learning

1. **Filter** by place, rent or buy, size, budget and Musts. If a Must is `unknown`, the home goes in a separate "can't confirm" group.
2. **Score** each preference: yes = 1, no = 0, unknown = 0.5. The % match is the weighted average, so missing data can't look like a perfect match.
3. **Learn:** each feature has a weight and a confidence. Picking home A raises the features only A has and lowers those only B has. "Both" raises both, and "Neither" lowers both.
4. **Ask next:** choose the pair that tests the features we are least sure about.
5. **Manual order wins.** Taps never undo a reorder or a Must.
6. **No exact match:** relax one filter at a time and show the closest homes.

## 6. Database

| Table | Holds |
|---|---|
| `homes` | Address, location, basic columns, and a JSON column of facts with source and date |
| `listings` | Home, sale or rent, price, status, "as of" date |
| `searches` | Criteria, weights, manual ranking |
| `picks` | Every tap, in order |
| `rentcast_calls` | Every call: time, query, result count, path to the raw response |

## 7. First test: do addresses match?

This decides whether the free plan works. It uses **2 RentCast calls**.

1. Fetch 500 sale listings in San Francisco and 500 in Brooklyn, asking for the total count too.
2. Download both city files, which uses no RentCast calls.
3. Clean addresses the same way on both sides (`Street` to `ST`, `North` to `N`, unit split out), then match on house number, street and ZIP.
4. Report the match rate by home type, how often each feature is filled in, and the total listings per city.
5. Check 25 matches per city by hand.

| Houses and townhouses matched | Then |
|---|---|
| 85% or more, no wrong matches in the 50 | Go ahead |
| 60% to 85% | Add matching by map location, using the saved responses |
| Below 60% | Launch on listing and map facts only |

Condos and co-ops are reported separately. PLUTO has one record per condo building, so it can describe the building but not the unit. The cutoffs are our judgment, not a standard.

**How it runs with the key only on the server**
1. Daniel puts `RENTCAST_API_KEY` in `.env` on the server.
2. Daniel runs one command, planned as `docker compose run --rm app test-matching`.
3. It writes a report and the raw responses to the data volume. Neither contains the key.
4. Daniel copies the results to the git-ignored `data/` folder on their Mac. All later work uses those copies.

If we load soon after, these 2 calls count as the first pages of the full load.

## 8. Untested

| Question | How we find out |
|---|---|
| Do listings match city records? | Section 7 |
| Are city records filled in and current? | Section 7 |
| Does the open screen update when someone types in chat? | Small test plugin with fake homes, before the real screen |
| Are taps fast enough? | Measure in ChatGPT. If slow, load the next pairs early |
| May we show PLUTO data publicly? | Read its full terms before launch |

## 9. Build order

1. Matching test (section 7)
2. Test plugin on the domain: open screen, tap, type
3. Loader and home profiles
4. Search, ranking and learning
5. Real screen
6. Refresh listings, then record the demo
