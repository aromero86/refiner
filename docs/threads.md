# Threads and agents

[Español](es/threads.md)

refiner shares its store with the **Refiner** VSCode extension: threads live in
`.refiner/comments.json` at the repo root, and humans, editor and agents read and
write the same file. refiner saves to disk as soon as you create, edit or delete
something: a comment that only existed in memory would be invisible to the other two
clients.

It works the other way too: **refiner reloads on its own**. It watches `.refiner/` and
`.git/`, so when an agent replies to a thread, or you run `git add` in another
terminal, you see it show up without pressing anything. It keeps your place: open
file, line, selection and focus.

It also watches **the working tree**, so if an agent edits code the diff updates on
its own. That needs a recursive watch, and so that a `bun install` doesn't set off a
storm of reloads, **git decides** which paths to ignore
(`git ls-files --others --directory --ignored`) instead of a hand-written blocklist:
your `.gitignore` is respected as it is. The list is computed at startup, so a
directory that becomes ignored later isn't filtered until the next launch.

While you are writing a comment nothing refreshes underneath you: reloading halfway
through would be hostile, and the store would be rebuilt under the textarea. The
event is kept and applied as soon as you save or cancel. Reading is fine, though: with
the cursor on a card, an agent's reply shows up in it and the cursor stays where it
was. To turn it off entirely: `watch = false` in the config.

## Vocabulary

Two concepts, and the UI always uses these words so they don't get mixed up:

- **Thread**: anchored to `(file, line range)`, has a `status` and holds **one or
  more comments**. It's what the header counts, what `c` lists, what the `●` in the
  tree and the minimap band mark, the card you see in the diff, and what you delete
  with `D` or resolve with `x`.
- **Comment**: one message inside a thread: author, role and body. It's what `r`
  (reply) adds and what `e` edits.

The card's header names whoever **opened** the thread and its severity; the preview
line quotes the **last** comment, which is the new part. In the `c` list, `+2` after
the author means the thread has two more comments besides the first one. A `[moved]`
thread (`· moved from L38` in its header) is one whose code was found on another line
and was re-anchored on its own; a `[lost]` one (`· lost — was L38-40`) is one whose
file no longer exists or whose text can't be found. Neither disappears from the
panel: a card without an exact line is placed under the nearest line above and shows
its range (`· L38-40`).

## `.refiner/comments.json` schema

It's a **contract** shared with the VSCode extension and with agents: the file's shape
isn't owned by any one client, so none of them changes it on its own.

```jsonc
{
  "version": 1,
  "threads": [
    {
      "id": "t-ms9j4trq-1",
      "file": "src/app.ts",                    // path relative to the repo, with /
      "range": { "start": 84, "end": 86 },     // 1-based, inclusive
      "status": "open",                        // "open" | "resolved"
      "comments": [
        {
          "id": "c-ms9j4trq-2",
          "author": "angel",                   // free-form
          "role": "user",                      // "user" (human) | "assistant" (agent)
          "body": "[suggestion] Use the byFile index instead of a full scan.",
          "createdAt": "2026-07-31T22:44:09.025Z"   // ISO-8601
        }
      ],
      "anchor": { "lines": [], "before": [], "after": [] }  // optional; maintained by refiner and VSCode
    }
  ]
}
```

Format rules:

- **`anchor` is the content snapshot** (the thread's lines plus three lines of context
  on each side) that refiner and the extension use to re-anchor threads when the code
  moves: both capture it when a thread is created, fill it in if it's missing, and fix
  `range` when they find the text on another line. A thread whose text no longer
  appears is marked `lost` in the TUI and keeps its `range`. Agents do **not** write
  it. Any field you don't recognize is kept.
- **Serialization**: `JSON.stringify(data, null, 2)` plus a trailing `\n`. That's
  literally what refiner and the extension write, so they don't fight over whitespace
  in git; write it the same way from an agent.
- **Invalid JSON**: refiner shows an error banner and starts with an empty store; the
  extension warns and keeps the last thing it could read. The file isn't lost in
  either case, but nobody sees the threads until it's fixed.
- **`range` is 1-based and inclusive**, on the NEW side of the diff (the numbers the
  human sees in the gutter).

Severity conventions (prefix in `body`, optional but recommended):

- `[must-fix]`: bug, vulnerability or data loss
- `[suggestion]`: a concrete improvement with a clear reason
- `[question]`: something you don't understand; asks for clarification
- `[nit]`: a minor but actionable detail

## Critical rule for agents

**Agents NEVER mark threads as `resolved` or delete them.** When an agent replies or
applies a change, it leaves `status = "open"` and adds a new comment describing what
it did. **Closing is the human's call**: the human checks the change and deletes the
thread with `D` in refiner, or clicks ✓ in VSCode.

(In refiner, `x` on the card is what writes `status: "resolved"`, and what undoes it.
A resolved card folds into a dimmed `┃ ✓ …` row; `enter` still expands it.)

## Skills

The repo ships the Claude Code skills that drive this workflow, in
[`skills/`](../skills/):

| Skill | What for |
|-------|----------|
| `refine-review` | Review the current diff and leave new threads in `.refiner/comments.json`. Doesn't touch code. |
| `refine-resolve` | Read the open threads (code ones and UI ones), apply the requested changes and reply in each one. Doesn't resolve or delete anything. |
| `refine-web` | Ask you for the URL and open Chrome with the review overlay on top. |

Install, from the refiner clone:

```bash
bun run install-skills                    # ~/.claude/skills: all your projects
bun run install-skills --project          # ./.claude/skills: only the current repo
bun run install-skills --project ../other # ./.claude/skills of another repo
bun run install-skills --uninstall        # remove them
```

It installs by symlink, so a `git pull` of refiner updates the skills too. It's
idempotent: running it again breaks nothing.

It never overwrites what it didn't create. If you already have your own directory
with that name, it stops and tells you to move it yourself. Not even `--force`
deletes it, because that would mean throwing away your work over a flag. `--force`
only re-points a symlink that points somewhere else. And `--uninstall` only deletes
its own links.

If you'd rather not depend on the clone, copy the directories from
[`skills/`](../skills/) by hand instead of using the script.

Then, inside Claude Code: `/refine-review` to have it review, `/refine-resolve` to
have it apply. Then press `r` in refiner and you'll see its replies.

The same skills work if you use the VSCode extension: the store is the same.
