/**
 * Popup geometry.
 *
 * Neither tmux nor zellij centres a floating window once you give it an explicit
 * size — they place it at their own default origin and clip the overflow, so the
 * window lands bottom-right and comes out smaller than requested. The origin has to
 * be passed explicitly, and that arithmetic is exactly the kind of thing that
 * regresses silently, so it's pinned here.
 */
import { expect, test } from 'bun:test'
import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { App } from '../src/app.ts'
import { Store } from '../src/comments.ts'
import { Mode } from '../src/git.ts'
import {
  claudeArgv,
  editorInvocation,
  hasClaudeConversation,
  openClaude,
  openTerminal,
  terminalArgv,
  tmuxPopupArgs,
  zellijFloatingArgs,
} from '../src/externals.ts'
import type { EditorConfig } from '../src/config.ts'

/** Read an option's value out of an argv list. */
function opt(argv: string[], flag: string): string | undefined {
  const i = argv.indexOf(flag)
  return i >= 0 ? argv[i + 1] : undefined
}

test('tmux popup is centred with the requested size', () => {
  const argv = tmuxPopupArgs({ widthPct: 90, heightPct: 90 }, 'src/app.ts:42')
  expect(argv[0]).toBe('display-popup')
  expect(opt(argv, '-x')).toBe('C')
  expect(opt(argv, '-y')).toBe('C')
  expect(opt(argv, '-w')).toBe('90%')
  expect(opt(argv, '-h')).toBe('90%')
  expect(opt(argv, '-T')).toBe(' src/app.ts:42 ')
  // Closes itself when the editor exits, or the pane would linger.
  expect(argv).toContain('-E')
})

test('zellij floating pane is centred with the requested size', () => {
  const argv = zellijFloatingArgs({ widthPct: 90, heightPct: 90 }, 'lazygit')
  expect(argv[0]).toBe('run')
  expect(argv).toContain('--floating')
  expect(argv).toContain('--close-on-exit')
  // 90% wide leaves 10% of slack: half on each side.
  expect(opt(argv, '--x')).toBe('5%')
  expect(opt(argv, '--y')).toBe('5%')
  expect(opt(argv, '--width')).toBe('90%')
  expect(opt(argv, '--height')).toBe('90%')
  // `--` must come last so the command's own flags aren't eaten by zellij.
  expect(argv[argv.length - 1]).toBe('--')
})

test('both multiplexers start the child in the given directory — the current worktree', () => {
  const tmux = tmuxPopupArgs({ widthPct: 90, heightPct: 90 }, 'lazygit', '/repos/app-feat')
  expect(opt(tmux, '-d')).toBe('/repos/app-feat')
  const zellij = zellijFloatingArgs({ widthPct: 90, heightPct: 90 }, 'lazygit', '/repos/app-feat')
  expect(opt(zellij, '--cwd')).toBe('/repos/app-feat')
  expect(zellij[zellij.length - 1]).toBe('--')
})

test('the centring offset tracks whatever size is configured', () => {
  for (const [pct, want] of [
    [100, '0%'],
    [90, '5%'],
    [80, '10%'],
    [50, '25%'],
    [20, '40%'],
  ] as const) {
    const argv = zellijFloatingArgs({ widthPct: pct, heightPct: pct }, 't')
    expect(opt(argv, '--x'), `width ${pct}%`).toBe(want)
    expect(opt(argv, '--y'), `height ${pct}%`).toBe(want)
  }
})

test('an odd size still yields an integer offset zellij will accept', () => {
  // zellij takes a bare integer or an integer percentage — "7.5%" is not valid.
  const argv = zellijFloatingArgs({ widthPct: 85, heightPct: 75 }, 't')
  expect(opt(argv, '--x')).toBe('8%')
  expect(opt(argv, '--y')).toBe('13%')
  for (const flag of ['--x', '--y']) {
    expect(opt(argv, flag)).toMatch(/^\d+%$/)
  }
})

test('width and height are centred independently', () => {
  const argv = zellijFloatingArgs({ widthPct: 100, heightPct: 50 }, 't')
  expect(opt(argv, '--x')).toBe('0%')
  expect(opt(argv, '--y')).toBe('25%')
})

/**
 * The editor is the one place a path leaves the process into something that does
 * NOT inherit our cwd: under tmux and zellij the multiplexer's server spawns it,
 * from whatever directory it feels like. So the argv must be absolute even though
 * every path inside refiner is root-relative.
 */
test('the editor gets an absolute path but a repo-relative title', () => {
  const editor: EditorConfig = { command: ['nvim'], lineStyle: 'plus' }
  const { argv, title } = editorInvocation(editor, '/repo/root', 'src/app.ts', 42)
  expect(argv).toEqual(['nvim', '+42', '/repo/root/src/app.ts'])
  // Relative on purpose: an absolute path in a popup border eats the whole width.
  expect(title).toBe('src/app.ts:42')
})

test('the suffix line style keeps the line number after the absolute path', () => {
  const editor: EditorConfig = { command: ['code', '-g'], lineStyle: 'suffix' }
  const { argv, title } = editorInvocation(editor, '/repo/root', 'src/app.ts', 42)
  expect(argv.at(-1)).toBe('/repo/root/src/app.ts:42')
  expect(title).toBe('src/app.ts:42')
})

test('a deleted line has no working-tree position, so no line argument', () => {
  const editor: EditorConfig = { command: ['nvim'], lineStyle: 'plus' }
  const { argv, title } = editorInvocation(editor, '/repo/root', 'src/app.ts', 0)
  expect(argv).toEqual(['nvim', '/repo/root/src/app.ts'])
  expect(title).toBe('src/app.ts')
})

