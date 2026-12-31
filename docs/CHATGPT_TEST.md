# Try the plugin in ChatGPT

This answers the ChatGPT questions in [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md#8-untested). It works with made-up homes too, which need no API key.

First [put it online and connect ChatGPT](DEPLOY.md).

## 1. Try these

On the server, watch what ChatGPT sends: `docker logs -f dream-house`. Each line has the tool, its input and the server's time in ms. Leave personal details out of the chat, because these lines record what you type.

| Say or do | Look for |
|---|---|
| **A.** "Find a 2 bed to buy in Oakland under $900k, near a park, older, with a sunny kitchen" | Only 2 beds appear. `sunny kitchen` is in `cannotCheck`. ChatGPT says the homes are made up |
| **B.** "Cheaper", then "3 beds", then "only with no HOA" | Each `search_homes` line keeps everything from before and changes one thing |
| **C.** "Compare Bay Area places to buy under $1M" | One search with "Bay Area", answered per city |
| **D.** "Tell me about the second one" | The right home, with weak points and unknowns |
| **E.** "I don't know what I want", then tap through 8 pairs | Picking opens fullscreen. Note the ms under the ranking |
| **F.** While picking is fullscreen, type "only in Chicago" | Picking carries on with Chicago homes, and your taps are kept |
| **G.** After **See homes**, type "make it cheaper" | The search includes the wants you tapped |
| **H.** Repeat E on a phone | Same, and pictures fit |

## 2. What decides it

| Question | Good | If not |
|---|---|---|
| Does ChatGPT repeat the criteria? | B and G lose nothing | Return a short code that ChatGPT passes back |
| Are there approval prompts? | None, in any step | `show_homes` also does the search |
| Does typing in fullscreen work? | F updates the homes, and no taps are lost | Return to the chat view first |
| Are taps fast enough? | Most take under 500 ms (our own cutoff) | Load the next pairs early |
