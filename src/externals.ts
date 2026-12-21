/**
 * Handing the terminal to another program and taking it back.
 *
 * There are three ways to do that, and which one you get depends on where refiner
 * is running:
 *
 *   tmux    → `display-popup`: a bordered, titled window floating over the TUI,
 *             which keeps rendering behind it.
 *   zellij  → `run --floating`: the same idea under a different multiplexer.
 *   neither → suspend the renderer and let the child own the whole terminal.
 *
 * Only the last one is full-screen, and that isn't a choice: without a multiplexer
 * nothing can give a child process a sub-rectangle of the terminal. Doing it
 * ourselves would mean running the editor under a PTY (`Bun.Terminal`) and writing
 * a VT emulator to paint its output into a pane — plus a prefix key to decide who
 * owns each keystroke, which is the problem tmux already solves.
 */

import { readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import type { CliRenderer } from '@opentui/core'
import type { App } from './app.ts'
import { childEnv } from './child-env.ts'
import { editorArgv, type EditorConfig, type PopupConfig } from './config.ts'
import { worktreeEnv } from './worktree-setup.ts'

/** True when running inside a tmux session. */
export function inTmux(): boolean {
  const t = process.env['TMUX']
  return t !== undefined && t !== ''
}

/** True when running inside a zellij session. */
export function inZellij(): boolean {
  const z = process.env['ZELLIJ']
  return z !== undefined && z !== ''
}

/**
 * The top-left corner that centres a popup of the given size, as a percentage of
 * the terminal.
 *
 * Neither multiplexer centres a floating window for you once you ask for an
 * explicit size: each places it at its own default origin and then clips whatever
 * hangs off the screen. That reads as "stuck to the bottom-right AND smaller than I
 * asked for" — two symptoms, one cause.
 */
function centreOffset(pct: number): number {
  return Math.round((100 - pct) / 2)
}

/**
 * A centred tmux popup, sized as a percentage of the terminal and framed like the
 * app's own overlays. `-E` closes it when the command exits; `-b rounded` matches
 * the rounded borders everywhere else (tmux 3.3+).
 *
 * `-x C -y C` is tmux's own "centre of the terminal". It's spelled out rather than
 * left to the default because display-popup takes its position semantics from
 * display-menu, where the default is pane-relative.
 */
export function tmuxPopupArgs(popup: PopupConfig, title: string, cwd = ''): string[] {
  return [
    'display-popup',
    // The popup is spawned by the tmux SERVER, which starts it in the client's
    // or session's directory — not ours. Since `w` can move us to another
    // worktree after launch, that is not even the right repo any more.
    ...(cwd !== '' ? ['-d', cwd] : []),
    '-E',
    '-b',
    'rounded',
    '-T',
    ` ${title} `,
    '-x',
    'C',
    '-y',
    'C',
    '-w',
    `${popup.widthPct}%`,
    '-h',
    `${popup.heightPct}%`,
  ]
}

/**
 * zellij's equivalent: a floating pane that closes with the command.
 *
 * zellij has no "centre" keyword, so the origin is computed from the size. Left to
 * itself it cascades new floating panes from its own default offset, which is how a
 * 90% pane ends up hanging off the bottom-right and getting trimmed.
 */
export function zellijFloatingArgs(popup: PopupConfig, title: string, cwd = ''): string[] {
  return [
    'run',
    // Same reason as tmux's `-d`: the pane is the zellij server's child, not ours.
    ...(cwd !== '' ? ['--cwd', cwd] : []),
    '--floating',
    '--close-on-exit',
    '--name',
    title,
    '--x',
    `${centreOffset(popup.widthPct)}%`,
    '--y',
    `${centreOffset(popup.heightPct)}%`,
    '--width',
    `${popup.widthPct}%`,
    '--height',
    `${popup.heightPct}%`,
    '--',
  ]
}

/**
 * runExternal runs a child process, then refreshes everything — the working tree
 * may well have changed while it had control.
 *
 * `suspend` is false for the multiplexer paths: the child lands in its own pane, so
 * our renderer keeps the terminal. That also means the child must NOT inherit our
 * stdio — a tmux error message would otherwise be painted straight over the TUI —
 * so its output is captured and surfaced in the error banner instead.
 */
async function runExternal(
  app: App,
  renderer: CliRenderer,
  cmd: string[],
  suspend: boolean,
): Promise<void> {
  if (suspend) renderer.suspend()
  try {
    const proc = Bun.spawn(cmd, {
      stdin: suspend ? 'inherit' : 'ignore',
      stdout: suspend ? 'inherit' : 'pipe',
      stderr: suspend ? 'inherit' : 'pipe',
    })
    if (suspend) {
      await proc.exited
      app.err = null
    } else {
      const [err, code] = await Promise.all([
        new Response(proc.stderr).text(),
        proc.exited,
      ])
      if (code !== 0 && err.trim() !== '') {
        app.err = new Error(`${cmd[0]}: ${err.trim()}`)
      } else {
        app.err = null
      }
    }
  } catch (err) {
    app.err = err as Error
  } finally {
    if (suspend) renderer.resume()
  }
  // Whatever we were about to ask git for, a tool that has just had the index to
  // itself outranks it.
  app.stagingIntent.clear()
  app.stagingFullIntent.clear()
  app.clearCaches()
  await app.refresh()
}

/**
 * Hand `argv` the terminal in whichever of the three ways this session allows,
 * labelling the window `title`.
 *
 * Every caller wants the same dance and none of them gets to choose — the branch
 * is decided by the environment, not by what is being run — so it lives here once.
 */
async function runFramed(
  app: App,
  renderer: CliRenderer,
  title: string,
  argv: string[],
): Promise<void> {
  if (inTmux()) {
    await runExternal(app, renderer, ['tmux', ...tmuxPopupArgs(app.popup, title, app.root), ...argv], false)
  } else if (inZellij()) {
    await runExternal(
      app,
      renderer,
      ['zellij', ...zellijFloatingArgs(app.popup, title, app.root), ...argv],
      false,
    )
  } else {
    // Our own child: it inherits the cwd, which IS `app.root` (the worktree
    // switch chdirs there).
    await runExternal(app, renderer, argv, true)
  }
}

/**
 * What to run for `e`, and what to label the window.
 *
 * The argv path is ABSOLUTE while the title stays repo-relative, and both halves
 * are deliberate. Under tmux and zellij the editor is not our child — the
 * multiplexer's server spawns it, in whatever directory it decides (usually the
 * pane's), so it does not inherit the chdir to the repo root that makes every
 * other path in the app work. The only thing still under our control there is the
 * argv, so the path has to carry the root itself. The title, meanwhile, sits in a
 * popup border where an absolute path would eat the whole width.
 */
export function editorInvocation(
  editor: EditorConfig,
  root: string,
  path: string,
  line: number,
): { argv: string[]; title: string } {
  return {
    argv: editorArgv(editor, join(root, path), line),
    title: line > 0 ? `${path}:${line}` : path,
  }
}

/**
 * openEditor opens the configured editor on the selected file, at the line under
 * the cursor (`e`). The editor and its line-argument style come from config.toml,
 * falling back to $VISUAL / $EDITOR / nvim.
 */
export async function openEditor(app: App, renderer: CliRenderer): Promise<void> {
  if (app.selectedPath === '') return
  const { argv, title } = editorInvocation(
    app.editor,
    app.root,
    app.selectedPath,
    app.cursorLine(),
  )
  await runFramed(app, renderer, title, argv)
}

/** openLazygit opens lazygit (`g`). */
export async function openLazygit(app: App, renderer: CliRenderer): Promise<void> {
  await runFramed(app, renderer, 'lazygit', ['lazygit'])
}

/**
 * openSerie opens serie, the commit-graph browser (`s`).
 *
 * No `--protocol`: serie draws its graph with a terminal image protocol, and which
 * one works is a property of the terminal the popup lands in, not of refiner. Its
 * own `auto` detection is the thing that knows; pinning a value here would be us
 * guessing on its behalf and getting it wrong under any terminal but this one.
 * Under tmux that detection needs `set -g allow-passthrough on`, and `-p
 * kitty-unicode` is the escape hatch if a multiplexer still swallows the graph —
 * both belong in the user's own config, not in this argv.
 */
export async function openSerie(app: App, renderer: CliRenderer): Promise<void> {
  await runFramed(app, renderer, 'serie', ['serie'])
}

/**
 * What `a` runs: Claude in the current worktree, named after it — continuing
 * the worktree's last conversation when it has one.
 *
 * `-c` continues the most recent conversation IN THE CWD, and every worktree is
 * its own directory, so it picks this worktree's. But interactively it does NOT
 * fall back to a new one: with nothing to continue it prints "conversation not
 * found" and exits, and the window closes with it. (Under `-p` it does start a
 * new one, which is how an earlier test of this was fooled.) So whether to pass
 * it is decided here, by `hasClaudeConversation`. `-n` names the session after
 * the worktree, so `/resume` and the window title say which task it is.
 */
export function claudeArgv(name: string, resume: boolean): string[] {
  return resume ? ['claude', '-c', '-n', name] : ['claude', '-n', name]
}

/**
 * Whether Claude Code has a saved conversation for `cwd`.
 *
 * It keeps them as `<config dir>/projects/<cwd>/*.jsonl`, the cwd with every
 * character that is not a letter or digit turned into `-` (`/home/a/r.x` →
 * `-home-a-r-x`); the config dir is `$CLAUDE_CONFIG_DIR` or `~/.claude`. That
 * is Claude Code's internal layout, not a contract, so it is read in the
 * direction that fails soft: if the layout moves, this answers false and `a`
 * starts a fresh conversation instead of a window that dies on open.
 */
export function hasClaudeConversation(cwd: string, configDir = claudeConfigDir()): boolean {
  const dir = join(configDir, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))
  try {
    return readdirSync(dir).some((f) => f.endsWith('.jsonl'))
  } catch {
    return false
  }
}

