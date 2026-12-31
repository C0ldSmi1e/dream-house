# Dream House: system design

How we build what [PRODUCT_DESIGN.md](PRODUCT_DESIGN.md) describes, for $0 a month in data costs.

- **Stage:** live in ChatGPT with real homes. Last updated 2026-12-31.
- **How to read this:** facts with links come from public docs. Section 7 has what we learned from real homes. Section 8 lists what we tested in ChatGPT, and what is still open.

## 1. Overview

One Docker container on Daniel's server, with its data in SQLite files. Cloudflare Tunnel puts it online with HTTPS and reaches it at `http://dream-house:3000`, so the server opens no port.

**The main idea:** everything a person wants fits in one small object, called **criteria** (section 4). Typing and tapping both edit it, and every search takes the whole thing. The server keeps no users, criteria or taps.

```mermaid
flowchart TB
  subgraph Inside ChatGPT
    ChatGPT[ChatGPT: words]
    Screen[Our screen: taps]
    Screen -->|note: criteria, homes shown| ChatGPT
  end
  subgraph Our server
    Tools --> Core[Core: filter, rank, learn]
    Tools --> Store[(Home store: SQLite)]
    Tools -->|new place| Loader
    Loader --> Store
  end
  ChatGPT <-->|criteria, homes| Tools
  Screen <-->|taps, next pair| Tools
  RentCast --> Loader
  Records[City and county records] --> Loader
  Maps[Overture, FEMA] --> Loader
  Screen <-->|pictures| Pictures[Google or USDA]
```

| Part | Its one job | Code |
|---|---|---|
| ChatGPT | Turns words into criteria and explains results. Never invents homes | - |
| Screen | Turns taps into criteria, keeps the taps, shows pictures | `src/ui/`. React, bundled by Bun into one HTML file |
| Tools | Check input, call the parts below, shape the answer. No logic | `src/tools.ts`, served by `src/server.ts` at `/mcp` |
| Core | Filters, ranks, learns. Pure functions, no network or database | `src/core/`. `types.ts` has every shape the server and screen share |
| Homes | Keeps all homes in memory, and loads new places when asked | `src/homes.ts`, saved by `src/store.ts` |
| Pictures | Finds pictures of a home, and stays under Google's free limit | `src/pictures.ts` |
| Loader | Fetches listings, records and maps, and builds home profiles | `src/loader/`. Used by `homes.ts`, and by the two commands in section 6 |

**Inside the loader**

| Step | Code |
|---|---|
| 1. Get listings from RentCast, and count every call | `rentcast.ts` |
| 2. Keep only current, whole homes | `listings.ts` |
| 3. Find each home's public record (prepared areas only) | `records/find-records.ts`, with one file per county |
| 4. Find what is around each home | `around/find-around.ts`. For live searches, `around/map-queue.ts` runs it in the background |
| 5. Put it all in one home profile | `profile.ts` |

**Why SQLite:** one server, mostly reads, about 17,000 homes, nothing extra to run.

## 2. Data

