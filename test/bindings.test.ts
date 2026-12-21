/**
 * config.toml can move every key. What these pin: a rebind reaches the handlers
 * and everything on screen that names a key, a bad line is reported and costs
 * nothing else, nobody gets locked inside a box, and the example config and the
 * docs list the bindings that exist.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CliRenderer } from '@opentui/core'
import { parseKeypress } from '@opentui/core'
import { App, Focus } from '../src/app.ts'
import { DEFAULT_KEYS, defaultBindings, keyLabel, parseKey, resolveBindings, type Bindings } from '../src/bindings.ts'
import { Store } from '../src/comments.ts'
import { loadConfig } from '../src/config.ts'
import { route } from '../src/dispatch.ts'
import { Mode } from '../src/git.ts'
import { HELP, keymap } from '../src/keymap.ts'
import { keyString } from '../src/keys.ts'
import { seedConfig } from '../scripts/seed-config.ts'

const ROOT = join(import.meta.dir, '..')
const renderer = {} as CliRenderer

/** Every `context.action` there is. */
const ALL = Object.entries(DEFAULT_KEYS).flatMap(([ctx, actions]) => Object.keys(actions).map((a) => `${ctx}.${a}`))

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'refiner-keys-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function appWith(keys: Bindings): Promise<App> {
  const app = new App({ mode: Mode.Uncommitted, target: '' }, await Store.load(join(dir, 'comments.json')))
  app.width = 120
  app.height = 30
  app.focus = Focus.Tree
  app.keys = keys
  return app
}

// ---------------------------------------------------------------- notation

test.each([
  ['g', 'g'],
  ['G', 'G'],
  ['shift+g', 'G'],
  ['space', ' '],
  [' ', ' '],
  ['Escape', 'esc'],
  ['Return', 'enter'],
  ['PageDown', 'pgdown'],
  ['Ctrl+P', 'ctrl+p'],
  ['ctrl+shift+p', 'ctrl+P'],
  ['shift+ctrl+up', 'ctrl+shift+up'],
  ['option+enter', 'alt+enter'],
  ['ctrl+space', 'ctrl+ '],
  ['ctrl+@', 'ctrl+ '],
  ['shift+f5', 'shift+f5'],
  ['+', '+'],
  ['ctrl++', 'ctrl++'],
  ['ñ', 'ñ'],
])('parseKey(%j) → %j', (spec, want) => {
  expect(parseKey(spec)).toBe(want)
})

test.each(['', 'foo', 'hyper+x', 'ctrl+', 'ctrl+foo', 'shift+1', 'shift+space', 'f13', 'gg'])('%j is not a key', (spec) => {
  expect(parseKey(spec)).toBeNull()
})

test('a written key is the string the terminal event turns into', () => {
  const pressed: [string, string][] = [
    ['\x1b[15~', 'f5'],
    ['\x1b[15;2~', 'shift+f5'],
    ['\x1b[1;5A', 'ctrl+up'],
    ['\x1b[1;6A', 'ctrl+shift+up'],
    ['\x1b[Z', 'shift+tab'],
    ['\x1b[3~', 'delete'],
    ['\x1bx', 'alt+x'],
    ['\x07', 'ctrl+g'],
    ['+', '+'],
  ]
  for (const [seq, spec] of pressed) expect(keyString(parseKeypress(seq)!), spec).toBe(parseKey(spec)!)
  // ctrl+space is a NUL and may be spelled either way: the lookup takes them all.
  expect(defaultBindings().action('global', keyString(parseKeypress('\x00')!))).toBe('claude')
})

test('labels never make two keys look the same', () => {
  expect(['ctrl+p', 'ctrl+P', 'ctrl+up', 'shift+up', ' ', 'ctrl+ ', 'alt+enter', 'ctrl+alt+x', '+', 'ctrl++'].map(keyLabel)).toEqual([
    '⌃p',
    'ctrl+shift+p',
    '⌃↑',
    '⇧↑',
    'space',
    'ctrl+space',
    'alt+enter',
    'ctrl+alt+x',
    '+',
    '⌃+',
  ])
})

// -------------------------------------------------------------- resolution

test('the defaults are valid, and no context binds a key twice', () => {
  expect(defaultBindings().problems).toEqual([])
  for (const [ctx, actions] of Object.entries(DEFAULT_KEYS)) {
    const keys = Object.values(actions).flatMap((l) => (l as readonly string[]).map(parseKey))
    expect(keys, ctx).not.toContain(null)
    expect(new Set(keys).size, ctx).toBe(keys.length)
  }
})

test('naming an action replaces its keys and leaves the others alone', () => {
  const keys = resolveBindings({ global: { refresh: 'f5', find_file: ['/', 'ctrl+p'] } })
  expect(keys.problems).toEqual([])
  expect(keys.action('global', 'f5')).toBe('refresh')
  expect(keys.action('global', 'r')).toBeNull()
  expect(keys.action('global', '/')).toBe('find_file')
  expect(keys.action('global', 'p')).toBeNull()
  expect(keys.action('global', 'g')).toBe('lazygit')
  // Another context's `r` is another key.
  expect(keys.action('card', 'r')).toBe('reply')
})

