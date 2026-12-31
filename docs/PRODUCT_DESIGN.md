# Dream House: product design

A ChatGPT plugin that helps people find real US homes, to rent or buy, by reacting to pictures instead of describing what they want.

> You don't have to know your dream house. You'll know it when you see it.

- **Stage:** built, and tested in ChatGPT on a computer. Last updated 2026-12-31.
- **Demo:** [clickable mockup](https://claude.ai/artifact/BzyGDVLt62GXFi56dUC4st). Its homes are made up. It shows the feel, not the data.
- **How we build it:** [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md).
- **How to read this:** sections 1 to 6 are decided. Section 7 is untested or open, so don't treat it as fact.

## 1. Problem

- Most people can't describe their dream house, but search tools ask them to.
- People learn what they want by looking. In a [small study](https://pages.stern.nyu.edu/~ddzyabur/index_files/Recommending%20Products%20to%20Adaptive%20Decision%20Makers.pdf), 42 of 79 people substantially changed their criteria after viewing 12 listings.
- [Zillow](https://www.zillow.com/news/how-zillows-app-in-chatgpt-expands-listing-reach-and-protects-industry-rules/), [Redfin](https://www.redfin.com/news/redfin-debuts-its-home-search-app-in-chatgpt/) and [Realtor.com](https://www.realestatenews.com/2026/03/30/realtor-com-the-latest-portal-to-launch-search-app-in-chatgpt) already offer listing search in ChatGPT. We compete on finding the right fit, not on having the most listings.

## 2. User flow

1. **Start:** choose rent or buy, place and budget. Each can be skipped. "Anywhere" compares places first.
2. **Pick:** tap between two homes or two features. "Both" and "Neither" are also answers.
3. **Rank:** taps build a ranked list of preferences. The user can reorder it or mark an item as a **Must**.
4. **Results:** real homes sorted by % match. Each has **More like this**.
5. **No exact match:** show the closest homes, never an empty page.

People who know what they want can type it at any point.

## 3. UX rules

- **Pictures first.** Use pictures and icons to show differences, with labels of one or two words.
- **Cards show good features only.** Details shows everything, including weak points and unknowns.
- **Tap, don't type.** Beds and baths are 1+ to 4+ buttons. Budget is a slider.
- **Describe the home, not the user.** Don't assume they are buying, and don't give advice.
- **Never ask about kids**, because fair housing rules make this sensitive. If someone types "2 kids", offer options such as 3+ beds or a nearby park and let them choose.
- **Criteria adapt.** Offer only features that homes in the area have.
- **Be honest.** Label example photos as examples. If we can't check a wish, such as a sunny kitchen, say so.

## 4. Data

| Need | Source | Limits |
|---|---|---|
| Homes for sale and for rent | [RentCast](https://developers.rentcast.io/reference/property-listings-schema) | 50 free calls a month. No photos, descriptions or features such as a garage |
| Features, such as an enclosed porch, garage or basement | Free public records | Good in the Chicago area, thin in the Bay Area |
| Home fronts | [Google Street View](https://developers.google.com/maps/documentation/streetview/policies) | Load live, don't store. May be old or missing |
| Lots from above | Google satellite, or [USGS aerial photos](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip) without a key or past the daily cap | Never mix the two on one screen: [Google's terms](https://cloud.google.com/maps-platform/terms) (3.2.3e) |
| Feature examples, such as a garage | Our own drawings. [Unsplash](https://unsplash.com/license) photos next | Never shown as a specific home |
| Shops, parks and flood risk | Overture Maps and FEMA | FEMA usage limits not checked |

- **Results must be real homes.** Made-up homes are only for the mockup.
- **Unknown is not "no".** Every fact is `yes`, `no` or `unknown`. A blank HOA fee does not mean there is no HOA.
- **No scraped listing photos.** [OpenAI's guidelines](https://developers.openai.com/plugins/plugin-guidelines.md) ban unauthorized scraping.

## 5. Search

1. **Prepare:** merge listings, records and map data into one profile per home, in a normal database.
2. **Understand:** ChatGPT turns typed wishes into criteria.
3. **Filter:** only place, rent or buy, size, budget and Musts remove homes.
4. **Rank:** everything else affects the % match.
5. **Learn:** each tap changes the preference weights with simple math. The next pair tests what we are least sure about.

- **No vector database or machine learning for now.** Search needs exact answers, and simple math works from the first tap and can explain a match.
- **Don't overfit.** Questions and options come from the loaded homes. Never hard-code for a sample city, home or phrase.

## 6. Demo story

1. Maya wants a home but can't explain what she wants.
2. She taps through a few pairs.
3. Her taste appears as a ranked list.
4. She finds real homes that fit.

The full script is in [DEMO.md](DEMO.md).

## 7. Untested or open

| Question | What we know | Next step |
|---|---|---|
| How complete are real records? | [Checked with 1,000 listings](SYSTEM_DESIGN.md#7-first-test-do-addresses-match): 92% of Chicago houses and 74% of San Francisco houses match a record. Chicago houses have the features, condos don't | Show `unknown` for the rest |
| Can we support front porch, deck, basement and mature trees? | Cook County lists basements and enclosed porches only. No field for open porches, deck or trees | Don't ask about them in areas without data |
| Can we show interiors? | No source we can use yet | Launch without them, and say so |
| Does the ranking learn fast enough? | In simulations, the favorite feature reached the top 3 in 55% of runs after 12 taps | Improve it, then try it with real people. Keep manual reordering |
| Which places does "Anywhere" compare? | The Bay Area and Chicago area, prepared ahead of time | Add more if the call budget allows |

**Next:** build the loader. The RentCast key stays only on Daniel's server. Never commit it.
