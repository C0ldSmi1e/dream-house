# AGENTS.md

Rules for coding agents working on Dream House, a ChatGPT plugin that helps people find real US homes by reacting to pictures instead of describing what they want.

**Before you code,** read the parts of these that your task touches:
- [Product design](docs/PRODUCT_DESIGN.md): what we build and why
- [System design](docs/SYSTEM_DESIGN.md): parts, tools, data and build order

This file doesn't repeat them. If code and a design doc disagree, don't pick one silently: say so, and fix the wrong one in the same PR.

## Goals

1. **Real search.** Any US place and any criteria return real homes, or a plain statement of what we can't check.
2. **Easy to use.** Someone who can't describe their dream house finds a good match by tapping. Pictures first, few words.
3. **Elegant engineering.** Small parts with one job each, easy for a person or an agent to read.
4. **$0 a month in data costs.**

This is a real product, not a demo. When a shortcut works only for the demo, don't take it.

## Never

- **Call RentCast from development, tests or CI.** Use saved responses. Live calls happen only on Daniel's server. The free plan has 50 calls a month and extra calls cost money.
- **Bypass the RentCast call counter,** or raise its limit without Daniel's OK.
- **Put a key or raw data in git, logs or chat.** Keys live in `.env`, raw data in `data/`. Check that both are git-ignored before creating either.
- **Show a made-up home as real.** Made-up homes belong only in tests and the test plugin, and must be labeled.
- **Turn `unknown` into `no`,** or guess when two records could match.
- **Hard-code for a sample city, home or phrase.** Questions and options come from the loaded data.
- **Scrape listing sites,** or store owner names or Street View images.
- **Ask about kids or family,** or filter homes by them. This is a fair housing risk.

## Write code

- **Keep the boundaries.** Core is pure functions. Tools hold no logic. Only the loader fetches outside data. Details are in [System design, section 1](docs/SYSTEM_DESIGN.md#1-overview).
- **Build only what the task needs.** No speculative options, layers or fallbacks.
- **Reuse before adding.** Don't start a second package, Dockerfile, test runner or copy of a type. Add a dependency only when it clearly beats a few lines of code, and say why in the PR.
- **Use the design's words** in names: `criteria`, `wants`, `musts`, `picks`.
- **Check data where it enters:** tool inputs, API responses and record files. Trust it after that.
- **Fail loudly.** Never swallow an error or return made-up data in its place. Tell the user what happened in plain words.
- **Comment on why, not what.** Delete dead code.

## Check your work

- **Test behavior that could break:** filtering, ranking, learning, address matching and the call counter. Include `unknown` values and empty results. Use at least two different areas, so nothing fits only one.
- **Run it, don't assume.** Use the real tool or screen before calling it done. For screen changes, look at it at phone and desktop width.
- **Look up platform behavior** in the current docs below. ChatGPT plugins change often, so don't rely on memory.
- **Report honestly.** Say what you tested, what you didn't, and what is a guess. "Works locally" is not "works in ChatGPT".

## Pull requests

- One purpose per PR, branched from `main`. Daniel merges.
- Say what changed, why, and how you checked it. For screen changes, add a screenshot.
- If a decision or finding changes the design, update its doc in the same PR.
- Ask Daniel before anything that costs money, changes the goal or can't be undone. Otherwise choose, and say what you chose.

## Write for people

Keep replies, docs, PRs and comments short and scannable:

- Lead with the result or the question.
- Use short sentences, bullets and plain words. Cut filler.
- Short never means incomplete. Keep risks, limits and next steps.

## Commands

There is no code yet. The first PR that adds code also adds its install, run, test and type check commands here.

## Resources

**ChatGPT plugin**

| When you | Read |
|---|---|
| Start out | [Plugin docs](https://developers.openai.com/plugins), [examples](https://developers.openai.com/plugins/build/examples) |
| Define or change a tool | [Plan tools](https://developers.openai.com/plugins/plan/tools), [MCP server](https://developers.openai.com/plugins/build/mcp-server) |
| Build the screen | [ChatGPT UI](https://developers.openai.com/plugins/build/chatgpt-ui), [UI guidelines](https://developers.openai.com/plugins/concepts/ui-guidelines), [reference](https://developers.openai.com/plugins/reference) |
| Test in ChatGPT | [Connect](https://developers.openai.com/plugins/deploy/connect-chatgpt), [troubleshooting](https://developers.openai.com/plugins/deploy/troubleshooting) |
| Handle user data or prepare to submit | [Security and privacy](https://developers.openai.com/plugins/guides/security-privacy), [plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines), [submission](https://developers.openai.com/plugins/deploy/submission) |
| Suspect something changed | [Changelog](https://developers.openai.com/plugins/changelog) |

**Data**

| Source | Read |
|---|---|
| RentCast | [Listing fields](https://developers.rentcast.io/reference/property-listings-schema), [billing](https://developers.rentcast.io/reference/billing-and-pricing), [terms](https://www.rentcast.io/terms-api) |
| Chicago area records | [Cook County dataset](https://catalog.data.gov/dataset/assessor-single-and-multi-family-improvement-characteristics), [field list](https://ryanzomorrodi.github.io/PA470/posts/cook_part_1/index.html) |
| San Francisco records | [City tax rolls](https://catalog.data.gov/dataset/assessor-historical-secured-property-tax-rolls) |
| Nearby places and buildings | Overture Maps: [places](https://docs.overturemaps.org/guides/places), [buildings](https://docs.overturemaps.org/guides/buildings) |
| Home fronts | [Street View policies](https://developers.google.com/maps/documentation/streetview/policies) |

**Our mockups** (private to Daniel, so ask if you can't open them)

- [Clickable demo](https://claude.ai/artifact/BzyGDVLt62GXFi56dUC4st): how it should feel. Its homes are made up.
- [Tools and data flow](https://claude.ai/artifact/Vep8sHT6wRgMNoFwzBGAZi): example inputs and outputs. If it differs from the system design, the system design wins.
