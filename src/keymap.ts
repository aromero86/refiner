/**
 * The keymap, as data: what the help overlay (`k`) shows.
 *
 * A row names ACTIONS, not keys. The keys come from the live `Bindings`, so the
 * overlay shows config.toml's rebinds and drops what was left without a key.
 *
 * Keeping it here rather than in the view also makes the omissions obvious: an
 * action that exists in bindings.ts and is missing from this file is
 * undiscoverable, and `test/bindings.test.ts` fails on it.
 */

import { keyLabel, type Bindings, type KeyAction, type KeyContext } from './bindings.ts'

export interface Binding {
  keys: string
  what: string
}

export interface KeySection {
  title: string
  bindings: Binding[]
}

/** `context.action`, checked by the compiler. */
export type ActionId = { [C in KeyContext]: `${C}.${KeyAction<C>}` }[KeyContext]

interface Row {
  /** One action, or a pair that reads better on one row. */
  actions: readonly ActionId[]
  /** Text, or a function of the key labels when it has to name other keys. */
  what: string | ((k: (id: ActionId) => string) => string)
}

const row = (actions: ActionId | readonly ActionId[], what: Row['what']): Row => ({
  actions: typeof actions === 'string' ? [actions] : actions,
  what,
})

export const HELP: readonly { title: string; rows: readonly Row[] }[] = [
  {
    title: 'Panes',
    rows: [
      row(['global.focus_left', 'global.focus_right'], 'move focus between the panes: file tree │ diff'),
      row('global.toggle_tree', 'auto-hide the tree while the diff has focus'),
      row(['global.narrow_tree', 'global.widen_tree'], 'narrow / widen the tree'),
    ],
  },
  {
    title: 'File tree',
    rows: [
      row(['tree.up', 'tree.down'], 'navigate (wraps around)'),
      row('tree.open', 'expand or collapse a folder · focus the diff for a file'),
      row(
        'tree.toggle_mode',
        'switch between CHANGES and ALL — ALL lists the whole repo, so you can read and comment on files nobody has touched',
      ),
      row('tree.stage', 'stage or unstage the whole file'),
      row('global.find_file', 'fuzzy file finder — space-separated terms, order-independent'),
    ],
  },
  {
    title: 'Diff',
    rows: [
      row(['diff.up', 'diff.down'], 'scroll — through the thread cards too, row by row'),
      row(['diff.select_up', 'diff.select_down'], 'extend a multi-line selection'),
      row(['diff.page_up', 'diff.page_down'], 'half-page up / down'),
      row(['diff.top', 'diff.bottom'], 'jump to the first / last row'),
      row(
        ['diff.next_hunk', 'diff.prev_hunk'],
        'jump to the next / previous hunk — the next block of changed lines, wrapping at the ends',
      ),
      row('diff.stage', 'stage or unstage the line, or the whole selection (cards are skipped)'),
      row('diff.thread', 'go to the thread on this line, or start a new one over the selection'),
      row('diff.cycle_view', 'cycle the view: DIFF → SPLIT → NORMAL'),
      row('diff.editor', 'open the file in your editor, at the line under the cursor'),
    ],
  },
  {
    title: 'Review threads',
    rows: [
      row('card.toggle', 'on a card: expand or collapse it — collapsed shows the header and one preview line'),
      row('card.reply', 'on a card: reply — the textarea opens right under it'),
      row('card.edit', 'on a card: edit your last comment in the thread'),
      row('card.resolve', 'on a card: resolve the thread, or reopen it — resolved folds to one muted row'),
      row('card.delete', 'on a card: delete the whole thread (asks first)'),
      row(
        'card.ask_claude',
        'on a card: this worktree\'s Claude answers the thread in place (/refine-resolve <id>), starting it if needed — it reads "Claude answering…" until the reply, then "new reply" until you look at it',
      ),
      row('global.toggle_cards', 'expand every card in the file, or collapse them all'),
      row(['global.next_thread', 'global.prev_thread'], 'next / previous thread, across files in tree order'),
      row('global.threads', 'list every thread, grouped by file'),
      row('compose.save', 'save what you wrote'),
      row('compose.cancel', 'cancel writing'),
    ],
  },
  {
    title: 'Session',
    rows: [
      row('global.refresh', 'refresh — re-reads git and .refiner/comments.json'),
      row('global.worktree_panel', 'show or hide the worktree panel, left of the tree — it never takes the focus'),
      row(
        ['global.prev_worktree', 'global.next_worktree'],
        'the previous / next worktree — each opens the way you left it',
      ),
      row('global.worktree_menu', 'the worktree menu: switch, create, delete, clean up the merged ones'),
      row('global.lazygit', 'open lazygit'),
      row('global.claude', "type in this worktree's Claude, starting it if needed, resuming its last conversation"),
      row('claude.leave', "inside Claude: bring the files back — every other key is Claude's, ctrl+c included"),
      row(['claude.prev_worktree', 'claude.next_worktree'], 'inside Claude: the previous / next worktree'),
      row(
        'global.claude_window',
        'Claude in a new terminal window, in this worktree and named after it — resumes its last conversation',
      ),
      row('global.shell_window', 'a shell in a new terminal window, in this worktree'),
      row('global.serie', 'open serie — the commit graph'),
      row('global.help', 'this help'),
      row(
        'global.themes',
        (k) =>
          `theme — ${pairLabel([k('themes.up'), k('themes.down')])} previews on the diff behind, ${k('themes.keep')} keeps it, ${k('themes.cancel')} puts the old one back`,
      ),
      row('global.quit', 'quit — asks to confirm first'),
    ],
  },
]

/** Wider than this, an action's other keys go to the description instead. */
const KEYS_COL_W = 10

/** `↑↓`, `[ ]`, `h / H`: how two or more keys share one spot. */
export function pairLabel(labels: readonly string[]): string {
  const shown = labels.filter((l) => l !== '')
  return shown.join(shown.some((l) => /[a-z]/i.test(l)) ? ' / ' : shown.every((l) => /^[↑↓←→]$/.test(l)) ? '' : ' ')
}

/** The help overlay's content for the bindings in force. */
export function keymap(keys: Bindings): KeySection[] {
  const keysOf = (id: ActionId): string[] => {
    const dot = id.indexOf('.')
    const ctx = id.slice(0, dot) as KeyContext
    return keys.keysFor(ctx, id.slice(dot + 1) as KeyAction<typeof ctx>).map(keyLabel)
  }
  const sections = HELP.map(({ title, rows }) => {
    const bindings: Binding[] = []
    for (const { actions, what } of rows) {
      const all = actions.map(keysOf).filter((l) => l.length > 0)
      if (all.length === 0) continue
      const main = all.map((l) => l[0]!)
      const extra = all.flatMap((l) => l.slice(1))
      const joined = [...main, ...extra].join(' / ')
      const fits = all.length === 1 && joined.length <= KEYS_COL_W
      const text = typeof what === 'string' ? what : what((id) => keysOf(id)[0] ?? '')
      bindings.push({
        keys: fits ? joined : pairLabel(main),
        what: fits || extra.length === 0 ? text : `${text} (also ${extra.join(', ')})`,
      })
    }
    return { title, bindings }
  }).filter((s) => s.bindings.length > 0)
  // Not an action: it is the one key config.toml can't move.
  sections.at(-1)!.bindings.push({ keys: '⌃c', what: 'quit immediately, from anywhere but Claude, no confirmation' })
  return sections
}
