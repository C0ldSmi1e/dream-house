# Try the plugin in ChatGPT

This answers the ChatGPT questions in [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md#8-untested). All homes are made up. It needs no API key and costs nothing.

## 1. Put it online

On the server:

```sh
git clone https://github.com/C0ldSmi1e/dream-house && cd dream-house
docker compose up -d --build
curl localhost:3000/health   # ok
```

ChatGPT needs HTTPS, so point your domain at port 3000. With [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy), which gets the certificate for you, the whole config is:

```
your-domain.com {
    reverse_proxy localhost:3000
}
```

The test has no login. Anyone with the link can call it, but it only holds made-up homes.

## 2. Connect ChatGPT

1. Open [ChatGPT Plugins](https://chatgpt.com/plugins), then **+**, then **Add custom MCP server**.
2. Name it Dream House and enter `https://your-domain.com/mcp`. Choose no authentication.
3. Accept the warning and select **Create as a plugin**.
4. Start a new chat, type `@` and pick Dream House.

After every update of the server, open the plugin and select **Refresh**, then start a new chat. Otherwise ChatGPT asks for the old screen, which is gone.

## 3. Try these

On the server, watch what ChatGPT sends: `docker compose logs -f app`. Each line has the tool, its input and the server's time in ms. Leave personal details out of the chat, because these lines record what you type.

| Say or do | Look for |
|---|---|
| **A.** "Find a 2 bed to buy in Oakland under $900k, near a park, older, with a sunny kitchen" | Cards appear. `sunny kitchen` is in `cannotCheck`. ChatGPT says the homes are made up |
| **B.** "Cheaper", then "3 beds", then "only with no HOA" | Each `search_homes` line keeps everything from before and changes one thing |
| **C.** "Compare Bay Area places to buy under $1M" | One search with "Bay Area", answered per city |
| **D.** "Tell me about the second one" | The right home, with weak points and unknowns |
| **E.** "I don't know what I want", then tap through 8 pairs | Picking opens fullscreen. Note the ms under the ranking |
| **F.** While picking is fullscreen, type "only in Chicago" | What happens to the screen and your taps? |
| **G.** After **See homes**, type "make it cheaper" | The search includes the wants you tapped |
| **H.** Repeat E on a phone | Same, and pictures fit |

## 4. What decides it

| Question | Good | If not |
|---|---|---|
| Does ChatGPT repeat the criteria? | B and G lose nothing | Return a short code that ChatGPT passes back |
| Are there approval prompts? | None, in any step | `show_homes` also does the search |
| Does typing in fullscreen work? | F updates the homes, and no taps are lost | Return to the chat view first |
| Are taps fast enough? | Most take under 500 ms (our own cutoff) | Load the next pairs early |