test('a key given to one action leaves the one that had it by default', () => {
  const keys = resolveBindings({ diff: { stage: 'G', next_hunk: 'e' } })
  expect(keys.action('diff', 'G')).toBe('stage')
  expect(keys.action('diff', 'end')).toBe('bottom')
  // `editor` had only `e`: that is worth saying.
  expect(keys.problems).toEqual(['keys.diff.editor: has no key left, keys.diff.next_hunk took it'])
})

test('two keys can be swapped, and an action can be left without one', () => {
  const swap = resolveBindings({ global: { lazygit: 's', serie: 'g', themes: [], claude_window: '' } })
  expect(swap.problems).toEqual([])
  expect(swap.action('global', 's')).toBe('lazygit')
  expect(swap.action('global', 'g')).toBe('serie')
  expect(swap.action('global', 't')).toBeNull()
  expect(swap.action('global', 'a')).toBeNull()
})

test('every bad line is reported and costs only itself', () => {
  const keys = resolveBindings({
    refresh: 'f5',
    nope: { x: 'y' },
    global: { reload: 'f5', refresh: 'super+r', lazygit: 7, serie: 'ctrl+c', themes: 'y', threads: 'y', quit: ['Q', 'bogus'] },
  })
  expect(keys.problems).toHaveLength(8)
  expect(keys.action('global', 'r')).toBe('refresh')
  expect(keys.action('global', 'g')).toBe('lazygit')
  expect(keys.action('global', 's')).toBe('serie')
  expect(keys.action('global', 'y')).toBe('themes')
  expect(keys.action('global', 'c')).toBe('threads')
  expect(keys.action('global', 'Q')).toBe('quit')
  for (const junk of [3, 'x', [], null]) expect(resolveBindings(junk).problems).toHaveLength(1)
  // Names every object has are not sections or actions.
  expect(resolveBindings({ constructor: {}, global: { toString: 'x' } }).problems).toHaveLength(2)
})

test('a bare character is refused where it has to be typed', () => {
  const keys = resolveBindings({ compose: { save: 's' }, finder: { down: 'space' }, claude: { leave: 'q' } })
  expect(keys.problems).toHaveLength(3)
  expect(keys.action('compose', 's')).toBeNull()
  expect(keys.action('compose', 'ctrl+s')).toBe('save')
  expect(keys.action('claude', 'ctrl+space')).toBe('leave')
})

test('no box can be left without a way out', () => {
  const none = resolveBindings({
    compose: { cancel: [], save: 'esc' },
    // Each takes the other's defaults: both have to end up with a key.
    confirm: { yes: ['n', 'esc', 'q'], no: [] },
  })
  expect(none.action('compose', 'esc')).toBe('cancel')
  expect(none.keysFor('compose', 'save').length).toBeGreaterThan(0)
  expect(none.keysFor('confirm', 'yes').length).toBeGreaterThan(0)
  expect(none.keysFor('confirm', 'no').length).toBeGreaterThan(0)
})

// ----------------------------------------------------------------- routing

test('a rebound key works and the old one stops working', async () => {
  const app = await appWith(resolveBindings({ global: { threads: 'f2' } }))
  route(app, renderer, 'c')
  expect(app.threadList).toBeNull()
  route(app, renderer, 'f2')
  expect(app.threadList).not.toBeNull()
  // The key that opened it closes it, whatever it is.
  route(app, renderer, 'c')
  expect(app.threadList).not.toBeNull()
  route(app, renderer, 'f2')
  expect(app.threadList).toBeNull()
})

test('the help and the theme picker close with the key that opened them', async () => {
  const app = await appWith(resolveBindings({ global: { help: 'f1', themes: 'f3' } }))
  route(app, renderer, 'f1')
  expect(app.help).not.toBeNull()
  route(app, renderer, 'f1')
  expect(app.help).toBeNull()
  const before = app.themeName
  route(app, renderer, 'f3')
  route(app, renderer, 'down')
  expect(app.themeName).not.toBe(before)
  route(app, renderer, 'f3')
  expect(app.themePicker).toBeNull()
  expect(app.themeName).toBe(before)
})

test('the pane wins over the globals: vim keys in the diff keep the help in the tree', async () => {
  const keys = resolveBindings({ diff: { down: ['down', 'j'], up: ['up', 'k'] } })
  expect(keys.problems).toEqual([])
  const app = await appWith(keys)
  app.focus = Focus.Content
  route(app, renderer, 'k')
  expect(app.help).toBeNull()
  route(app, renderer, '?')
  expect(app.help).not.toBeNull()
  route(app, renderer, 'esc')
  app.focus = Focus.Tree
  route(app, renderer, 'k')
  expect(app.help).not.toBeNull()
  // What the header advertises has to be true in both.
  expect(keys.label('global', 'help')).toBe('?')
  expect(defaultBindings().label('global', 'help')).toBe('k')
})

