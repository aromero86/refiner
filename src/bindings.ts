/**
 * Which key does what: the defaults, config.toml's `[keys.*]` tables on top of
 * them, and the lookup every handler goes through.
 *
 * Handlers never compare keys. They ask `keys.action('diff', key)` and switch on
 * the action's name, and whatever prints a key (the `k` overlay, the hint rows,
 * the header) asks `keys.label()`: a rebound key therefore can't be right in one
 * place and stale in the other.
 *
 * A context is a place that listens. The same key may mean different things in
 * two of them, and `route()` (dispatch.ts) decides which one hears it first; a
 * clash is only a clash inside one context.
 */

const UP = ['up'] as const
const DOWN = ['down'] as const
const PAGE_UP = ['pgup', 'ctrl+u'] as const
const PAGE_DOWN = ['pgdown', 'ctrl+d'] as const

/** Context → action → the keys it has unless config.toml says otherwise. */
export const DEFAULT_KEYS = {
  global: {
    help: ['k', '?'],
    quit: ['q', 'esc'],
    refresh: ['r'],
    focus_left: ['left'],
    focus_right: ['right'],
    toggle_tree: ['b'],
    narrow_tree: ['['],
    widen_tree: [']'],
    find_file: ['p', 'ctrl+p'],
    threads: ['c'],
    next_thread: ['n'],
    prev_thread: ['N'],
    toggle_cards: ['z'],
    worktree_panel: ['w'],
    worktree_menu: ['W'],
    prev_worktree: ['ctrl+up'],
    next_worktree: ['ctrl+down'],
    claude: ['ctrl+space'],
    claude_window: ['a'],
    shell_window: ['T'],
    lazygit: ['g'],
    serie: ['s'],
    themes: ['t'],
  },
  tree: {
    up: UP,
    down: DOWN,
    open: ['enter'],
    stage: ['space'],
    toggle_mode: ['tab'],
  },
  diff: {
    up: UP,
    down: DOWN,
    select_up: ['shift+up'],
    select_down: ['shift+down'],
    page_up: PAGE_UP,
    page_down: PAGE_DOWN,
    top: ['home'],
    bottom: ['end', 'G'],
    next_hunk: ['h'],
    prev_hunk: ['H'],
    stage: ['space'],
    thread: ['enter'],
    cycle_view: ['tab'],
    editor: ['e'],
  },
  card: {
    toggle: ['enter'],
    reply: ['r'],
    edit: ['e'],
    resolve: ['x'],
    delete: ['D'],
    ask_claude: ['R'],
  },
  compose: {
    save: ['alt+enter', 'alt+s', 'ctrl+s'],
    cancel: ['esc'],
  },
  thread_list: {
    up: UP,
    down: DOWN,
    open: ['enter'],
    resolve: ['x'],
    delete: ['D'],
    ask_claude: ['R'],
    toggle_resolved: ['o'],
    close: ['esc'],
  },
  finder: {
    up: ['up', 'ctrl+p'],
    down: ['down', 'ctrl+n'],
    open: ['enter'],
    close: ['esc'],
  },
  worktree_menu: {
    up: UP,
    down: DOWN,
    switch: ['enter'],
    new: ['n'],
    delete: ['D'],
    clean_merged: ['C'],
    close: ['esc', 'q'],
  },
  worktree_name: {
    create: ['enter'],
    cancel: ['esc'],
  },
  claude: {
    leave: ['ctrl+space'],
    prev_worktree: ['ctrl+up'],
    next_worktree: ['ctrl+down'],
  },
  help: {
    up: UP,
    down: DOWN,
    page_up: PAGE_UP,
    page_down: PAGE_DOWN,
    top: ['home'],
    close: ['esc', 'q'],
  },
  themes: {
    up: UP,
    down: DOWN,
    keep: ['enter'],
    cancel: ['esc', 'q'],
  },
  confirm: {
    yes: ['y', 'enter'],
    no: ['n', 'esc', 'q'],
  },
} as const satisfies Record<string, Record<string, readonly string[]>>

export type KeyContext = keyof typeof DEFAULT_KEYS
export type KeyAction<C extends KeyContext> = keyof (typeof DEFAULT_KEYS)[C] & string

/**
 * Contexts where the keys nobody claims are typing: a text field, or Claude. A
 * bare character bound there is a character that can no longer be written.
 */
const TYPING: ReadonlySet<string> = new Set(['compose', 'finder', 'worktree_name', 'claude'])

/**
 * The ways out of whatever owns the keyboard, plus the save that a comment
 * would be lost without. Left with no key they get their defaults back: the
 * alternative is a box only ctrl+c can close.
 */
const ESSENTIAL: ReadonlySet<string> = new Set([
  'compose.save',
  'compose.cancel',
  'thread_list.close',
  'finder.close',
  'worktree_menu.close',
  'worktree_name.cancel',
  'claude.leave',
  'help.close',
  'themes.cancel',
  'confirm.yes',
  'confirm.no',
])

// ------------------------------------------------------------- key notation

