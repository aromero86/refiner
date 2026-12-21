/**
 * Claude inside refiner: one `claude` per worktree, each on its own PTY and
 * painted by an OpenTUI `EmbeddedTerminalRenderable` (Ghostty's VT parser).
 *
 * A session outlives a worktree switch: only the current worktree's terminal is
 * visible, the others keep running and keep being fed their output, so coming
 * back finds the screen as Claude left it. They live as long as refiner does —
 * `killAll` on the way out.
 *
 * Keys reach the terminal by NOT being claimed: OpenTUI runs our global key
 * handler first and hands anything it declines to the focused renderable. So the
 * terminal holds the focus while `app.focus` is `Focus.Claude`, and `route()`
 * declines everything there but `ctrl+space` and `ctrl+↑↓`.
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import {
  BoxRenderable,
  EmbeddedTerminalRenderable,
  rgbToHex,
  type CliRenderer,
} from '@opentui/core'
import { childEnv } from './child-env.ts'
import { Focus, type App, type ClaudeHost, type ClaudeState } from './app.ts'
import { claudeArgv, hasClaudeConversation } from './externals.ts'
import { clearStaleAnswering } from './threads-ui.ts'
import { S } from './styles.ts'
import { worktreeEnv } from './worktree-setup.ts'

interface Session {
  proc: ReturnType<typeof Bun.spawn>
  term: EmbeddedTerminalRenderable
  /** The file its hooks write its state to, under `stateDir`. */
  file: string
  /** The last word read from it: a state is taken once, when it is written. */
  word: string
  state: ClaudeState
}

/**
 * How a session tells refiner what it is doing: Claude Code hooks, passed with
 * `--settings` so they add to the user's own and touch none of them. Each one
 * writes a word to the file in `$REFINER_CLAUDE_STATE`, which refiner reads
 * every `TICK_MS`: a watcher could catch the file truncated and empty, and lose
 * the word.
 * A prompt or a tool call is work; a notification is a permission or a question
 * (or the idle reminder after it stopped, which `land` ignores); stop is done.
 */
function stateHook(word: ClaudeState): { hooks: { type: 'command'; command: string }[] }[] {
  return [{ hooks: [{ type: 'command', command: `printf ${word} > "$REFINER_CLAUDE_STATE"` }] }]
}

const HOOK_SETTINGS = JSON.stringify({
  hooks: {
    SessionStart: stateHook('idle'),
    UserPromptSubmit: stateHook('working'),
    PreToolUse: stateHook('working'),
    PostToolUse: stateHook('working'),
    Notification: stateHook('needs'),
    Stop: stateHook('done'),
  },
})

const STATES = new Set<string>(['idle', 'working', 'needs', 'done'])

/** How often the state files are read, and the working spinner turns. */
const TICK_MS = 150

export class EmbeddedClaude implements ClaudeHost {
  private sessions = new Map<string, Session>()
  /** What `ask` is holding for a Claude that has not started up yet. */
  private queued = new Map<string, string[]>()
  private readonly stateDir = mkdtempSync(join(tmpdir(), 'refiner-claude-'))
  private nextFile = 0

  constructor(
    private readonly app: App,
    private readonly renderer: CliRenderer,
    /** Where the terminals go. The view sizes it; each terminal fills it. */
    private readonly box: BoxRenderable,
  ) {
    // Claude ignores the SIGHUP a closing PTY sends, so a refiner that dies any
    // way other than `q` (its terminal closed, a kill) would leave every
    // session running with nobody to talk to. Kill them on every way out.
    process.on('exit', () => {
      this.killAll()
      rmSync(this.stateDir, { recursive: true, force: true })
    })
    setInterval(() => this.tick(), TICK_MS).unref()
    for (const sig of ['SIGHUP', 'SIGTERM'] as const) {
      process.on(sig, () => {
        this.killAll()
        process.exit(128 + (sig === 'SIGHUP' ? 1 : 15))
      })
    }
  }

  start(root: string, resume = hasClaudeConversation(root)): void {
    if (this.sessions.has(root)) return
    const term = new EmbeddedTerminalRenderable(this.renderer, { width: '100%', height: '100%' })
    term.visible = false
    this.applyColors(term)
    // Continues the worktree's last conversation when it has one, and is named
    // after it, the same as the `A` window.
    // REFINER_CLAUDE swaps the command, for trying the pane out with something
    // that isn't Claude (`REFINER_CLAUDE=bash`).
    const override = process.env['REFINER_CLAUDE']?.trim()
    const argv = override
      ? override.split(/\s+/)
      : [...claudeArgv(basename(root), resume), '--settings', HOOK_SETTINGS]
    const file = join(this.stateDir, `${this.nextFile++}.state`)
    const proc = Bun.spawn(argv, {
      cwd: root,
      env: {
        ...childEnv(worktreeEnv(root)),
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        REFINER_CLAUDE_STATE: file,
      },
      terminal: {
        cols: 80,
        rows: 24,
        data: (_t, data) => term.write(data),
      },
    })
    term.onData = (data) => proc.terminal?.write(data)
    term.onTerminalResize = (cols, rows) => proc.terminal?.resize(cols, rows)
    // A click lands the focus in the terminal by itself; keep the app in step.
    term.onMouseDown = () => {
      if (this.app.root === root && this.app.focus !== Focus.Claude) {
        this.app.focus = Focus.Claude
        this.app.render()
      }
    }
    this.box.add(term)
    this.sessions.set(root, { proc, term, file, word: '', state: 'idle' })
    void proc.exited.then((code) => {
      // `-c` with nothing it can continue — the folder only holds `claude -p`
      // runs, say — fails before any hook has fired: start a new conversation.
      if (resume && !override && code !== 0 && this.sessions.get(root)?.word === '') {
        this.drop(root)
        this.start(root, false)
        this.app.render()
        return
      }
      this.ended(root)
    })
  }

