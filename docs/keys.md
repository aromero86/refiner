# Keys

[Español](es/teclas.md)

These are the default keys. All of them can be changed in `config.toml`:
[Customize → Keys](configuration.md#keys). `k` inside the app shows the ones you
have, in this same order.

**Panels**

| Key | Action |
|-----|--------|
| `← →` | Move the focus between panels: tree │ diff |
| `b` | Auto-hide the tree while the diff has the focus |
| `[` `]` | Narrow / widen the tree |

**File tree**

| Key | Action |
|-----|--------|
| `↑ ↓` | Navigate (wraps around) |
| `enter` | Expand or fold a folder · focus the diff on a file |
| `tab` | Switch between CHANGES and ALL: ALL lists the whole repo, so you can read and comment on files nobody has touched |
| `space` | Stage / unstage the whole file |
| `p` · `⌃p` | Fuzzy file finder: space-separated terms, in any order |

**Diff**

| Key | Action |
|-----|--------|
| `↑ ↓` | Scroll, through the cards' rows too |
| `⇧↑ ⇧↓` | Extend a multi-line selection |
| `⌃u ⌃d` | Half a page up / down (also `pgup` / `pgdn`) |
| `home` / `end` | Go to the first / last row (`G` also goes to the end) |
| `h` / `H` | Jump to the next / previous hunk (the next block of changed lines, wrapping around at the end) |
| `space` | Stage / unstage the line, or the whole selection (cards are skipped) |
| `enter` | Go to the card of this line's thread, or start a new one on the selection |
| `tab` | Cycle the view: DIFF → SPLIT → NORMAL |
| `e` | Open the file in your editor, at the cursor's line |

**Review threads**

| Key | Action |
|-----|--------|
| `enter` | On a card: expand or fold it (folded, it shows the header and one preview line) |
| `r` | On a card: reply (the textarea opens right below) |
| `e` | On a card: edit your last comment in the thread |
| `x` | On a card: resolve the thread, or reopen it (resolved, it folds to a single dimmed row) |
| `D` | On a card: delete the whole thread (asks for confirmation) |
| `R` | On a card or in the list: this worktree's Claude answers that thread right there (`/refine-resolve <id>`), starting it if needed. It shows "Claude answering…" until it replies, and "new reply" until you look at it |
| `z` | Expand all the file's cards, or fold them all |
| `n` / `N` | Next / previous thread, across files in tree order |
| `c` | List all the repo's threads, grouped by file: `enter` jumps to the card, `x` resolves or reopens, `D` deletes it (asks first), `R` sends it to Claude, `o` hides the resolved ones |
| `alt+enter` | Save what you wrote (`alt+s` and `⌃s` work too) |
| `esc` | Cancel writing |

Card keys (`enter`, `r`, `e`, `x`, `D`) are handled **before** the
global ones when the cursor is on a card: there `r` replies instead of refreshing, and `e`
edits instead of opening the editor. Off a card they are the usual ones again.

**Session**

| Key | Action |
|-----|--------|
| `r` | Refresh: re-reads git and `.refiner/comments.json` |
| `g` | Open lazygit |
| `ctrl+space` | Write in this worktree's Claude (starts it if it is not running, resuming its last conversation); inside, the same key goes back to the files. Every other key belongs to Claude, `ctrl+c` included |
| `a` | Claude in a new terminal, in this worktree and with its name; it resumes its last conversation |
| `T` | A shell in a new terminal, in this worktree |
| `w` | Show or hide the worktrees panel, to the left of the tree |
| `ctrl+↑ ctrl+↓` | Previous / next worktree, from anywhere, Claude included |
| `W` | Worktrees menu: `↑↓` picks, `enter` switches to one, `n` creates one, `D` deletes one, `C` deletes all the clean merged ones, `esc` closes |
| `k` | This help (`?` too) |
| `t` | Theme picker: `↑↓` really applies it to the diff behind, `enter` keeps it, `esc` brings back the previous one |
| `q` / `esc` | Quit (asks for confirmation first) |
| `⌃c` | Quit immediately, from anywhere, without confirmation |

Inside each overlay, also:

- **File picker** (`p`): `↑↓` or `⌃p` / `⌃n` to move, `enter` opens, `esc`
  closes. Everything else goes to the text field.
- **Thread list** (`c`): opens on the thread under the cursor, grouped by
  file in tree order, with each one's severity badge. `↑↓`,
  `enter` jumps to the card, `x` resolves or reopens without leaving, `D` deletes it (asks first), `R` sends it to Claude, `o` toggles between
  open only and all (remembered for the session), `esc` or `c` close.
- **Help** (`k`): `↑↓`, `⌃u` / `⌃d`, `home`; `esc`, `k`, `?` or `q` close.
- **Themes** (`t`): `↑↓` previews, `enter` saves the choice, `esc`, `t` or `q`
  restore the previous theme.
- **Confirmations** (quit, delete a thread): `y` or `enter` confirm, `n`, `esc`
  or `q` go back.

Overlays are modal: they swallow any other key instead of letting it act
on what is behind them.

`r`, `g`, `c`, `p`, `k`, `t`, `b`, `[`, `]`, `q` and the `← →` arrows belong to
no panel, so they work the same from the tree and from the diff. If you bind one of them
to something in a panel, that panel wins.

`j`/`k` do **not** navigate. They were an undocumented vim alias and `k` was needed for
help; use the arrows, `⌃u`/`⌃d`, `home`/`end` or `G`, or
[bind them yourself](configuration.md#keys).