const MODIFIERS: Record<string, 'ctrl' | 'alt' | 'shift'> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  alt: 'alt',
  option: 'alt',
  opt: 'alt',
  meta: 'alt',
  shift: 'shift',
}

const NAMED: Record<string, string> = {
  space: ' ',
  return: 'enter',
  escape: 'esc',
  pageup: 'pgup',
  pagedown: 'pgdown',
  pgdn: 'pgdown',
  del: 'delete',
  ins: 'insert',
}
for (const k of ['up', 'down', 'left', 'right', 'home', 'end', 'pgup', 'pgdown', 'tab', 'enter', 'esc', 'backspace', 'delete', 'insert']) {
  NAMED[k] = k
}
for (let i = 1; i <= 12; i++) NAMED[`f${i}`] = `f${i}`

/** Named keys whose Shift never reaches us as a modifier: see `SHIFTABLE` in keys.ts. */
const UNSHIFTABLE: ReadonlySet<string> = new Set([' ', 'esc', 'backspace'])

/**
 * parseKey turns what somebody wrote in config.toml ("Ctrl+P", "space",
 * "shift+g") into the string `keyString` produces for that key press, or null
 * when no press can produce it.
 */
export function parseKey(spec: string): string | null {
  let rest = spec === ' ' ? 'space' : spec.trim()
  const mods = new Set<'ctrl' | 'alt' | 'shift'>()
  // `+` is also a key, so a separator is a `+` with something on both sides.
  for (let i = rest.indexOf('+'); i > 0 && i < rest.length - 1; i = rest.indexOf('+')) {
    const mod = MODIFIERS[rest.slice(0, i).trim().toLowerCase()]
    if (!mod) return null
    mods.add(mod)
    rest = rest.slice(i + 1).trim()
  }

  let base: string
  if ([...rest].length === 1) {
    base = rest
    const isLetter = base.toLowerCase() !== base.toUpperCase()
    if (mods.has('shift')) {
      // Shift+1 is whatever that layout prints. Only the character arrives.
      if (!isLetter) return null
      base = base.toUpperCase()
    } else if (mods.has('ctrl')) {
      // "Ctrl+P" is how people write ctrl+p; ctrl+shift+p has its own spelling.
      base = base.toLowerCase()
    }
  } else {
    const named = NAMED[rest.toLowerCase()]
    if (named === undefined) return null
    base = named
    if (mods.has('shift')) {
      if (UNSHIFTABLE.has(base)) return null
      base = `shift+${base}`
    }
  }
  if (mods.has('alt')) base = `alt+${base}`
  if (mods.has('ctrl')) base = `ctrl+${base}`
  return canonical(base)
}

/** ctrl+space is a NUL on the wire, and terminals spell it three ways. */
function canonical(key: string): string {
  return key === 'ctrl+space' || key === 'ctrl+@' ? 'ctrl+ ' : key
}

const GLYPHS: Record<string, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  ' ': 'space',
  pgdown: 'pgdn',
}

/** A key as the UI prints it: `⌃p`, `⇧↑`, `ctrl+space`, `alt+enter`. */
export function keyLabel(key: string): string {
  let rest = key
  const strip = (mod: string): boolean => {
    if (!rest.startsWith(`${mod}+`) || rest.length === mod.length + 1) return false
    rest = rest.slice(mod.length + 1)
    return true
  }
  const ctrl = strip('ctrl')
  const alt = strip('alt')
  const shift = strip('shift')
  const base = GLYPHS[rest] ?? rest
  const short = [...base].length === 1
  // ⌃P would read as ctrl+p, which is another key.
  if (ctrl && short && base !== base.toLowerCase()) {
    return `ctrl+${alt ? 'alt+' : ''}shift+${base.toLowerCase()}`
  }
  const glyphs = short && !alt
  return [
    ctrl ? (glyphs ? '⌃' : 'ctrl+') : '',
    alt ? 'alt+' : '',
    shift ? (glyphs ? '⇧' : 'shift+') : '',
    base,
  ].join('')
}

/** One character that a text field would insert. */
function isTyping(key: string): boolean {
  return [...key].length === 1
}

// ----------------------------------------------------------------- bindings

export class Bindings {
  /** context → key → action. */
  private byKey = new Map<string, Map<string, string>>()

  constructor(
    /** context → action → its keys, canonical, the first one being the one shown. */
    private readonly table: Record<string, Record<string, string[]>>,
    /** What config.toml got wrong, one line each. Shown on stderr and in the help. */
    readonly problems: readonly string[] = [],
  ) {
    for (const [ctx, actions] of Object.entries(table)) {
      const keys = new Map<string, string>()
      for (const [action, list] of Object.entries(actions)) for (const k of list) keys.set(k, action)
      this.byKey.set(ctx, keys)
    }
  }

  /** What `key` does in `ctx`, or null when that context has no use for it. */
  action<C extends KeyContext>(ctx: C, key: string): KeyAction<C> | null {
    return (this.byKey.get(ctx)?.get(canonical(key)) as KeyAction<C> | undefined) ?? null
  }

