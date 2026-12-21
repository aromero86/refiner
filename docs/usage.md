# Usage

[Español](es/uso.md)

How to read the screen and what each mode does.

## The screen

![refiner with the worktrees panel, the tree and the diff with threads](img/hero.webp)

Header: repo · mode · **CHANGES/ALL** · **DIFF/SPLIT/NORMAL** … counters and the
`k` reminder. There is no fixed shortcut bar: the full keymap lives behind `k`
(or `?`), so the diff keeps that row. The position (`L 114 · 114/540` in the diff) sits on
each panel's title row, on the right, where it costs no rows.

In the tree, `●` marks files with threads and the last column is the git status
badge (`M`, `A`, `D`, `R`, `C`, `?`…); folders get a configurable Nerd Font glyph,
always in the accent color. The folder's
**name**, though, is colored by what is still pending under it:
accent while anything in its subtree is unstaged, the *staged* blue when
everything that changed is already in the index, and like any other file if nothing
under it has changed.

The tree follows the open file: switching modes (`tab`), picking a file in the
finder (`⌃p`) or jumping to a thread opens the folders it needs and leaves the
cursor on it. If the other mode does not list that file (an unchanged file when
you go back to CHANGES), the selection is dropped and the tree stays as it was.

In the diff, the two number columns are the old and the new line (a `+` or a `-` fills the missing one), and the rightmost
column is the minimap.

## Launching it

Launch it inside any git repo:

```
refiner — git code-review TUI

usage:
  refiner              review uncommitted changes (working tree + index)
  refiner <branch>     review the current branch against <branch>...HEAD

keys:
  press k inside refiner for the full keymap

config:
  ~/.config/refiner/config.toml
  (optional — set your editor there, e.g. editor = "nvim")

state:
  ~/.config/refiner/state.json
```

In review mode (`refiner main`) staging is off: `space` does nothing,
because you are not looking at the working tree but at the branch's diff against its
merge-base. Threads work the same in both modes.

### CHANGES and ALL

The tree starts in **ALL**: it lists the *whole* repo. `tab` (with the focus on the tree)
switches it to **CHANGES**, only the files that differ.

ALL is `git ls-files --cached --others --exclude-standard`: tracked + untracked minus
whatever `.gitignore` excludes, so you will not see `node_modules/` or build output. It is the
default mode because the tree is never empty: in a repo with no changes, CHANGES
lists nothing.

What for: to anchor a thread on a file **nobody has touched** ("this should be
migrated", "a test is missing here"). An unchanged file is shown as a diff
made only of context lines, and the view falls back to **NORMAL** even if you had
DIFF or SPLIT selected (the other two would show the same text twice). As
soon as you go back to a file with a real diff, you get your view back.

ALL details: the first time you enter it, it folds every folder except those
leading to the selected file (a repo with hundreds of files is unreadable fully
expanded), huge files and binaries are replaced with a warning line,
and `space` does nothing on an unchanged file. When you go back to CHANGES, if the
file you were viewing has no changes, the right panel is cleared.

## Worktrees and Claude

`w` shows or hides the worktrees panel: a fixed column to the left of the
tree with the main worktree and each one from `git worktree list`. It only informs and never
takes the focus. `ctrl+↑`/`ctrl+↓` switch all of refiner to the previous or
next worktree, from anywhere (Claude too) and even with the panel
hidden. `W` opens a modal with the worktrees: `↑↓` picks, `enter` switches to that
worktree, `n` creates one, `D` deletes one, `C` cleans up the merged ones and `esc`
closes it. It works with the panel hidden too. Each worktree has its
own index and its own `.refiner/comments.json`, so what you staged
in one is still there when you come back, and the threads an agent leaves while working in its
worktree show up when you enter it. The header says where you are (`app ⎇ feat-x`) and
the panel marks it with `●`.

Each worktree takes a few lines: its branch, what git knows about it (`±N changes`
uncommitted or `clean`, `✓ merged`, `…` while git answers) and, if it has
Claude, what Claude is doing. "Merged" is measured against the remote's default branch (`origin/HEAD`, or
else `main`/`master`) and recognizes the three kinds of PR merge: merge commit,
rebase and squash. refiner never runs `fetch` on its own; the list header
says when the last one was.

