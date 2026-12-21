# Review in the browser

[Español](es/web.md)

```
/refine-web localhost:4200      → Chrome opens on your app with the overlay
  C · click an element          → thread anchored to that element, with a screenshot
  … you navigate, reload …      → the pins stay there, on every page
/refine-resolve                 → the agent reads the screenshot, changes the code,
                                  re-shoots the element and replies to you
                                  → the pin turns green in the browser
```

`refiner web <url>` launches Chrome (or Chromium, Brave, Edge; `REFINER_CHROME` wins)
with a **profile of its own per repo** in `~/.config/refiner/chrome/`. Your everyday
Chrome isn't touched, and since the profile persists, you log in to your app once.
**There is no extension**: the overlay is injected through the DevTools protocol into
an *isolated world*, so it survives any navigation (reloads, SPA routes, new tabs),
the page can't see it and its CSP doesn't affect it.

On the page:

| Key | |
|-----|-|
| `C` | comment mode: click an element; `↑`/`↓` goes up to the parent / back; `enter` picks the highlighted one |
| `shift+C` | panel with **all** threads, grouped by page; clicking one takes you there |
| `esc` | cancel / close |
| `⌘↵` | post the comment or the reply |

Pins are purple; green when the agent has replied and it's your turn; grey for
resolved ones (hidden unless you tick *resolved*). A thread's card is the same
conversation as in the TUI: markdown, replies, ✓ Resolve, Delete with confirmation.

**Pages are routes, not URLs.** A thread on `/users/42/edit` also shows up on
`/users/7/edit`: ids (numbers, UUIDs, long hex) collapse to `:id`, and the host and
query are ignored, so the same thread holds on `localhost:4200` today and on `:4201`
tomorrow. The hash counts if it's routing (`#/route`).

**Threads follow the element.** What's saved isn't "the element" (it's recreated on
every render) but a fingerprint: test id (`data-testid`, `data-cy`…), id, text,
accessible name, stable classes (not the generated ones), CSS path and position. On
every load the candidates are voted on: `exact` if the usual one is still there,
`moved` (pin with a dashed border) if another element gathers enough signals, `lost`
if none does. In that case the thread stays in the panel, without a pin, and isn't
lost.

**From the element to the code.** When a thread is created, refiner asks the
framework, in development mode, who owns that element: Angular
(`ng.getOwningComponent` → the class via `git grep` → its `templateUrl`, with the
element's line), React (fiber → component and `_debugSource`), Vue (`__file`), Svelte
(`__svelte_meta`) or the attributes of *code inspector* style plugins
(`data-insp-path`…). It also takes a screenshot of the element with a box around it,
into `.refiner/shots/` (outside git: it ignores itself). With that, the agent knows
which file to open and *sees* what you saw.

**The agent closes the loop with its own eyes:**

```bash
refiner web shot <thread-id>   # reopens the page, finds the element again, new screenshot
refiner web list               # the web threads, one JSON line each
```

`shot` reuses the Chrome you have open (same cookies) or starts a headless one on the
same profile, and returns `{status, text, shot, before}` so the agent can compare
before and after. If the page doesn't load it says so (`error`), instead of letting a
`lost` look like "your change deleted the element".

Threads go to **`.refiner/web-comments.json`**, with the same `Store` as
`comments.json` (merging with concurrent writes, atomic writes, read-only mode if the
file is broken) and the same shape, except that `file` is the page and the real
target goes in `web`. It's a separate file because `comments.json` is a contract with
the VSCode extension in which every thread is a file plus lines.
