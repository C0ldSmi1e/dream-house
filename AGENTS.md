# AGENTS.md

Dream House is a ChatGPT plugin that finds real US homes. People react to pictures instead of describing what they want.

## Goals

- Real homes for any criteria, and honest about what we can't check
- Smooth to use: tap, look, few words
- Simple, elegant code
- $0 a month in data costs

## Principles

1. **Simplest thing that works.** Build what the task needs and nothing more. Prefer deleting to adding.
2. **One job per part.** Logic is pure functions. Network and database stay at the edges.
3. **Solve the general case.** Never hard-code for a sample city, home or demo.
4. **Never fake it.** Unknown stays unknown, errors are visible, and made-up homes are labeled.
5. **Prove it works.** Run it, test what could break, and say what you didn't check.
6. **Check the docs, not your memory.** ChatGPT plugins change often.
7. **Write for people.** Clear names, short docs, small PRs. Lead with the point.
8. **Check data with [Zod](https://zod.dev) where it comes in:** API responses, public records, settings, tool inputs. Derive types from the schemas.
9. **File names are kebab-case**, such as `top-bar.tsx`.

## Hard limits

- No live RentCast calls in development or tests. Use saved responses, because extra calls cost money.
- No keys or raw data in git.
- Ask Daniel before spending money or doing anything that can't be undone.

## Commands

[Bun](https://bun.com/docs) 1.4 is the runtime, package manager, bundler and test runner. Don't add Node, npm or Vite. Bun runs the TypeScript directly, so only the screen has a build step.

| Command | Does |
|---|---|
| `bun install` | Installs everything |
| `bun run dev` | Builds the screen, then runs the server on port 3000 |
| `bun test` | Runs every `*.test.ts` in `test/` |
| `bun run check` | Checks types |
| `bun src/loader/build-homes.ts` | Rebuilds the homes from saved listings, with no RentCast calls |
| `docker compose up -d --build` | Runs it like the real server. Needs a Docker network: `docker network create tunnel-net`. Files that must survive go in `/app/data` |

## Resources

- [Product design](docs/PRODUCT_DESIGN.md): what we build and why. Read before changing what users see.
- [System design](docs/SYSTEM_DESIGN.md): parts, tools, data and build order. Read before writing code.
- [ChatGPT test](docs/CHATGPT_TEST.md): what to try in ChatGPT, and what to look for.
- [Deploy](docs/DEPLOY.md): how to put the plugin online with real homes.
- [Demo](docs/DEMO.md): the script for the demo video.
- [ChatGPT plugin docs](https://developers.openai.com/plugins): [tools](https://developers.openai.com/plugins/plan/tools), [UI](https://developers.openai.com/plugins/build/chatgpt-ui), [testing](https://developers.openai.com/plugins/deploy/connect-chatgpt)
- [RentCast docs](https://developers.rentcast.io/reference/property-listings-schema): listing fields
- [Clickable mockup](https://claude.ai/artifact/BzyGDVLt62GXFi56dUC4st): how it should feel. Its homes are made up.

If code and a design doc disagree, fix the wrong one in the same PR.