// ------------------------------------------------- what is shown and written

test('the help lists every action, with the keys in force', () => {
  const listed = new Set<string>(HELP.flatMap((s) => s.rows.flatMap((r) => r.actions)))
  // An overlay's own keys are on its hint row, not here.
  const overlays = ['thread_list', 'finder', 'worktree_menu', 'worktree_name', 'help', 'themes', 'confirm']
  const missing = ALL.filter((id) => !listed.has(id) && !overlays.includes(id.slice(0, id.indexOf('.'))))
  expect(missing).toEqual([])

  const rows = (b: Bindings) => keymap(b).flatMap((s) => s.bindings)
  const find = (b: Bindings, what: string) => rows(b).find((r) => r.what.startsWith(what))
  expect(find(defaultBindings(), 'open lazygit')?.keys).toBe('g')
  expect(find(defaultBindings(), 'quit — asks')?.keys).toBe('q / esc')
  const mine = resolveBindings({ global: { lazygit: 'ctrl+g', serie: [] } })
  expect(find(mine, 'open lazygit')?.keys).toBe('⌃g')
  expect(find(mine, 'open serie')).toBeUndefined()
})

test('config.example.toml has every key, commented out, with its default', async () => {
  const text = await readFile(join(ROOT, 'config.example.toml'), 'utf8')
  // As shipped it changes nothing.
  const shipped = Bun.TOML.parse(text) as { keys: Record<string, object> }
  expect(Object.keys(shipped)).toEqual(['keys'])
  expect(Object.keys(shipped.keys)).toEqual(Object.keys(DEFAULT_KEYS))
  for (const section of Object.values(shipped.keys)) expect(section).toEqual({})

  const block = text.slice(text.indexOf('\n[keys.global]'))
  const live = Bun.TOML.parse(block.replace(/^# (?=\w+ *= )/gm, '')) as { keys: Record<string, Record<string, string | string[]>> }
  const got = Object.fromEntries(
    Object.entries(live.keys).map(([ctx, as]) => [
      ctx,
      Object.fromEntries(Object.entries(as).map(([a, v]) => [a, typeof v === 'string' ? [v] : v])),
    ]),
  )
  expect(got).toEqual(structuredClone(DEFAULT_KEYS) as unknown as typeof got)
  expect(resolveBindings(live.keys).problems).toEqual([])
})

test.each(['docs/configuration.md', 'docs/es/configuracion.md'])('%s documents every default', async (file) => {
  const text = await readFile(join(ROOT, file), 'utf8')
  for (const [ctx, actions] of Object.entries(DEFAULT_KEYS)) {
    const start = text.indexOf(`**\`[keys.${ctx}]\`**`)
    expect(start, ctx).toBeGreaterThan(0)
    const section = text.slice(start).split('\n\n')[1]!
    for (const [action, keys] of Object.entries(actions)) {
      const cell = (keys as readonly string[]).map((k) => `\`${k}\``).join(' ')
      expect(section, `${ctx}.${action}`).toContain(`| \`${action}\` | ${cell} |`)
    }
  }
})

test('loadConfig reads the tables; without them, the defaults', async () => {
  const path = join(dir, 'config.toml')
  await writeFile(path, 'editor = "nvim"\n')
  expect((await loadConfig(path)).keys.action('global', 'r')).toBe('refresh')
  await writeFile(path, '[keys.global]\nrefresh = ["f5", "r"]\n[keys.diff]\nstage = "s"\n')
  const { keys } = await loadConfig(path)
  expect(keys.action('global', 'f5')).toBe('refresh')
  expect(keys.action('diff', 's')).toBe('stage')
  expect(keys.problems).toEqual([])
})

// --------------------------------------------------------------- installing

test('installing seeds the config once and never touches an existing one', async () => {
  const example = join(ROOT, 'config.example.toml')
  const path = join(dir, 'new', 'refiner', 'config.toml')
  expect(await seedConfig(path, example)).toEqual({ kind: 'created' })
  expect(await readFile(path, 'utf8')).toBe(await readFile(example, 'utf8'))
  expect(await seedConfig(path, example)).toEqual({ kind: 'kept', keys: true })

  await writeFile(path, 'editor = "druk"\n')
  expect(await seedConfig(path, example)).toEqual({ kind: 'kept', keys: false })
  expect(await readFile(path, 'utf8')).toBe('editor = "druk"\n')

  // A dotfiles link whose target is not there yet is still the user's.
  await mkdir(join(dir, 'linked'))
  const link = join(dir, 'linked', 'config.toml')
  await symlink(join(dir, 'missing.toml'), link)
  expect((await seedConfig(link, example)).kind).toBe('kept')
  expect(await Bun.file(join(dir, 'missing.toml')).exists()).toBe(false)

  expect((await seedConfig(join(path, 'below-a-file', 'config.toml'), example)).kind).toBe('failed')
})