function claudeConfigDir(): string {
  const env = process.env['CLAUDE_CONFIG_DIR']
  return env !== undefined && env !== '' ? env : join(homedir(), '.claude')
}

/**
 * terminalArgv wraps `command` in a NEW terminal window started in `cwd`.
 *
 * Terminals disagree on how they take a command and a directory, so the known
 * ones are spelled out. `xdg-terminal-exec` (what Omarchy and other freedesktop
 * setups put in $TERMINAL) has flags for both. The rest also get `cwd` from the
 * spawn itself, which kitty and foot inherit; the ones that need `-e` before
 * the command get it. Anything unknown is handed the command as trailing argv,
 * which is the commonest convention.
 */
export function terminalArgv(
  terminal: readonly string[],
  cwd: string,
  title: string,
  command: readonly string[],
): string[] {
  const bin = basename(terminal[0] ?? '')
  switch (bin) {
    case 'xdg-terminal-exec':
      return [...terminal, `--dir=${cwd}`, `--title=${title}`, '--', ...command]
    case 'kitty':
      return [...terminal, '--directory', cwd, '--title', title, ...command]
    case 'foot':
      return [...terminal, `--working-directory=${cwd}`, `--title=${title}`, ...command]
    case 'wezterm':
      return [...terminal, 'start', '--cwd', cwd, '--', ...command]
    case 'gnome-terminal':
    case 'kgx':
      return [...terminal, `--working-directory=${cwd}`, '--', ...command]
    case 'alacritty':
      return [...terminal, '--working-directory', cwd, '--title', title, '-e', ...command]
    case 'ghostty':
    case 'konsole':
    case 'xterm':
      return [...terminal, '-e', ...command]
    default:
      return [...terminal, ...command]
  }
}

