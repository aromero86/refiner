# Customize

[Español](es/configuracion.md)

The configuration lives in `~/.config/refiner/config.toml` (or
`$XDG_CONFIG_HOME/refiner/config.toml`). `bun run install-local`
leaves one there with everything commented out, unless you already have one, which it never
touches. refiner itself only reads it, at startup. Without it, refiner uses the defaults
(Gruvbox Dark, and `$VISUAL` / `$EDITOR` / `nvim` as the editor). Missing fields
also fall back to their defaults, so you can set only what you want to change.

The repo ships [`config.example.toml`](../config.example.toml) with **every**
key commented out, with its default value. To copy it by hand:

```bash
mkdir -p ~/.config/refiner
cp -n config.example.toml ~/.config/refiner/config.toml
```

`refiner --help` prints the exact path it is using.

This file is **yours**: your keys, theme and editor, in every repo. What a **project** needs
(how its worktrees are set up) goes in the `refiner.toml` committed to that repo, covered in
[Usage](usage.md#setting-up-each-worktree). They don't mix: a repo can't change your keys.

## Reference

**Editor and floating windows**

| Key | Default | What it does |
|-----|---------|--------------|
| `editor` | `$VISUAL` → `$EDITOR` → `nvim` | What `e` opens. It is split on spaces: `editor = "code -w"` works. |
| `editor_line` | inferred from the binary | How the line is passed: `"plus"` (`nvim +42 file`), `"suffix"` (`hx file:42`) or `"none"`. It is inferred from the executable's name: `vi`/`vim`/`nvim`/`emacs`/`emacsclient`/`nano`/`pico`/`micro`/`joe`/`kak` → `plus`; `druk`/`hx`/`helix`/`subl`/`zed`/`code`/`codium`/`cursor` → `suffix`; anything unknown → `plus`. |
| `popup_width` | `90` | Width of the floating window for `e` and `g`, as a % of the terminal. Clamped to 20..100. |
| `popup_height` | `90` | Height, same. |

Only tmux and zellij honor `popup_*`: without a multiplexer the child process takes the
whole screen and there is nothing to size.

**Terminal and worktrees**

| Key | Default | What it does |
|-----|---------|--------------|
| `terminal` | `$TERMINAL` → `xdg-terminal-exec` | The terminal `a` (Claude) and `T` (a shell) open in a new window. Split on spaces. |
| `shell` | `$SHELL` → `sh` | What `T` runs in it. Split on spaces. |
| `worktree_dir` | `".."` | The directory `n` creates worktrees in, each named `<repo>-<branch>`. Relative to the main worktree, absolute, or under `~`; created if missing. If you put it inside the repo (`".worktrees"`), add it to `.gitignore`, or every edit there refreshes the main worktree's view. |

**Theme**

| Key | Default | What it does |
|-----|---------|--------------|
| `theme` | `"gruvbox-dark"` | Base palette: `"gruvbox-dark"`, `"gruvbox-dark-hard"`, `"gruvbox-light"` or `"vesper"`. A name that does not exist is ignored and refiner starts with the default. What you pick with `t` overrides this key |

**Palette**: applied on top of the theme. The names describe the ROLE, not the color
(the defaults in the table are `gruvbox-dark`'s):

| Key | Default | Where it shows |
|-----|---------|----------------|
| `primary` | `#fe8019` | Repo name in the header, header border, modal borders, `?` badge (untracked) |
| `accent` | `#fabd2f` | Highlighted keys in the header and overlays, `M` badge, directories in the tree, `▶` marker |
| `focus` | `#8ec07c` | Border of the focused panel, mode labels in the header, `R`/`C` badge |
| `muted` | `#7c6f64` | Line number gutter, border of the inactive panel |
| `foreground` | `#ebdbb2` | Default text: diff context, comment bodies, tint of the minimap thumb |
| `add_bg` | `#32361a` | Background of added lines |
| `del_bg` | `#402120` | Background of deleted lines |
| `add_fg` | `#b8bb26` | `+` sign, `A` badge |
| `del_fg` | `#fb4934` | `-` sign, `D` badge, error banner, a card's `lost — was L…` |
| `staged_bg` | `#23303d` | Background of lines already in the index |
| `staged_fg` | `#83a598` | Foreground of those lines, and their band in the minimap |
| `thread` | `#4c2b3d` | **Background** of the gutter on commented lines, and the minimap band. Text on top of it must stay readable |
| `thread_label` | `#fbf1c7` | The line numbers drawn on that background |
| `thread_marker` | `#d3869b` | The `●` next to files with threads in the tree, and the `┃` bar of the cards. It is a **foreground**: that is why it is a separate key from `thread`, which is a dark background |
| `tree_guide` | `#665c54` | The `├ └ │` lines that draw the tree's structure |
| `cursor_bg` | `#3c3836` | Row under the cursor |
| `background` | `#1c2021` | Canvas of the panels and background of the modals. Overlays must be opaque, or the diff shows through their text |

The add/del backgrounds are soft on purpose: syntax highlighting paints on top, and
a saturated background would drown out the token colors.

**Syntax**

| Key | Default | What it does |
|-----|---------|--------------|
| `syntax_highlight` | `true` | `false` goes back to plain green/red add/del, with no token colors |
| `[syntax]` | Gruvbox | A `capture group → color` table |

The `[syntax]` table is **merged** over the defaults, so recoloring one group does not
erase the rest. Lookup falls back through the dots: `keyword.function` uses `keyword` if it
has no entry of its own, as in editors. Recoloring one thing takes two lines,
not a whole table. The groups it ships with are `keyword`, `conditional`,
`repeat`, `label`, `exception`, `function`, `string`, `character`, `literal`,
`number`, `boolean`, `float`, `constant`, `type`, `constructor`, `attribute`,
`annotation`, `title`, `variable`, `property`, `parameter`, `field`, `namespace`,
`module`, `operator`, `text`, `emphasis`, `tag`, `include`, `preproc`, `reference`,
`uri`, `punctuation` and `comment`.

**Icons**

| Key | Default | What it does |
|-----|---------|--------------|
| `[icons] folder_open` | `` — U+F07C, nf-fa-folder_open | Open folder glyph in the tree |
| `[icons] folder_closed` | `` — U+F07B, nf-fa-folder | Closed folder glyph |

Any string works, emoji included: width is measured in cells and padded, so
a 2-cell emoji does not throw the names out of line.

## Keys

Every key can be changed, one section per place that listens and one line per action.
The value is a key or a list of keys:

```toml
[keys.global]
refresh = "f5"
serie   = []                    # no key

[keys.diff]
down = ["down", "j"]
up   = ["up", "k"]
```

- **Naming an action replaces its keys.** Keep the usual ones in the list if you still
  want them. The first is the one the interface shows.
- **Writing a key:** the character itself (`"g"`, `"G"`, `"?"`, `"["`) or a name: `up`,
  `down`, `left`, `right`, `home`, `end`, `pgup`, `pgdown`, `enter`, `esc`, `tab`,
  `space`, `backspace`, `delete`, `insert`, `f1` to `f12`. Modifiers go in front:
  `ctrl+p`, `alt+enter`, `shift+up`.
- **The most specific place wins:** a card before the diff, and the diff or the tree
  before `[keys.global]`. In the example above, `k` moves up in the diff and still opens
  the help from the tree; `?` opens it from both, so that is the one the header shows.
- **Within a section, your key wins:** the action that had it by default loses it. If
  that leaves an action with no key, refiner tells you.
- **Where you type** (`compose`, `finder`, `worktree_name`, `claude`) a bare character
  can't be bound: it needs `ctrl` or `alt`, or to be a named key.
- **Two things are fixed:** `ctrl+c` always quits (inside Claude it is Claude's), and what
  closes a box can't be left without a key.

A line refiner can't use is ignored without affecting the others. It is reported on
stderr and at the top of the `k` overlay, which always lists the keys you actually have.
Changes apply the next time you open refiner.

Some combinations never get past the terminal: many send `ctrl+i` as `tab`, `ctrl+m` as
`enter` and `ctrl+[` as `esc`, and don't tell `ctrl+shift+p` from `ctrl+p`. tmux, zellij
and the window manager also keep some for themselves.

These are the defaults. What each action does in detail is in [Keys](keys.md). The
browser overlay of `refiner web` has its own keys, which can't be changed.

**`[keys.global]`**: anywhere outside an overlay or Claude

| Action | Default | What it does |
|---|---|---|
| `help` | `k` `?` | The key overlay |
| `quit` | `q` `esc` | Quit, asking first |
| `refresh` | `r` | Re-read git and the threads |
| `focus_left` | `left` | Focus the tree |
| `focus_right` | `right` | Focus the diff |
| `toggle_tree` | `b` | Hide the tree while the diff has the focus |
| `narrow_tree` | `[` | Narrow the tree |
| `widen_tree` | `]` | Widen the tree |
| `find_file` | `p` `ctrl+p` | File finder |
| `threads` | `c` | Thread list |
| `next_thread` | `n` | Next thread |
| `prev_thread` | `N` | Previous thread |
| `toggle_cards` | `z` | Expand or fold all the file's cards |
| `worktree_panel` | `w` | Show or hide the worktree panel |
| `worktree_menu` | `W` | Worktree menu |
| `prev_worktree` | `ctrl+up` | Previous worktree |
| `next_worktree` | `ctrl+down` | Next worktree |
| `claude` | `ctrl+space` | Enter this worktree's Claude |
| `claude_window` | `a` | Claude in a new terminal |
| `shell_window` | `T` | A shell in a new terminal |
| `lazygit` | `g` | Open lazygit |
| `serie` | `s` | Open serie |
| `themes` | `t` | Theme picker |

**`[keys.tree]`**: the file tree

| Action | Default | What it does |
|---|---|---|
| `up` | `up` | Move up |
| `down` | `down` | Move down |
| `open` | `enter` | Expand a folder, or go to the diff |
| `stage` | `space` | Stage or unstage the whole file |
| `toggle_mode` | `tab` | CHANGES ↔ ALL |

**`[keys.diff]`**: the diff

| Action | Default | What it does |
|---|---|---|
| `up` | `up` | Move up |
| `down` | `down` | Move down |
| `select_up` | `shift+up` | Extend the selection up |
| `select_down` | `shift+down` | Extend the selection down |
| `page_up` | `pgup` `ctrl+u` | Half a page up |
| `page_down` | `pgdown` `ctrl+d` | Half a page down |
| `top` | `home` | First row |
| `bottom` | `end` `G` | Last row |
| `next_hunk` | `h` | Next hunk |
| `prev_hunk` | `H` | Previous hunk |
| `stage` | `space` | Stage or unstage the line or the selection |
| `thread` | `enter` | Open or start a thread |
| `cycle_view` | `tab` | DIFF → SPLIT → NORMAL |
| `editor` | `e` | Open your editor at the line |

**`[keys.card]`**: the cursor on a thread's card

| Action | Default | What it does |
|---|---|---|
| `toggle` | `enter` | Expand or fold the card |
| `reply` | `r` | Reply |
| `edit` | `e` | Edit your last comment |
| `resolve` | `x` | Resolve or reopen |
| `delete` | `D` | Delete the thread, asking first |
| `ask_claude` | `R` | Have Claude answer it |

**`[keys.compose]`**: writing a comment

| Action | Default | What it does |
|---|---|---|
| `save` | `alt+enter` `alt+s` `ctrl+s` | Save the comment |
| `cancel` | `esc` | Cancel |

**`[keys.thread_list]`**: the thread list

| Action | Default | What it does |
|---|---|---|
| `up` | `up` | Move up |
| `down` | `down` | Move down |
| `open` | `enter` | Go to the thread |
| `resolve` | `x` | Resolve or reopen |
| `delete` | `D` | Delete, asking first |
| `ask_claude` | `R` | Have Claude answer it |
| `toggle_resolved` | `o` | Hide or show the resolved ones |
| `close` | `esc` | Close |

**`[keys.finder]`**: the file finder

| Action | Default | What it does |
|---|---|---|
| `up` | `up` `ctrl+p` | Move up |
| `down` | `down` `ctrl+n` | Move down |
| `open` | `enter` | Open the file |
| `close` | `esc` | Close |

**`[keys.worktree_menu]`**: the worktree menu

| Action | Default | What it does |
|---|---|---|
| `up` | `up` | Move up |
| `down` | `down` | Move down |
| `switch` | `enter` | Switch to it |
| `new` | `n` | Create one |
| `delete` | `D` | Delete it |
| `clean_merged` | `C` | Delete the clean merged ones |
| `close` | `esc` `q` | Close |

**`[keys.worktree_name]`**: naming a new worktree

| Action | Default | What it does |
|---|---|---|
| `create` | `enter` | Create it |
| `cancel` | `esc` | Cancel |

**`[keys.claude]`**: inside Claude

| Action | Default | What it does |
|---|---|---|
| `leave` | `ctrl+space` | Back to the files |
| `prev_worktree` | `ctrl+up` | Previous worktree |
| `next_worktree` | `ctrl+down` | Next worktree |

**`[keys.help]`**: the key overlay

| Action | Default | What it does |
|---|---|---|
| `up` | `up` | Scroll up |
| `down` | `down` | Scroll down |
| `page_up` | `pgup` `ctrl+u` | Page up |
| `page_down` | `pgdown` `ctrl+d` | Page down |
| `top` | `home` | Back to the top |
| `close` | `esc` `q` | Close |

**`[keys.themes]`**: the theme picker

| Action | Default | What it does |
|---|---|---|
| `up` | `up` | Preview the previous one |
| `down` | `down` | Preview the next one |
| `keep` | `enter` | Keep it |
| `cancel` | `esc` `q` | Put the old one back |

**`[keys.confirm]`**: yes/no questions

| Action | Default | What it does |
|---|---|---|
| `yes` | `y` `enter` | Yes |
| `no` | `n` `esc` `q` | No |

## Themes

`t` opens the picker. Four palettes ship built in:

| Name | What it is |
|------|------------|
| `gruvbox-dark` | The default: warm, low contrast, dark |
| `gruvbox-dark-hard` | The same on the *hard* bg0 (`#1d2021`), the one kitty, alacritty and most terminal ports ship |
| `gruvbox-light` | The same palette on paper, for bright places |
| `vesper` | Nearly monochrome dark, with orange and mint as its only accents |

Moving through the list **applies** the theme for real: the panels stay behind the
overlay, which is the only way to know whether a theme reads well on a diff. `enter`
keeps it and remembers it in `state.json`; `esc` restores the one you had.

In the config file, `theme = "vesper"` picks the base palette at startup. The last thing
you said wins: if you ever picked one with `t`, that one wins; until you do,
the file rules. Individual color keys (`focus = "#ff00ff"`,
`[syntax]`) are yours and apply **on top of** any theme, also when you switch
themes with `t`.

[`themes/`](../themes/) also holds palettes ready to copy into the config:
`omarchy.toml` is the warm ochre refiner was born with. They only cover the chrome;
syntax colors fall back to the built-in Gruvbox groups.

## Languages

OpenTUI provides **TypeScript** (`.ts .tsx .mts .cts`), **JavaScript**
(`.js .jsx .mjs .cjs`), **Markdown** (`.md .markdown`) and **Zig** (`.zig`).

refiner ships the rest in `assets/parsers/`: **JSON** (`.json`), **TOML**
(`.toml`), **CSS** (`.css`), **SCSS** (`.scss`), **HTML** (`.html .htm`) and **XML**
(`.xml .svg`). They are compiled to WebAssembly and loaded from disk, so
refiner makes no network requests on its own, not at startup and not ever.
`scripts/fetch-parsers.ts` regenerates them and documents where each one comes from.

Any other extension is shown without colors, with no errors or noise.

If you install the compiled binary, copy `refiner-assets/` next to it: the
grammars travel there, and without that directory highlighting silently turns off.

## State

The preferences refiner writes itself live apart, in
`~/.config/refiner/state.json`: the tree width (`[` `]`), auto-hide (`b`) and the
theme you picked with `t`.
The view is **not** persisted: every session starts in DIFF. CHANGES/ALL is not either:
every session starts in CHANGES.