Claude also lives inside refiner, one per worktree. `ctrl+space` puts you
in this worktree's Claude (starting it if it is not running), which takes the
place of the tree and the diff; the same key inside takes you back to the files, with
the focus where you left it. Inside, every key belongs to Claude (`ctrl+c`
included) except `ctrl+space` and `ctrl+↑↓`. Each worktree opens the way you left it:
in its Claude or in its files. Claude stays alive when you switch worktrees and
closes with refiner.

The panel says what each worktree's Claude is doing: a spinner with `working`, `● needs you`
(a permission or a question), `✓ finished` (until you go in to see it) or `· idle`.
It knows through some Claude Code hooks that refiner passes it with `--settings`, without
touching your configuration. If one you are not looking at needs you or finishes, it also
notifies you with `notify-send`.

With `a`, instead, Claude opens in a new terminal
window, in its folder, with `claude -n <worktree>`. If that worktree already has a
saved conversation, it adds `-c` to resume it; that way each worktree has its own.
The window is independent: closing refiner or switching worktrees does not close it. The terminal comes from `$TERMINAL` (or `terminal` in `config.toml`).
`T` opens the same kind of window with your shell (`shell` in `config.toml`).

To create one: `n` in the `W` menu asks for the branch name and creates it next to
the main repo (`../<repo>-<branch>`, outside it so that what an agent does
there does not refresh the main worktree's view), and refiner enters it. If the branch does not
exist, it starts from the base branch (`origin/main`…) with no upstream, so that a `git pull`
does not bring you main; if it exists, it is checked out. `worktree_dir` in
`config.toml` changes the directory they are created in.

### Setting up each worktree

A freshly created worktree has no dependencies, no `.env` and no free port.
The repo says what it needs, in two committed files, so the whole
team gets the same worktrees:

```toml
# refiner.toml
[worktree]
setup = "bun install && cp .env.example .env.local"   # when a worktree is created
archive = "docker compose down"                       # before deleting it
```

```gitignore
# .worktreeinclude — files ignored by git that are copied from the main worktree
.env
.env.local
```

- **`setup`** runs with `sh` in the new worktree, in the background: you enter
  it right away and its card says `setting up…` while it runs, and `✗ setup failed`
  with the exit code if it fails.
- **`archive`** runs before a worktree is deleted (`D` or `C`). If it fails, the
  worktree stays.
- **`.worktreeinclude`** uses `.gitignore` syntax and only copies what git
  ignores. Whatever the new worktree already has is not overwritten. It is the same file
  Claude Code and Conductor read.
- **One port per worktree.** With `[worktree]` in `refiner.toml`, each worktree
  gets a block of 10 ports all to itself, starting at `REFINER_PORT` (from
  41000; `REFINER_PORT_BASE` changes the start). It shows on its card (`:41010`) and
  does not change between sessions: `bun run dev --port $REFINER_PORT` runs several
  worktrees at once without clashes.

The setup, the archive, each worktree's Claude and the `a` and `T` windows get
`REFINER_PORT`, `REFINER_WORKTREE_PATH`, `REFINER_WORKTREE_NAME` and
`REFINER_ROOT_PATH` (the main worktree). What the setup and the archive print
goes to `.git/refiner/logs/<worktree>.log`, and the assigned ports to
`.git/refiner/ports.json`.

To clean up: in the `W` menu, `D` deletes the worktree under the cursor and `C` all the merged ones that are
clean. The branch is deleted with them only if it is merged. Nothing is ever forced: a
worktree with uncommitted changes is left alone. And since `.refiner/` is usually
ignored by git (and git deletes ignored files without asking), the confirmation warns if
there are open threads; `C` skips those worktrees.