| Need | Source | Cost |
|---|---|---|
| Current listings: price, beds, baths, size, year | [RentCast](https://developers.rentcast.io/reference/property-listings-schema) | 50 calls a month free |
| Chicago area: enclosed porch, garage, basement, fireplace, central air | [Cook County](https://catalog.data.gov/dataset/assessor-single-and-multi-family-improvement-characteristics) ([field list](https://ryanzomorrodi.github.io/PA470/posts/cook_part_1/index.html)) | Free |
| San Francisco: year, size, bedrooms, floors, basement and lot size | [City tax rolls](https://catalog.data.gov/dataset/assessor-historical-secured-property-tax-rolls) | Free |
| Yard size, estimated as lot minus building | Listing lot size and [Overture building outlines](https://docs.overturemaps.org/guides/buildings) | Free |
| Nearby shops, cafes, parks and trains | [Overture Maps](https://docs.overturemaps.org/guides/places) | Free |
| Flood zones | [FEMA flood map](https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28), 50 homes per request, saved per home | Free |
| Home fronts | [Google Street View](https://developers.google.com/maps/billing-and-pricing/pricing), loaded live and never stored | 10,000 a month free |
| Lots from above | [Google satellite](https://developers.google.com/maps/documentation/maps-static), or USDA aerial photos past the cap | 10,000 a month free. USDA is free |

**Two kinds of place**
- **Prepared areas** (Bay Area and Chicago area): as many listings as the free calls allow, joined to public records and maps ahead of time.
- **Anywhere else in the US:** one live RentCast call returns up to 500 real listings. We save them for a month. Soon after, map and flood facts are added. A search that wishes for one of them waits up to 20 seconds. Flood facts come last, because FEMA is slower, and we ask once more a minute later if it fails. They are: yard, quiet street, flood risk, and parks, trains, cafes and groceries nearby. Garage, basement and other building facts stay `unknown`. The same happens for a prepared area with no homes to rent or buy in that city, such as San Francisco rentals.

**Rules**
- Listings often leave out beds, baths, size or year. We store `null`, which means unknown, never 0.
- Every fact stores its value (`yes`, `no`, `unknown`), source and date.
- Price, status, size and bedrooms come from the listing first. Other building facts come from public records.
- **Homes we leave out:** empty land, listings RentCast hasn't seen for 7 days, prices under 10% of the middle price in their ZIP (parking spots or shares of a holiday flat), and single rooms: anything under 150 sq ft, or a rental that costs under 25% of the usual price per bed in its ZIP.
- If an address could match two records, we match neither. We never guess.
- We don't store owner names.

**What each area can show**
- **Chicago area:** the richest home features. Records only list *enclosed* porches, so a home marked "None" may still have an open one. We found no pool or deck field. Condos have [separate records](https://catalog.data.gov/dataset/assessor-residential-condominium-unit-characteristics), so they may show fewer features.
- **Bay Area:** mostly price, size, age, yard and what is nearby. San Francisco lists stories for 99% of houses, but bedrooms for only 47%. Its records cover only about [645](https://fred.stlouisfed.org/data/ACTLISCOU6075) of 6,919 listings. [Alameda County](https://acgovd.alamedacountyca.gov/assessor/resources/records.htm) sells its records, and we found no free file for the other counties.
- We only ask about features the area has data for.

**How each feature is decided**

| Feature | Yes when |
|---|---|
| `enclosed_porch`, `garage`, `basement`, `fireplace`, `central_air`, `single_story` | The county record says so. Floors are unknown for flats |
| `older_home`, `newer_home` | Built before 1940, or from 2000 on |
| `no_hoa` | The listing says the fee is 0. A missing fee is unknown |
| `near_park`, `near_train`, `near_cafe`, `near_grocery` | At most 10 minutes on foot, estimated from the straight line |
| `big_yard` | Lot minus building is 4,000 sq ft or more. Unknown for flats, because their lot is shared |
| `quiet_street` | On a small street, over 60 m from a busy road and 200 m from a motorway. A map estimate, not measured noise |
| `low_flood_risk` | FEMA's lowest category |

## 3. RentCast budget

One account, 50 calls a month. [The terms](https://www.rentcast.io/terms-api) (section 2) bar extra accounts that get around the free limit.

| Use | Calls a month |
|---|---|
| Bay Area sale listings | up to 14 |
| Chicago area sale listings | up to 16 |
| Rentals, partial | 5 |
| Live searches elsewhere | 7 |
| Retries while loading | 3 |
| Never used, safety margin | 5 |

Counts come from Realtor.com, at 500 per call: Bay Area 6,919 ([San Francisco-Oakland](https://fred.stlouisfed.org/series/ACTLISCOU41860) plus [San Jose](https://fred.stlouisfed.org/series/ACTLISCOU41940)) and [Cook County](https://fred.stlouisfed.org/data/ACTLISCOU17031) 8,403. RentCast can't search by county, so we search one circle per area: 40 miles for the Bay Area, 25 for Chicago. Its own totals look far too high, so we don't rely on them. Results come newest-seen first, and we stop at homes not seen for 7 days. If the calls run out first, we keep the freshest homes.

**First full load, 2026-12-31**

| | Bay Area sales | Bay Area rentals | Chicago sales | Chicago rentals |
|---|---|---|---|---|
| Homes | 5,409 | 1,459 | 7,966 | 1,499 |
| Counties | 10 | Alameda, Santa Clara, San Francisco | Cook, DuPage, Will, Lake | Cook |
| Everything seen in 7 days? | Yes | No, more exist | No, more exist | No, more exist |

- It brought the count to 38 calls, including two failed ones and one live search for San Francisco rentals.
- **Rentals are the weak spot.** RentCast updates them a county at a time, so the newest ones all come from a few counties. A live search fills in a missing city.
- 5,357 homes matched a county record: 407 of 470 in San Francisco, and 4,950 of 8,046 in Cook County.

**No surprise bills**
- RentCast has [no hard cap](https://developers.rentcast.io/reference/billing-and-pricing) and charges [$0.20 per extra call](https://www.rentcast.io/api), so we enforce our own.
- Every call goes through one function. It adds 1 to a counter in SQLite *before* calling. Loading the prepared areas stops at 38, and live searches stop at 45. Refused calls come off again, because RentCast [bills only successful ones](https://developers.rentcast.io/reference/billing-and-pricing). A timeout still counts. The count covers the last 31 days, which is safe for any billing date.
- The key lives only in `.env`, and only on one machine at a time, because each machine counts its own calls. The count travels inside `dream-house.db`. The key never goes in git, chat or logs.
- Every raw response is saved. Development and tests replay saved copies and never call RentCast.
- One search can use at most 1 live call. It gives up after 45 seconds. `RENTCAST_MONTHLY_CALLS` changes where live searches stop. After that, we say so and offer places already loaded.
- Google: we count each picture before it loads and stop at 300 of each type a day, at most 9,300 a month. Google's own [daily quota](https://developers.google.com/maps/billing-and-pricing/manage-costs) is set to 300 too, with 0 unsigned requests. After that we show USDA aerial photos.
- Every Google picture URL is [signed](https://developers.google.com/maps/digital-signature) on our server. The key is visible in the URL, but is useless without the secret, which stays in `.env`.

**More places:** calls past 50 cost $0.20 each, so `RENTCAST_MONTHLY_CALLS=150` means at most $20 a month and about 100 more new places. RentCast's next plan is $74 a month for 1,000. We found no free source of current listings for the whole US that allows this use.

**Trade-off:** listings refresh monthly, so some will be gone. Every result shows its "as of" date. Refresh right before the demo.

## 4. Tools

### Criteria

| Field | Type | Meaning |
|---|---|---|
| `deal` | `buy` or `rent` | Required to search |
| `places` | up to 5 of "City, ST", ZIP, "Bay Area" or "Chicago area" | Empty means both prepared areas |
| `priceMin`, `priceMax` | number | Dollars, per month for rent |
| `bedsMin`, `bedsMax`, `bathsMin` | number | "2 bed" sets both bed limits to 2. "2+ beds" sets only the minimum |
| `musts` | up to 5 features | Filter homes out |
| `wants` | up to 10 features, most important first | Set the % match |
| `cannotCheck` | up to 5 short texts | Wishes we have no data for, such as "sunny kitchen" |
| `cheapest` | yes or no | Lowest price first, only when asked |

**Features** are a fixed list, so ChatGPT maps free words onto it: `enclosed_porch`, `garage`, `basement`, `fireplace`, `central_air`, `big_yard`, `older_home`, `newer_home`, `single_story`, `no_hoa`, `near_park`, `near_train`, `near_cafe`, `near_grocery`, `quiet_street`, `low_flood_risk`.

### The tools

| Tool | Used by | Input | Output |
|---|---|---|---|
| `start_picking` | ChatGPT | `criteria`, all fields optional, and `picks` to carry on | Opens the tap screen, which then asks `next_pair` for the first pair |
| `search_homes` | ChatGPT, screen | `criteria`, `offset` | Up to 8 homes, best first, plus totals per place |
| `show_homes` | ChatGPT | `homeIds` (1 to 8), `criteria` | Opens the screen with cards for those homes |
| `get_homes` | ChatGPT, screen | `homeIds` (1 to 4) | Every fact with value, source and date, plus what is nearby and the listing office |
| `next_pair` | Screen only | `criteria`, `picks` (all taps so far, up to 40) | The next pair, the updated `wants`, how many homes fit, and what the person can choose from |
| `get_pictures` | Screen only | `homeIds` (1 to 8) | A street and an aerial picture of each home, all from Google or all from USDA |

`search_homes` returns:

| Field | Meaning |
|---|---|
| `criteria` | What was searched, repeated back |
| `total` | How many homes fit everything |
| `relaxed` | The filters we loosened because nothing fit, usually one. Then `total` is 0 and `homes` are the closest |
| `note` | Something ChatGPT must say, such as "some of these listings may be gone by now" |
| `homes[]` | `id`, `address`, `place`, `location`, `type`, `price`, `beds`, `baths`, `sqft`, `yearBuilt`, `listedOn`, `asOf`, `match`, `has` (every known feature), `lacks` and `unknown` (only Musts and wants) |
| `byPlace[]` | `place`, `status`, `asOf`, `total`, `medianPrice`, `topMatch` |

`status` is `ready`, `unknown_place`, `live_limit_reached`, or `not_loaded` when a live search failed or a search named more than one new place. `next_pair` lists such places in `notLoaded`.

A pick is `{ kind: "homes" | "features", a, b, answer: "a" | "b" | "both" | "neither" }`.

### Rules

- **All tools only read.** Users can choose to [approve tools that make changes](https://developers.openai.com/plugins/changelog), so read-only tools should avoid those prompts. A live search saves public listings, never anything of the user's.
- **Search and show are separate**, as OpenAI [recommends](https://developers.openai.com/plugins/build/chatgpt-ui). ChatGPT can search several times, then draw once.
- **Unknown home IDs are refused**, so ChatGPT can't show a made-up home.
- **Picking goes fullscreen after Start**, because [UI rules](https://developers.openai.com/plugins/concepts/ui-guidelines) don't allow multi-step flows in a chat card. Results also show in chat as cards.
- **The screen keeps ChatGPT in sync** by replacing one hidden note with the criteria, taps and homes shown. If someone types a change while picking, ChatGPT reopens picking with that change and the same taps. It never posts a chat message on its own.
- **Guidance for ChatGPT** lives in the server's instructions: open the tap screen when someone is unsure, never invent homes, never ask about kids, and say what we can't check.
- **No login in v1.** Nothing is saved across chats.

### One conversation

```mermaid
sequenceDiagram
  actor P as Person
  participant C as ChatGPT
  participant S as Our screen
  participant V as Our server
  P->>C: I don't know what I want
  C->>V: start_picking
  V->>S: opens
  S->>V: next_pair with no taps
  V->>S: first pair
  loop each tap
    P->>S: taps a picture
    S->>V: next_pair with all taps
    V->>S: next pair, new ranking
  end
  S->>V: search_homes
  V->>S: real homes, best first
  S->>C: note: criteria, homes shown
  P->>C: Make it cheaper
  C->>V: search_homes with a lower price
  C->>V: show_homes
  V->>S: new cards
```

Someone who knows what they want skips the picking.

## 5. Matching and learning

1. **Filter** by place, buy or rent, budget, beds, baths and Musts. Homes where a Must, or the beds or baths asked for, is `unknown` stay, but rank last and say so.
2. **Score** each want: yes = 1, unknown = 0.5, no = 0. Wants higher in the list weigh more. The % match is the weighted average, so missing data can't look like a perfect match. Equal homes come newest listed first. With no wants, there is no percentage.
3. **Learn:** replay all taps from the start. Picking home A raises the features only A has and lowers those only B has. "Both" raises both, and "Neither" lowers both. Undo removes the last tap.
4. **Ask next:** choose the pair that tests the features we are least sure about, with homes near the budget.
5. **What the user set wins.** While picking, `criteria.wants` holds only what the user typed or placed by hand. `next_pair` keeps those first, in that order, and adds learned wants after them.
6. **No exact match:** find the home that misses the fewest filters by the least, loosen only those, and show the closest homes first.

**Simulation:** we let 200 made-up users, with random tastes, tap on 800 made-up homes. Their favorite feature was in the top 3 for 69% of them after 12 taps, and for 82% after 20. This shows the method can learn, not how it does with real people.

## 6. Database

Everything is in the `data` folder, which is a Docker volume on the server.

| File | Holds |
|---|---|
| `dream-house.db` | `homes`: one JSON profile per home. `rentcast_calls`: every call, with its time, search and result count. `map_files` and `flood`: map data saved by live searches |
| `pictures.sqlite` | How many Google pictures we used each day |
| `records.db` | County addresses and flood zones. Only the second command below uses it |
| `rentcast/` | Every raw RentCast response |

No users, criteria or taps are stored.

**To refresh the homes,** run these on the machine with the RentCast key. On the server, put `docker compose exec app` before each.
1. `bun src/loader/fetch-listings.ts 2027-01` uses RentCast calls. The name marks the refresh, and running the same name again reuses what is saved. Add `1` at the end to fetch only the first page per area.
2. `bun src/loader/build-homes.ts` uses none, so rerun it freely.
3. Restart the server, because it reads the homes at startup.

## 7. First test: do addresses match?

**Yes, so the free plan works.** Run on 2026-12-31 with 2 RentCast calls: the 500 most recently seen sale listings in each city, without empty land.

| Matched to one public record | Chicago | San Francisco |
|---|---|---|
| Houses and townhouses | **92%** (143 of 156) | **74%** (72 of 97) |
| Condos | 66% (105 of 159) | 89% (197 of 221) |
| Multi-family | 72% (60 of 83) | 89% (131 of 148) |

- **Target:** 85% of houses, and no wrong address in 50 matches checked by hand. We found no wrong address. All San Francisco matches were within 150 m of the listing. Cook County's address file has no locations to compare.
- **San Francisco is below target,** but 13 of its 25 misses are single units in a building that has one record for all of them. Matching by map location would give those units the whole building's facts, so we don't. Unmatched homes keep their listing facts, and the rest is `unknown`.
- **Fixes came from this same sample,** such as ignoring the "HSE" that ends some Cook County addresses. The first run gave 86% and 73%. New listings may score a little differently.

**What the real records taught us**
- **Matched Chicago houses and multi-family homes** always had porch, garage, basement, fireplace and air conditioning filled in. Condos have none of these.
- **Size and bedrooms come from the listing first.** Size differed by more than 25% in 63 of 144 Chicago homes.
- **Some records describe a house that is gone,** such as an 1888 record for a 2026 listing. If the listing is over 5 years newer, we don't use the record.
- **San Francisco listings can be old:** 99 of 500 were listed over 180 days ago. Show how long a home has been listed.
- **We don't know the number of active listings yet.** RentCast's total was 137,262 for Chicago and 40,323 for San Francisco, far above the counts in section 3. RentCast returns [only active ones by default](https://developers.rentcast.io/reference/sale-listings), so its idea of active is probably out of date.

**How it works**
1. Download the public addresses first, so a problem there can't waste a call.
2. Fetch the listings and save the raw responses.
3. Write addresses the same way on both sides (`Street` to `ST`, `North` to `N`), then match on house number, street and unit. ZIPs must agree when both sides have one. San Francisco's records have none.
4. Ignore side lots and parking spaces. If two homes could fit, use neither.

## 8. Tested and open

The ChatGPT answers are from one run on 2026-12-31, on the web, with one model. Phones are untested.

| Question | What we know |
|---|---|
| Do all current listings fit the 50 calls? | Bay Area sales fit. Chicago sales and all rentals have more than we can load (section 3) |
| Does ChatGPT repeat the criteria correctly? | Yes, in every search we tried |
| Do read-only tools run without approval prompts? | Yes |
| What happens when someone types while picking is fullscreen? | It works. The new screen replaces the old one, which keeps its taps in the chat |
| Are taps fast enough? | Yes, 340 to 450 ms each through a tunnel to a Mac |
| May we show Cook County data publicly? | Read its terms before launch. The catalog page states no license |
