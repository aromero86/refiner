# refiner

**English** · [Español](README.es.md)

**One worktree per task, one Claude in each, and you iterating from the terminal.**

refiner creates and sets up a worktree for each task, starts its Claude Code, and
tells you which one is working, which one needs you and which one is done. You
review its diff, leave comments on the lines, and go round again until it's
ready. Once it's merged, refiner cleans it up.

![refiner: five worktrees with their port, their setup and what their Claude is doing, next to a diff with review threads](docs/img/hero.webp)

<p align="center">
  <a href="https://aromero86.github.io/refiner/">Website</a> ·
  <a href="#install">Install</a> ·
  <a href="docs/keys.md">Keys</a> ·
  <a href="docs/usage.md">Usage</a> ·
  <a href="docs/threads.md">Threads and agents</a> ·
  <a href="docs/configuration.md">Customize</a>
</p>

## The loop

| | | |
|-|-|-|
| **Create** | `W` `n` | The branch starts from `origin/main`, with no upstream, and you land in the new worktree. |
| **Set up** | `refiner.toml` | Installs dependencies, copies `.env` and gives it ports of its own. |
| **Delegate** | `ctrl+space` | Its Claude starts inside refiner and picks up its last conversation. |
| **Watch** | `w` `ctrl+↑↓` | Each worktree says whether its Claude is working, needs you or is done. |
| **Iterate** | `enter` `R` | You comment on a line; Claude makes the change and answers right there. |
| **Ship and clean up** | `space` `C` | Stage line by line; once it's merged, one key removes the worktree. |

## What it does

### Worktrees that set themselves up

What a new worktree needs, the repo says, in files you commit:

```toml
# refiner.toml
[worktree]
setup = "bun install"             # when a worktree is created, in the background
archive = "docker compose down"   # before it is removed
```

```gitignore
# .worktreeinclude: files git ignores, copied over from the main worktree
.env
```

Each worktree also gets ten ports of its own, always the same ones, starting at
`$REFINER_PORT`, which its setup and its Claude both see: `bun run dev --port
$REFINER_PORT` runs several worktrees side by side without clashing. More in
[docs/usage.md](docs/usage.md#setting-up-each-worktree).

<p align="center"><img src="docs/img/panel.webp" width="300" alt="Worktree panel: each one's port, a setup running, Claude working and done, a merged branch"></p>

### Know what each agent is doing

The worktree panel (`w`) shows each worktree's branch, port, changes, whether it's
merged, and what its Claude is doing: **working**, **needs you**, **finished** or
**idle**. It knows from Claude Code's hooks, without touching your settings, and
when one you're not looking at needs you or finishes, you get a desktop
notification. `ctrl+↑↓` jumps to the previous or next worktree from anywhere, and
`W` opens the menu to create, switch, delete, or clean up the merged ones.

![Worktree menu](docs/img/menu-crop.webp)

### Claude inside, one per worktree

`ctrl+space` puts you in this worktree's Claude (starting it if needed, and
resuming its conversation); the same key takes you back to your files, with the
focus where you left it. Inside, every key is Claude's except that one and
`ctrl+↑↓`.

![Claude Code inside refiner](docs/img/claude-crop.webp)

### Iterate on the code, not in a chat

`enter` on a line (or a selection) opens a thread right there, as a card inside
the diff. Threads live in `.refiner/comments.json`: you, the **Refiner** VSCode
extension and any agent read and write the same file, and refiner reloads on its
own whenever someone touches it.

`R` has this worktree's Claude make the change you asked for and answer in the
thread. Each thread shows where it stands: pending, **Claude answering…**, **new
reply** until you read it, or resolved. An agent never closes a thread: that's
your call (`x`). `/refine-review` and `/refine-resolve` do the same for every
thread at once.