  /**
   * An action's keys. For a global one, those a pane keeps for itself go last:
   * with `j`/`k` bound to moving, help is still `?` everywhere, and that is the
   * one the header has to advertise.
   */
  keysFor<C extends KeyContext>(ctx: C, action: KeyAction<C>): string[] {
    const keys = this.table[ctx]?.[action] ?? []
    if (ctx !== 'global') return [...keys]
    const taken = (k: string) => this.byKey.get('tree')!.has(k) || this.byKey.get('diff')!.has(k)
    return [...keys.filter((k) => !taken(k)), ...keys.filter(taken)]
  }

  /** The action's main key as printed, or '' when it has none. */
  label<C extends KeyContext>(ctx: C, action: KeyAction<C>): string {
    const key = this.keysFor(ctx, action)[0]
    return key === undefined ? '' : keyLabel(key)
  }
}

/**
 * resolveBindings applies config.toml's `[keys]` over the defaults.
 *
 * Naming an action replaces its keys, all of them; `[]` or `""` leaves it with
 * none. A key the user gave to one action is taken away from whichever other
 * action of that context had it by DEFAULT, so moving a key needs one line and
 * not two. Two of the user's own lines asking for the same key is a mistake:
 * the first keeps it.
 *
 * Like the rest of the config, one bad value never takes the others down, but
 * unlike a color it is always reported: a key that does nothing explains nothing.
 */
export function resolveBindings(configured: unknown): Bindings {
  const problems: string[] = []
  const table: Record<string, Record<string, string[]>> = {}
  const defaults: Record<string, Record<string, readonly string[]>> = DEFAULT_KEYS
  const defaultKeys = (ctx: string, action: string) => defaults[ctx]![action]!.map((k) => parseKey(k)!)

  const user = isTable(configured) ? configured : {}
  if (configured !== undefined && !isTable(configured)) {
    problems.push('keys: must be tables, like [keys.global]')
  }
  for (const [ctx, value] of Object.entries(user)) {
    if (!Object.hasOwn(defaults, ctx)) {
      problems.push(
        isTable(value)
          ? `[keys.${ctx}]: no such section (there are ${Object.keys(defaults).join(', ')})`
          : `keys.${ctx}: goes inside a section, like [keys.global]`,
      )
    } else if (!isTable(value)) {
      problems.push(`keys.${ctx}: is a section, write it as [keys.${ctx}]`)
    }
  }

  for (const ctx of Object.keys(defaults)) {
    const actions = defaults[ctx]!
    const section = Object.hasOwn(user, ctx) && isTable(user[ctx]) ? user[ctx] : {}
    const explicit = new Map<string, string[]>()
    const owner = new Map<string, string>()

    for (const [action, value] of Object.entries(section)) {
      const at = `keys.${ctx}.${action}`
      if (!Object.hasOwn(actions, action)) {
        problems.push(`${at}: no such action`)
        continue
      }
      const specs = typeof value === 'string' ? (value === '' ? [] : [value]) : value
      if (!Array.isArray(specs) || specs.some((s) => typeof s !== 'string')) {
        problems.push(`${at}: must be a key or a list of keys`)
        continue
      }
      const keys: string[] = []
      for (const spec of specs as string[]) {
        const key = parseKey(spec)
        if (key === null) {
          problems.push(`${at}: "${spec}" is not a key`)
        } else if (key === 'ctrl+c') {
          problems.push(`${at}: ctrl+c is reserved`)
        } else if (TYPING.has(ctx) && isTyping(key)) {
          problems.push(`${at}: "${spec}" is needed for typing there, add ctrl or alt`)
        } else if (owner.has(key) && owner.get(key) !== action) {
          problems.push(`${at}: "${spec}" is already keys.${ctx}.${owner.get(key)}`)
        } else if (!keys.includes(key)) {
          owner.set(key, action)
          keys.push(key)
        }
      }
      // Nothing usable in a non-empty list is a typo, not a request for no key.
      if (keys.length > 0 || specs.length === 0) explicit.set(action, keys)
    }

    const out: Record<string, string[]> = {}
    for (const action of Object.keys(actions)) {
      const mine = explicit.get(action)
      out[action] = mine ?? defaultKeys(ctx, action).filter((k) => !owner.has(k))
      if (!mine && out[action].length === 0 && !ESSENTIAL.has(`${ctx}.${action}`)) {
        const taker = owner.get(defaultKeys(ctx, action)[0]!)
        problems.push(`keys.${ctx}.${action}: has no key left, keys.${ctx}.${taker} took it`)
      }
    }
    // Twice: handing one its defaults back can empty another that had taken them.
    for (const action of [...Object.keys(actions), ...Object.keys(actions)]) {
      if (out[action]!.length > 0 || !ESSENTIAL.has(`${ctx}.${action}`)) continue
      const back = defaultKeys(ctx, action)
      for (const other of Object.keys(out)) out[other] = out[other]!.filter((k) => !back.includes(k))
      out[action] = back
      problems.push(`keys.${ctx}.${action}: can't be left without a key, keeping ${back.map(keyLabel).join(', ')}`)
    }
    table[ctx] = out
  }
  return new Bindings(table, problems)
}

function isTable(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function defaultBindings(): Bindings {
  return resolveBindings(undefined)
}