  has(root: string): boolean {
    return this.sessions.has(root)
  }

  state(root: string): ClaudeState | null {
    return this.sessions.get(root)?.state ?? null
  }

  /** You are looking at it: a finished session has been seen. */
  seen(root: string): void {
    const s = this.sessions.get(root)
    if (s?.state === 'done') s.state = 'idle'
  }

  ask(root: string, text: string): void {
    this.start(root)
    const s = this.sessions.get(root)
    if (s && s.word !== '') this.type(s, text)
    else this.queued.set(root, [...(this.queued.get(root) ?? []), text])
  }

  /**
   * The text, then enter on its own a moment later: in one write the enter
   * would arrive as part of a paste and land in the prompt as a newline.
   */
  private type(s: Session, text: string): void {
    s.proc.terminal?.write(text)
    setTimeout(() => s.proc.terminal?.write('\r'), 150)
  }

  /** Reads every session's state; while one works, its spinner needs a frame. */
  private tick(): void {
    let changed = false
    for (const [root, s] of this.sessions) {
      changed = this.land(root, s) || changed
      // Any hook at all — SessionStart first — means it is up and listening.
      const waiting = this.queued.get(root)
      if (waiting && s.word !== '') {
        this.queued.delete(root)
        for (const text of waiting) this.type(s, text)
      }
    }
    const working = [...this.sessions.values()].some((s) => s.state === 'working')
    if (changed || (working && this.app.worktreePicker)) this.app.render()
  }

  /**
   * A hook wrote a state. `needs` counts only while working: the reminder
   * Claude sends when a finished session sits idle is not a question. Done in
   * front of you is seen at once. Anything else that needs you or finished, in
   * a worktree you are not in, says so on the desktop.
   */
  private land(root: string, s: Session): boolean {
    let word: string
    try {
      word = readFileSync(s.file, 'utf8').trim()
    } catch {
      return false
    }
    if (word === s.word || !STATES.has(word)) return false
    s.word = word
    let next = word as ClaudeState
    if (next === 'needs' && s.state !== 'working') return false
    const watching = this.app.root === root && this.app.focus === Focus.Claude
    if (next === 'done' && watching) next = 'idle'
    if (next === s.state) return false
    if (s.state === 'working' && (next === 'done' || next === 'idle')) this.stopped(root)
    s.state = next
    if (!watching && (next === 'needs' || next === 'done')) {
      notify(`Claude · ${basename(root)}`, next === 'needs' ? 'needs you' : 'finished')
    }
    return true
  }

  count(): number {
    return this.sessions.size
  }

  killAll(): void {
    for (const s of this.sessions.values()) s.proc.kill()
  }

  /**
   * sync shows the current worktree's terminal, hides the rest, and gives it the
   * keyboard while the app says the focus is Claude's. Called on every render;
   * focus() and blur() only when they change something, since a focus change is
   * also a sequence sent to Claude when it asked for focus events.
   */
  sync(visible: boolean, focused: boolean): void {
    for (const [root, s] of this.sessions) {
      const mine = visible && root === this.app.root
      s.term.visible = mine
      const want = mine && focused
      if (want && !s.term.focused) s.term.focus()
      else if (!want && s.term.focused) s.term.blur()
    }
  }

  /** The palette changed (`t`): the terminals' default colors follow it. */
  restyle(): void {
    for (const s of this.sessions.values()) this.applyColors(s.term)
  }

  private applyColors(term: EmbeddedTerminalRenderable): void {
    term.setDefaultColors({
      defaultForeground: rgbToHex(S.palette.foreground),
      defaultBackground: rgbToHex(S.palette.background),
    })
  }

  /** Claude exited (`/exit`, a crash): the terminal goes, and its worktree is back on its files. */
  /** `root`'s Claude stopped: the threads it left marked as being answered are not. */
  private stopped(root: string): void {
    if (root === this.app.root) clearStaleAnswering(this.app)
    else this.app.staleAnswering.add(root)
  }

  private drop(root: string): boolean {
    const s = this.sessions.get(root)
    if (!s) return false
    this.sessions.delete(root)
    s.term.destroy()
    return true
  }

  private ended(root: string): void {
    if (!this.drop(root)) return
    this.stopped(root)
    this.app.claudeViewRoots.delete(root)
    if (this.app.root === root && this.app.focus === Focus.Claude) {
      this.app.focus = this.app.claudeReturn ?? Focus.Tree
      this.app.claudeReturn = null
    }
    this.app.render()
  }
}

function notify(title: string, body: string): void {
  if (Bun.which('notify-send') === null) return
  try {
    Bun.spawn(['notify-send', '-a', 'refiner', title, body], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' }).unref()
  } catch {
    // No desktop to tell: the panel still shows it.
  }
}