![Thread list with each thread's state](docs/img/threads-crop.webp)

### Clean commits without leaving the diff

`space` stages the line or the selection: refiner builds the patch and hands it to
`git apply --cached`, so a big change splits into commits that make sense. Three
views (`tab`): unified, **SPLIT** and the file as it ends up, with syntax
highlighting and a minimap.

![SPLIT view with threads](docs/img/split-crop.webp)

### UI review

`refiner web <url>` opens Chrome on your app with a Figma-style overlay: `C`,
click an element, and the thread sticks to it, with a screenshot and the
component's source file. The agent fixes it and takes a new screenshot to check.
[More in docs/web.md](docs/web.md).

### Why the terminal

- **Your git and your Claude Code:** plain git worktrees and the `claude` you
  already use, with your account and your settings. Close refiner and it's all
  still there.
- **The setup lives in the repo:** `refiner.toml`, `.worktreeinclude` and the
  threads are committed, so the whole team shares how a worktree gets set up.
- **Keyboard, Linux and macOS:** inside tmux, over SSH, or in your usual terminal.

Four built-in themes (`t` previews them live), a configurable palette and syntax
colors, [keys you can rebind](docs/configuration.md#keys), your editor at the cursor's
line (`e`) and lazygit (`g`) in a floating window.

<table>
  <tr>
    <td><img src="docs/img/light.webp" alt="gruvbox-light theme"></td>
    <td><img src="docs/img/vesper.webp" alt="vesper theme"></td>
  </tr>
</table>

## Install

Needs [Bun](https://bun.sh) 1.3+ and git.

```bash
git clone https://github.com/aromero86/refiner
cd refiner
bun install
bun run install-local    # builds a binary and puts it in ~/.local/bin/refiner
bun run install-skills   # /refine-review, /refine-resolve and /refine-web in Claude Code
```

Then, inside any git repo:

```bash
refiner          # uncommitted changes (working tree + index)
refiner main     # the current branch against main...HEAD
```

Without building: `bun run src/index.ts`. The binary, its assets and the optional
dependencies (tmux, lazygit, your editor) are covered in
[docs/install.md](docs/install.md).

## The keys that matter

| Key | |
|-----|-|
| `W` | Worktree menu: create, switch, delete, clean up the merged ones |
| `ctrl+↑` `ctrl+↓` | Previous / next worktree, from anywhere |
| `ctrl+space` | In and out of this worktree's Claude |
| `w` | Worktree panel |
| `enter` | Open a thread on the line, or expand the card |
| `r` · `x` · `R` | On a card: reply · resolve · have Claude answer it |
| `c` | Every thread in the repo |
| `space` | Stage / unstage the line, the selection or the file |
| `tab` | DIFF → SPLIT → NORMAL in the diff; CHANGES ↔ ALL in the tree |
| `p` | Find a file |
| `k` | Everything else |

The full list: [docs/keys.md](docs/keys.md), or `k` inside refiner.

## Documentation

- [Usage](docs/usage.md): reading the screen, CHANGES and ALL, worktrees, their setup and Claude.
- [Keys](docs/keys.md): all of them, by panel.
- [Threads and agents](docs/threads.md): the `.refiner/comments.json` format, the
  rules for agents, and the skills.
- [UI review in the browser](docs/web.md): `refiner web`.
- [Customize](docs/configuration.md): `config.toml`, keys, themes, palette and languages.
- [Install](docs/install.md): the compiled binary and its assets.

Stack: Bun + [OpenTUI](https://opentui.com) (native Zig core). A port of
[eleview](https://github.com/ngromero86/eleview) (Go + bubbletea), by
[Angel Romero](https://github.com/ngromero86) with Claude Code.

## Development

```bash
bun test               # unit tests + integration against real git
bun run typecheck      # tsc --noEmit
bun run build          # dist/refiner + dist/refiner-assets/
bun run install-local  # the above, plus installing it in ~/.local
bun start              # = bun run src/index.ts
```

The diff engine (`src/diff.ts`) is covered by fixtures generated with the original
Go implementation: `bun test` checks that `buildPartialPatch` produces the **same
patch, byte for byte**, over a corpus of 14 real diffs × 8 selection strategies,
files without a final newline included. On top of that,
`test/staging.integration.test.ts` sets up real git repos and checks that
`git apply --cached` accepts every patch and leaves the index exactly right. If you
touch `src/diff.ts`, those tests are the contract.

A new key is an action in `src/bindings.ts`, a row in `src/keymap.ts` (what `k` shows)
and a line in `config.example.toml` and in both languages' configuration page.
`test/bindings.test.ts` fails if any of them is missing.

[`CLAUDE.md`](CLAUDE.md) holds the invariants you can't see from any single file
(staging index spaces, OpenTUI quirks, how syntax highlighting lines up). Read it
before touching `diff.ts`, `staging.ts` or `syntax.ts`.

## License

MIT, see [LICENSE](LICENSE).