// ------------------------------------------------------------------ `a`: Claude in a new terminal

test('claudeArgv: -c only when there is something to continue', () => {
  expect(claudeArgv('app-feat', true)).toEqual(['claude', '-c', '-n', 'app-feat'])
  // Interactive `claude -c` with nothing to continue exits with "conversation
  // not found" — and takes the new window with it.
  expect(claudeArgv('app-feat', false)).toEqual(['claude', '-n', 'app-feat'])
})

test('hasClaudeConversation reads <config>/projects/<cwd, non-alphanumerics as ->', async () => {
  const cfg = realpathSync(await mkdtemp(join(tmpdir(), 'refiner-claude-')))
  try {
    const cwd = '/home/a/repos/app.feat_x'
    expect(hasClaudeConversation(cwd, cfg)).toBe(false)
    const dir = join(cfg, 'projects', '-home-a-repos-app-feat-x')
    await Bun.write(join(dir, 'memory', 'x.md'), '')
    // A project dir with no conversation in it (memory only) is still "none".
    expect(hasClaudeConversation(cwd, cfg)).toBe(false)
    await Bun.write(join(dir, '1962db25.jsonl'), '{}\n')
    expect(hasClaudeConversation(cwd, cfg)).toBe(true)
  } finally {
    await rm(cfg, { recursive: true, force: true })
  }
})

test('terminalArgv: xdg-terminal-exec gets its own --dir/--title flags and a `--`', () => {
  expect(terminalArgv(['xdg-terminal-exec'], '/r/app-feat', 'claude · app-feat', ['claude', '-c'])).toEqual([
    'xdg-terminal-exec',
    '--dir=/r/app-feat',
    '--title=claude · app-feat',
    '--',
    'claude',
    '-c',
  ])
})

test('terminalArgv: each known terminal gets the directory its own way', () => {
  const cmd = ['claude']
  expect(terminalArgv(['/usr/bin/kitty'], '/w', 't', cmd)).toEqual(['/usr/bin/kitty', '--directory', '/w', '--title', 't', 'claude'])
  expect(terminalArgv(['foot'], '/w', 't', cmd)).toEqual(['foot', '--working-directory=/w', '--title=t', 'claude'])
  expect(terminalArgv(['alacritty'], '/w', 't', cmd)).toEqual(['alacritty', '--working-directory', '/w', '--title', 't', '-e', 'claude'])
  expect(terminalArgv(['wezterm'], '/w', 't', cmd)).toEqual(['wezterm', 'start', '--cwd', '/w', '--', 'claude'])
  expect(terminalArgv(['ghostty'], '/w', 't', cmd)).toEqual(['ghostty', '-e', 'claude'])
  // Unknown: the command as trailing argv; the directory comes from the spawn's cwd.
  expect(terminalArgv(['myterm', '--x'], '/w', 't', cmd)).toEqual(['myterm', '--x', 'claude'])
})

test('openClaude launches the terminal in the worktree, detached, and returns at once', async () => {
  const dir = realpathSync(await mkdtemp(join(tmpdir(), 'refiner-term-')))
  try {
    const out = join(dir, 'called')
    const fake = join(dir, 'fake-term')
    // A stand-in terminal: records where it ran and with what, then exits.
    await Bun.write(fake, `#!/bin/sh\nprintf '%s\\n' "$PWD" "$@" > '${out}'\n`)
    await chmod(fake, 0o755)
    const root = join(dir, 'app-feat')
    await Bun.write(join(root, '.keep'), '')

    const app = new App({ mode: Mode.Uncommitted, target: '' }, new Store())
    app.root = root
    app.terminal = [fake]
    openClaude(app)
    expect(app.err).toBeNull()

    const end = Date.now() + 3000
    while (!(await Bun.file(out).exists()) && Date.now() < end) await Bun.sleep(10)
    await Bun.sleep(20)
    // A fresh directory has no conversation, so no -c.
    expect((await Bun.file(out).text()).trim().split('\n')).toEqual([root, 'claude', '-n', 'app-feat'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('openClaude reports a missing terminal instead of failing silently', () => {
  const app = new App({ mode: Mode.Uncommitted, target: '' }, new Store())
  app.root = '/tmp'
  app.terminal = ['no-such-terminal-xyz']
  openClaude(app)
  expect(app.err?.message).toContain('terminal not found: no-such-terminal-xyz')
})

test('openTerminal runs the configured shell in the worktree', async () => {
  const dir = realpathSync(await mkdtemp(join(tmpdir(), 'refiner-shell-')))
  try {
    const out = join(dir, 'called')
    const fake = join(dir, 'fake-term')
    await Bun.write(fake, `#!/bin/sh\nprintf '%s\\n' "$PWD" "$@" > '${out}.tmp'\nmv '${out}.tmp' '${out}'\n`)
    await chmod(fake, 0o755)
    const app = new App({ mode: Mode.Uncommitted, target: '' }, new Store())
    app.root = dir
    app.terminal = [fake]
    app.shell = ['fish', '--private']
    openTerminal(app)
    expect(app.err).toBeNull()

    const end = Date.now() + 3000
    while (!(await Bun.file(out).exists()) && Date.now() < end) await Bun.sleep(10)
    expect((await Bun.file(out).text()).trim().split('\n')).toEqual([dir, 'fish', '--private'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