/**
 * openClaude opens a new terminal window running Claude in the current
 * worktree (`a`).
 *
 * The window is NOT ours, unlike everything else in this file: no popup, no
 * suspend, nothing awaited. It is started under `setsid` — its own session, so
 * quitting refiner (or the terminal refiner runs in) does not take Claude with
 * it — and unref'd. Switching worktree afterwards leaves it where it is; `a`
 * again opens the new worktree's.
 */
export function openClaude(app: App): void {
  const name = basename(app.root)
  const resume = hasClaudeConversation(app.root)
  openWindow(app, `claude · ${name}`, claudeArgv(name, resume))
}

/**
 * openTerminal opens a new terminal window with a shell in the current worktree
 * (`T`). The same independent window as `openClaude`'s, with the worktree's
 * ports in its environment.
 */
export function openTerminal(app: App): void {
  openWindow(app, basename(app.root), app.shell)
}

/** Starts `command` in a detached terminal window in the current worktree. */
function openWindow(app: App, title: string, command: readonly string[]): void {
  const argv = terminalArgv(app.terminal, app.root, title, command)
  if (Bun.which(argv[0]!) === null) {
    app.err = new Error(`terminal not found: ${argv[0]} — set \`terminal\` in config.toml`)
    return
  }
  const cmd = Bun.which('setsid') !== null ? ['setsid', ...argv] : argv
  try {
    const proc = Bun.spawn(cmd, {
      cwd: app.root,
      env: childEnv(worktreeEnv(app.root)),
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'ignore',
    })
    proc.unref()
  } catch (err) {
    app.err = err as Error
  }
}
