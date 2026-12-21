/**
 * Worktrees: the listing, the "merged" verdict in each of the three ways a PR
 * lands, switching the app between them, and removal.
 *
 * All against real throwaway repos — every one of these is a question about
 * what git does, and a fake git would only answer what the test expected.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { existsSync, realpathSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { App, Focus, type ClaudeHost } from '../src/app.ts'
import { Store } from '../src/comments.ts'
import { LineKind } from '../src/diff.ts'
import { Mode, type Source } from '../src/git.ts'
import { toggleStaged } from '../src/staging.ts'
import { installWatchers } from '../src/watch.ts'
import { handleWorktreeKey, openWorktreePicker, switchWorktree } from '../src/worktree-ui.ts'
import { route } from '../src/dispatch.ts'
import { heldPort } from '../src/worktree-setup.ts'
import type { CliRenderer } from '@opentui/core'
import {
  defaultBase,
  worktreePathFor,
  dirtyCount,
  listWorktrees,
  mergeState,
  openThreadCount,
  parseWorktreeList,
} from '../src/worktrees.ts'

const SOURCE: Source = { mode: Mode.Uncommitted, target: '' }

let base = ''
let dir = ''
let cwd = ''

async function git(args: string[], at = dir) {
  const p = Bun.spawn(['git', ...args], { cwd: at, stdout: 'pipe', stderr: 'pipe' })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ])
  if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
  return stdout
}

async function commit(file: string, content: string, msg: string, at = dir) {
  await Bun.write(join(at, file), content)
  await git(['add', '-A'], at)
  await git(['commit', '-qm', msg], at)
}

beforeEach(async () => {
  base = realpathSync(await mkdtemp(join(tmpdir(), 'refiner-wt-')))
  dir = join(base, 'repo')
  cwd = process.cwd()
  await Bun.$`git init -q -b master ${dir}`.quiet()
  await git(['config', 'user.email', 't@t'])
  await git(['config', 'user.name', 'Test'])
  await git(['config', 'commit.gpgsign', 'false'])
  await commit('a.txt', 'one\ntwo\nthree\n', 'base')
  // Ignored the way it usually is (a global excludes file), but stated here so
  // the tests don't depend on the machine's own git config. info/exclude lives
  // in the common dir, so it covers every worktree.
  await Bun.write(join(dir, '.git/info/exclude'), '.refiner/\n')
  process.chdir(dir)
})

afterEach(async () => {
  process.chdir(cwd)
  await rm(base, { recursive: true, force: true })
})

/** A worktree on a new branch, next to the repo. */
async function addWorktree(name: string): Promise<string> {
  const path = join(base, name)
  await git(['worktree', 'add', '-q', '-b', name, path])
  return path
}

async function until(cond: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out')
    await Bun.sleep(5)
  }
}

// ------------------------------------------------------------------ listing

test('parseWorktreeList reads the -z porcelain, flags included', () => {
  const out =
    'worktree /r\0HEAD aaa\0branch refs/heads/master\0\0' +
    'worktree /r-x\0HEAD bbb\0detached\0locked\0\0' +
    'worktree /gone\0HEAD ccc\0branch refs/heads/old\0prunable gitdir file points to non-existent location\0\0'
  const list = parseWorktreeList(out)
  expect(list.map((w) => [w.path, w.branch, w.main, w.detached, w.locked, w.prunable])).toEqual([
    ['/r', 'master', true, false, false, false],
    ['/r-x', '', false, true, true, false],
    ['/gone', 'old', false, false, false, true],
  ])
})

test('listWorktrees: the main repo first, then each linked one', async () => {
  const wt = await addWorktree('feat')
  const list = await listWorktrees()
  expect(list.map((w) => [w.path, w.branch, w.main])).toEqual([
    [dir, 'master', true],
    [wt, 'feat', false],
  ])
})

// ------------------------------------------------------------------ base

test('defaultBase: master or main, whichever the repo has', async () => {
  expect(await defaultBase()).toBe('master')
  await git(['branch', '-m', 'master', 'main'])
  expect(await defaultBase()).toBe('main')
})

test("defaultBase: the remote's own default outranks the local branch", async () => {
  const head = (await git(['rev-parse', 'HEAD'])).trim()
  await git(['update-ref', 'refs/remotes/origin/trunk', head])
  await git(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk'])
  expect(await defaultBase()).toBe('origin/trunk')
})

// ------------------------------------------------------------------ merged

test('a branch with no commits of its own is "empty", never "merged"', async () => {
  await addWorktree('fresh')
  expect(await mergeState('fresh', 'master')).toBe('empty')
  // Still empty once master has moved on past its fork point.
  await commit('b.txt', 'b\n', 'master moves')
  expect(await mergeState('fresh', 'master')).toBe('empty')
})

test('merge commit: merged', async () => {
  const wt = await addWorktree('feat')
  await commit('f.txt', 'f\n', 'feat work', wt)
  await commit('b.txt', 'b\n', 'master moves')
  expect(await mergeState('feat', 'master')).toBe('unmerged')
  await git(['merge', '--no-ff', '-qm', 'Merge feat', 'feat'])
  expect(await mergeState('feat', 'master')).toBe('merged')
})

test('rebase and merge: merged, although no hash matches', async () => {
  const wt = await addWorktree('rb')
  await commit('r1.txt', 'r1\n', 'r1', wt)
  await commit('r2.txt', 'r2\n', 'r2', wt)
  await commit('b.txt', 'b\n', 'master moves')
  await git(['cherry-pick', 'master..rb'])
  expect(await mergeState('rb', 'master')).toBe('merged')
})

test('squash and merge: merged; a commit after the squash makes it unmerged again', async () => {
  const wt = await addWorktree('sq')
  await commit('s1.txt', 's1\n', 's1', wt)
  await commit('a.txt', 'one\nTWO\nthree\n', 's2', wt)
  await commit('b.txt', 'b\n', 'master moves')
  await git(['merge', '--squash', 'sq'])
  await git(['commit', '-qm', 'Squashed sq'])
  expect(await mergeState('sq', 'master')).toBe('merged')

  await commit('s3.txt', 's3\n', 'after the merge', wt)
  expect(await mergeState('sq', 'master')).toBe('unmerged')
})

test('mergeState is "none" for a detached worktree or a missing base', async () => {
  expect(await mergeState('', 'master')).toBe('none')
  expect(await mergeState('master', '')).toBe('none')
})

// ------------------------------------------------------------------ what removal would lose

test('dirtyCount counts what `git worktree remove` refuses over, untracked included', async () => {
  const wt = await addWorktree('feat')
  expect(await dirtyCount(wt)).toBe(0)
  await Bun.write(join(wt, 'a.txt'), 'changed\n')
  await Bun.write(join(wt, 'new.txt'), 'new\n')
  expect(await dirtyCount(wt)).toBe(2)
})

test('openThreadCount counts open threads, and flags an unreadable file as -1', async () => {
  const wt = await addWorktree('feat')
  expect(await openThreadCount(wt)).toBe(0)
  await Bun.write(
    join(wt, '.refiner/comments.json'),
    JSON.stringify({ threads: [{ status: 'open' }, { status: 'resolved' }, { status: 'open' }] }),
  )
  expect(await openThreadCount(wt)).toBe(2)
  await Bun.write(join(wt, '.refiner/comments.json'), '{"threads": [')
  expect(await openThreadCount(wt)).toBe(-1)
})

// ------------------------------------------------------------------ switching

test('switching waits for the staging queue: the press lands in the worktree it was made in', async () => {
  const wt = await addWorktree('feat')
  await Bun.write(join(dir, 'a.txt'), 'one\nMAIN\ntwo\nthree\n')
  await Bun.write(join(wt, 'a.txt'), 'one\ntwo\nthree\nFEAT\n')
  await Bun.write(
    join(wt, '.refiner/comments.json'),
    JSON.stringify({ threads: [{ id: 't1', file: 'a.txt', range: { start: 4, end: 4 }, status: 'open', comments: [] }] }, null, 2) + '\n',
  )

  const app = new App(SOURCE, await Store.load())
  app.root = dir
  await app.loadFiles()
  app.selectedPath = 'a.txt'
  await app.loadDiffFor(app.findFile('a.txt')!)
  const unified = app.cache.get('a.txt')!.unified
  app.contentCursor = unified.findIndex((l) => l.kind === LineKind.Add)
  app.focus = Focus.Content
  toggleStaged(app)
  // Not awaited: the switch is what must wait for it.
  const done = switchWorktree(app, wt)
  expect(app.switching).toBe(true)
  await done

  expect(await git(['show', ':a.txt'], dir)).toBe('one\nMAIN\ntwo\nthree\n')
  expect(await git(['show', ':a.txt'], wt)).toBe('one\ntwo\nthree\n')

  expect(process.cwd()).toBe(wt)
  expect(app.root).toBe(wt)
  expect(app.err).toBeNull()
  expect(app.selectedPath).toBe('')
  expect(app.files.map((f) => f.path)).toEqual(['a.txt'])
  // Its own threads, not the main repo's.
  expect(app.store.threads.map((t) => t.id)).toEqual(['t1'])
  expect(app.linkedWorktree).toBe(true)
  expect(app.worktreeLabel()).toBe('feat')

  await switchWorktree(app, dir)
  expect(app.root).toBe(dir)
  expect(app.store.threads).toEqual([])
  expect(app.worktreeLabel()).toBe('')
})

test('the watcher sees staging in a linked worktree, whose index is not under <root>/.git', async () => {
  const wt = await addWorktree('feat')
  process.chdir(wt)
  await Bun.write(join(wt, 'a.txt'), 'changed\n')
  const app = new App(SOURCE, new Store())
  let refreshes = 0
  app.refresh = async () => {
    refreshes++
  }
  const stop = installWatchers(app, wt)
  try {
    // Let the git-dir lookup land and the write's own event drain.
    await Bun.sleep(400)
    refreshes = 0
    // Touches only .git/worktrees/feat/index — nothing inside the worktree dir.
    await git(['add', 'a.txt'], wt)
    await until(() => refreshes > 0, 3000)
  } finally {
    stop()
  }
})

// ------------------------------------------------------------------ removal

async function pickerApp(): Promise<App> {
  const app = new App(SOURCE, await Store.load())
  app.root = dir
  openWorktreePicker(app)
  await until(() => {
    const p = app.worktreePicker
    return !!p && !p.loading && p.rows.every((r) => r.merge !== null && r.dirty !== null && r.threads !== null)
  })
  return app
}

function cursorOn(app: App, path: string): void {
  const p = app.worktreePicker!
  p.cursor = p.rows.findIndex((r) => r.wt.path === path)
  expect(p.cursor).toBeGreaterThanOrEqual(0)
}

async function settle(app: App): Promise<void> {
  await until(() => {
    const p = app.worktreePicker
    return !!p && !p.busy && !p.loading && p.rows.every((r) => r.merge !== null)
  })
}

test('D on a merged worktree removes it and its branch', async () => {
  const wt = await addWorktree('feat')
  await commit('f.txt', 'f\n', 'feat work', wt)
  await git(['merge', '--no-ff', '-qm', 'Merge feat', 'feat'])

  const app = await pickerApp()
  cursorOn(app, wt)
  handleWorktreeKey(app, 'D')
  expect(app.confirm?.detail).toEqual(['branch feat goes too — merged into master'])
  app.confirm!.onYes()
  await settle(app)

  expect(existsSync(wt)).toBe(false)
  expect((await git(['branch', '--list', 'feat'])).trim()).toBe('')
  expect(app.worktreePicker!.rows.map((r) => r.wt.path)).toEqual([dir])
})

test('D on an unmerged worktree removes it but keeps the branch', async () => {
  const wt = await addWorktree('feat')
  await commit('f.txt', 'f\n', 'feat work', wt)
  const app = await pickerApp()
  cursorOn(app, wt)
  handleWorktreeKey(app, 'D')
  expect(app.confirm?.detail?.[0]).toContain('branch feat stays')
  app.confirm!.onYes()
  await settle(app)
  expect(existsSync(wt)).toBe(false)
  expect((await git(['branch', '--list', 'feat'])).trim()).toBe('feat')
})

test('D refuses the main worktree, the current one and a dirty one, without asking', async () => {
  const wt = await addWorktree('feat')
  await Bun.write(join(wt, 'a.txt'), 'dirty\n')
  const app = await pickerApp()

  cursorOn(app, dir)
  handleWorktreeKey(app, 'D')
  expect(app.confirm).toBeNull()
  expect(app.worktreePicker!.note).toContain('main')

  cursorOn(app, wt)
  handleWorktreeKey(app, 'D')
  expect(app.confirm).toBeNull()
  expect(app.worktreePicker!.note).toContain('1 uncommitted change')
  expect(existsSync(wt)).toBe(true)
})

test('D warns that ignored threads go with the worktree', async () => {
  const wt = await addWorktree('feat')
  await Bun.write(
    join(wt, '.refiner/comments.json'),
    JSON.stringify({ threads: [{ status: 'open' }] }),
  )
  const app = await pickerApp()
  cursorOn(app, wt)
  handleWorktreeKey(app, 'D')
  expect(app.confirm?.warning).toBe('1 open thread in .refiner/ will be lost')
})

test('C removes every merged clean worktree and skips the rest, saying why', async () => {
  const done1 = await addWorktree('done1')
  await commit('d1.txt', 'd1\n', 'd1', done1)
  const done2 = await addWorktree('done2')
  await commit('d2.txt', 'd2\n', 'd2', done2)
  const busy = await addWorktree('busy')
  await commit('b.txt', 'b\n', 'b', busy)
  const fresh = await addWorktree('fresh')
  const wip = await addWorktree('wip')
  await commit('w.txt', 'w\n', 'w', wip)
  for (const b of ['done1', 'done2', 'busy']) {
    await git(['merge', '--no-ff', '-qm', `Merge ${b}`, b])
  }
  // Merged, but somebody is still working in it.
  await Bun.write(join(busy, 'b.txt'), 'more\n')

  const app = await pickerApp()
  handleWorktreeKey(app, 'C')
  const c = app.confirm!
  expect(c.title).toBe('Delete 2 merged worktrees and their branches?')
  expect(c.detail).toContain('done1  (done1)')
  expect(c.detail).toContain('done2  (done2)')
  expect(c.detail?.some((l) => l.startsWith('skipped busy:'))).toBe(true)
  c.onYes()
  await settle(app)

  expect(existsSync(done1)).toBe(false)
  expect(existsSync(done2)).toBe(false)
  expect(existsSync(busy)).toBe(true)
  expect(existsSync(fresh)).toBe(true)
  expect(existsSync(wip)).toBe(true)
  expect((await git(['branch', '--format=%(refname:short)'])).trim().split('\n').sort()).toEqual([
    'busy',
    'fresh',
    'master',
    'wip',
  ])
  expect(app.worktreePicker!.note).toBe('removed 2')
})

test('a worktree whose directory vanished is pruned, not removed', async () => {
  const wt = await addWorktree('gone')
  await rm(wt, { recursive: true, force: true })
  const app = await pickerApp()
  cursorOn(app, wt)
  expect(app.worktreePicker!.rows[app.worktreePicker!.cursor]!.wt.prunable).toBe(true)
  handleWorktreeKey(app, 'enter')
  expect(app.worktreePicker!.note).toContain('D prunes')
  handleWorktreeKey(app, 'D')
  app.confirm!.onYes()
  await settle(app)
  expect(app.worktreePicker!.rows.map((r) => r.wt.path)).toEqual([dir])
})

// ------------------------------------------------------------------ creation

/** A picker whose name field holds `name`, as if typed. */
async function naming(name: string): Promise<App> {
  const app = await pickerApp()
  let value = ''
  app.inputs = {
    ...app.inputs,
    worktreeNameValue: () => value,
    setWorktreeNameValue: (v) => {
      value = v
    },
  }
  handleWorktreeKey(app, 'n')
  expect(app.worktreePicker!.naming).toBe(true)
  value = name
  return app
}

test('worktreePathFor: a sibling of the main worktree, slashes flattened', () => {
  expect(worktreePathFor('/r/app', 'feat/login')).toBe('/r/app-feat-login')
  expect(worktreePathFor('/r/app', 'fix')).toBe('/r/app-fix')
})

test('worktreePathFor: worktree_dir is relative to the main worktree, absolute or under ~', () => {
  expect(worktreePathFor('/r/app', 'fix', '../trees')).toBe('/r/trees/app-fix')
  expect(worktreePathFor('/r/app', 'fix', '.worktrees')).toBe('/r/app/.worktrees/app-fix')
  expect(worktreePathFor('/r/app', 'fix', '/w')).toBe('/w/app-fix')
  expect(worktreePathFor('/r/app', 'fix', '~/w')).toBe(join(homedir(), 'w', 'app-fix'))
})

test('n creates the worktree in worktree_dir, making the directory', async () => {
  const app = await naming('feat')
  app.worktreeDir = '../trees/deep'
  handleWorktreeKey(app, 'enter')
  const path = join(base, 'trees', 'deep', 'repo-feat')
  await until(() => app.root === path && !app.switching)
  expect((await listWorktrees()).map((w) => w.path)).toContain(path)
})

test('n creates a new branch from the base, untracked, and switches into it', async () => {
  const head = (await git(['rev-parse', 'HEAD'])).trim()
  await git(['update-ref', 'refs/remotes/origin/main', head])
  await git(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'])
  // Local master moves on; the new branch must start from the REMOTE base.
  await commit('local.txt', 'l\n', 'local only')

  const app = await naming('feat/login')
  // The name field owns the keyboard: letters are typing, not picker keys.
  expect(handleWorktreeKey(app, 'q')).toBe(false)
  expect(app.worktreePicker).not.toBeNull()
  handleWorktreeKey(app, 'enter')
  const path = join(base, 'repo-feat-login')
  await until(() => app.root === path && !app.switching)

  expect(process.cwd()).toBe(path)
  expect(app.worktreeLabel()).toBe('feat/login')
  expect((await git(['rev-parse', 'HEAD'], path)).trim()).toBe(head)
  // No upstream: `git pull` on the feature must not pull main into it.
  await expect(git(['rev-parse', '--abbrev-ref', 'feat/login@{upstream}'])).rejects.toThrow()
})

test('n with an existing branch checks it out instead of creating one', async () => {
  await git(['branch', 'old-work'])
  const app = await naming('old-work')
  handleWorktreeKey(app, 'enter')
  const path = join(base, 'repo-old-work')
  await until(() => app.root === path && !app.switching)
  expect((await listWorktrees()).map((w) => w.branch)).toContain('old-work')
})

test('n refuses a bad name, a taken directory and a branch checked out elsewhere', async () => {
  await addWorktree('busy')
  let app = await naming('bad..name')
  handleWorktreeKey(app, 'enter')
  await until(() => !app.worktreePicker!.busy && app.worktreePicker!.note !== 'creating…')
  expect(app.worktreePicker!.note).toContain('not a valid branch name')
  expect(app.worktreePicker!.naming).toBe(true)

  await Bun.write(join(base, 'repo-taken', 'x'), 'x')
  app = await naming('taken')
  handleWorktreeKey(app, 'enter')
  await until(() => !app.worktreePicker!.busy && app.worktreePicker!.note !== 'creating…')
  expect(app.worktreePicker!.note).toContain('already exists')

  app = await naming('busy')
  handleWorktreeKey(app, 'enter')
  await until(() => !app.worktreePicker!.busy && app.worktreePicker!.note !== 'creating…')
  expect(app.worktreePicker!.note).toContain('already checked out')
  expect(app.root).toBe(dir)
})

test('esc leaves naming without closing the picker', async () => {
  const app = await naming('whatever')
  handleWorktreeKey(app, 'esc')
  expect(app.worktreePicker!.naming).toBe(false)
  expect(app.worktreePicker).not.toBeNull()
})

// ------------------------------------------------------------------- panel

/** Nothing here reaches the renderer: no key pressed below quits or opens an app. */
const renderer = {} as CliRenderer

/**
 * An app with the panel driven through `route()`, as the keyboard does. `w`
 * persists the preference, so state.json goes to the throwaway dir, never to
 * the real ~/.config.
 */
async function panelApp(): Promise<App> {
  process.env['XDG_CONFIG_HOME'] = join(base, 'config')
  const app = new App(SOURCE, await Store.load())
  app.root = dir
  app.width = 120
  app.height = 30
  app.focus = Focus.Tree
  return app
}

function withConfigHome(body: () => Promise<void>): () => Promise<void> {
  return async () => {
    const saved = process.env['XDG_CONFIG_HOME']
    try {
      await body()
    } finally {
      if (saved === undefined) delete process.env['XDG_CONFIG_HOME']
      else process.env['XDG_CONFIG_HOME'] = saved
    }
  }
}

test('w shows the panel and hides it, never taking the focus', withConfigHome(async () => {
  const app = await panelApp()
  const before = app.diffPanelWidth()
  route(app, renderer, 'w')
  expect(app.worktreePanel).toBe(true)
  expect(app.focus).toBe(Focus.Tree)
  expect(app.worktreePicker).not.toBeNull()
  // The panel takes its columns, and the rule beside it, from the diff.
  expect(app.diffPanelWidth()).toBe(before - app.worktreePanelWidth() - 1)

  route(app, renderer, 'w')
  expect(app.worktreePanel).toBe(false)
  expect(app.worktreePicker).toBeNull()
  expect(app.diffPanelWidth()).toBe(before)
}))

test('← and → walk tree │ diff only: the panel is never a stop', withConfigHome(async () => {
  const app = await panelApp()
  app.selectedPath = 'a.txt'
  route(app, renderer, 'w')
  route(app, renderer, 'left')
  expect(app.focus).toBe(Focus.Tree)
  route(app, renderer, 'right')
  expect(app.focus).toBe(Focus.Content)
  route(app, renderer, 'left')
  route(app, renderer, 'left')
  expect(app.focus).toBe(Focus.Tree)
}))

test('W opens the worktree menu: modal, and esc hands the focus back', withConfigHome(async () => {
  await addWorktree('feat')
  const app = await panelApp()
  route(app, renderer, 'w')
  await until(() => !!app.worktreePicker && !app.worktreePicker.loading)
  route(app, renderer, 'W')
  expect(app.focus).toBe(Focus.Worktrees)

  // ↓ moves the menu's cursor, not the tree's.
  route(app, renderer, 'down')
  expect(app.worktreePicker!.cursor).toBe(1)
  // n names a worktree here; globally it is "next thread".
  route(app, renderer, 'n')
  expect(app.worktreePicker!.naming).toBe(true)
  route(app, renderer, 'esc')
  expect(app.worktreePicker!.naming).toBe(false)
  // Nothing behind it hears a key.
  expect(route(app, renderer, 't')).toBe(true)
  expect(app.themePicker).toBeNull()

  route(app, renderer, 'esc')
  expect(app.focus).toBe(Focus.Tree)
  expect(app.worktreePanel).toBe(true)
}))

test('W works with the panel hidden: the list is loaded for the menu alone', withConfigHome(async () => {
  const app = await panelApp()
  route(app, renderer, 'W')
  expect(app.worktreePanel).toBe(false)
  expect(app.worktreePicker).not.toBeNull()
  expect(app.focus).toBe(Focus.Worktrees)
  route(app, renderer, 'esc')
  expect(app.worktreePanel).toBe(false)
  expect(app.worktreePicker).toBeNull()
}))

test('each worktree keeps its file browser: the file, the focus, the folders', withConfigHome(async () => {
  const wt = await addWorktree('feat')
  await Bun.write(join(dir, 'deep/x.txt'), 'x\n')
  await Bun.write(join(wt, 'y.txt'), 'y\n')
  const app = await panelApp()
  await app.loadFiles()
  app.selectedPath = 'deep/x.txt'
  app.focus = Focus.Content
  app.collapsed.add('deep')

  await switchWorktree(app, wt)
  expect(app.selectedPath).toBe('')
  expect(app.focus as Focus).toBe(Focus.Tree)
  expect(app.collapsed.has('deep')).toBe(false)

  await switchWorktree(app, dir)
  expect(app.selectedPath).toBe('deep/x.txt')
  expect(app.focus).toBe(Focus.Content)
  expect(app.collapsed.has('deep')).toBe(true)
}))

test('enter in the menu switches the app and closes the menu, with ● on the new root', withConfigHome(async () => {
  const wt = await addWorktree('feat')
  const app = await panelApp()
  route(app, renderer, 'w')
  await until(() => !!app.worktreePicker && !app.worktreePicker.loading)
  route(app, renderer, 'W')
  cursorOn(app, wt)
  route(app, renderer, 'enter')
  expect(app.focus).toBe(Focus.Tree)
  await until(() => app.root === wt && !app.switching && !app.worktreePicker!.loading)

  expect(app.worktreePanel).toBe(true)
  const p = app.worktreePicker!
  expect(p.rows[p.cursor]!.wt.path).toBe(wt)
}))

test('ctrl+↑↓ steps through the worktrees, wrapping, without the panel', withConfigHome(async () => {
  const wt = await addWorktree('feat')
  const app = await panelApp()
  route(app, renderer, 'ctrl+down')
  await until(() => app.root === wt && !app.switching)
  route(app, renderer, 'ctrl+down')
  await until(() => app.root === dir && !app.switching)
  route(app, renderer, 'ctrl+up')
  await until(() => app.root === wt && !app.switching)
}))

// ------------------------------------------------------------------ claude

/** A ClaudeHost that only remembers where it was started. */
function fakeClaude(): ClaudeHost & { roots: Set<string> } {
  const roots = new Set<string>()
  return {
    roots,
    start: (root) => void roots.add(root),
    has: (root) => roots.has(root),
    state: (root) => (roots.has(root) ? 'idle' : null),
    seen: () => {},
    ask: (root) => void roots.add(root),
    count: () => roots.size,
    killAll: () => roots.clear(),
  }
}

test('ctrl+space starts Claude and gives it every key but ctrl+space, which brings the files back', withConfigHome(async () => {
  const app = await panelApp()
  const claude = fakeClaude()
  app.claude = claude
  app.selectedPath = 'a.txt'
  route(app, renderer, 'right')
  expect(route(app, renderer, 'ctrl+ ')).toBe(true)
  expect(claude.roots.has(dir)).toBe(true)
  expect(app.claudeView).toBe(true)
  expect(app.focus).toBe(Focus.Claude)
  // The tree goes with the diff: Claude takes the whole right.
  expect(app.treeHidden()).toBe(true)

  // Unclaimed keys are what reach the terminal: q, w, ←, ctrl+c among them.
  for (const k of ['q', 'w', 'W', 'left', 'tab', 'enter', 'n', 'esc', 'ctrl+c']) {
    expect(route(app, renderer, k)).toBe(false)
  }
  expect(app.confirm).toBeNull()

  expect(route(app, renderer, 'ctrl+ ')).toBe(true)
  expect(app.claudeView).toBe(false)
  // Back where it was: the diff.
  expect(app.focus).toBe(Focus.Content)
  // The session keeps running.
  expect(claude.roots.has(dir)).toBe(true)
}))

test('each worktree opens the way it was left: in its Claude, or in its files', withConfigHome(async () => {
  const wt = await addWorktree('feat')
  const app = await panelApp()
  const claude = fakeClaude()
  app.claude = claude
  route(app, renderer, 'ctrl+ ')

  // ctrl+↓ is claimed inside Claude: the next worktree, which is on its files.
  expect(route(app, renderer, 'ctrl+down')).toBe(true)
  await until(() => app.root === wt && !app.switching)
  expect(app.claudeView).toBe(false)
  expect(app.focus).toBe(Focus.Tree)
  expect(app.treeHidden()).toBe(false)

  route(app, renderer, 'ctrl+up')
  await until(() => app.root === dir && !app.switching)
  expect(app.claudeView).toBe(true)
  expect(app.focus).toBe(Focus.Claude)
}))

test('a opens Claude in a terminal window, not in refiner', withConfigHome(async () => {
  const app = await panelApp()
  const claude = fakeClaude()
  app.claude = claude
  app.terminal = ['no-such-terminal-refiner-test']
  route(app, renderer, 'a')
  expect(claude.roots.size).toBe(0)
  expect(app.claudeView).toBe(false)
}))

test('quitting warns when Claude sessions would close', withConfigHome(async () => {
  const app = await panelApp()
  const claude = fakeClaude()
  claude.start(dir)
  app.claude = claude
  route(app, renderer, 'q')
  expect(app.confirm?.warning).toBe('1 Claude session will close')
}))

// ------------------------------------------------------------ setup/archive

test("n copies .worktreeinclude's files and runs [worktree] setup there, with its port", async () => {
  await commit('refiner.toml', '[worktree]\nsetup = "echo $REFINER_PORT $REFINER_WORKTREE_NAME > setup.out"\n', 'scripts')
  await commit('.worktreeinclude', '.env\n', 'include')
  await commit('.gitignore', '.env\nsetup.out\n', 'ignore')
  await Bun.write(join(dir, '.env'), 'SECRET=1\n')

  const app = await naming('feat')
  handleWorktreeKey(app, 'enter')
  const path = join(base, 'repo-feat')
  await until(() => app.root === path && !app.switching)
  expect(await Bun.file(join(path, '.env')).text()).toBe('SECRET=1\n')
  await until(() => !app.setups.has(path))
  const [port, name] = (await Bun.file(join(path, 'setup.out')).text()).trim().split(' ')
  expect(name).toBe('repo-feat')
  expect(Number(port)).toBeGreaterThan(0)
  expect(heldPort(path)).toBe(Number(port))
})

test('a failing setup stays on the card with its exit code', async () => {
  await commit('refiner.toml', '[worktree]\nsetup = "exit 7"\n', 'scripts')
  const app = await naming('feat')
  handleWorktreeKey(app, 'enter')
  const path = join(base, 'repo-feat')
  await until(() => app.setups.get(path) === 7)
})

test('D runs [worktree] archive first, and keeps the worktree when it fails', async () => {
  await commit('refiner.toml', '[worktree]\narchive = "test -f ok || exit 4; echo bye > ' + join(base, 'archived') + '"\n', 'scripts')
  const wt = await addWorktree('feat')
  const app = await pickerApp()

  cursorOn(app, wt)
  handleWorktreeKey(app, 'D')
  app.confirm!.onYes()
  await settle(app)
  expect(existsSync(wt)).toBe(true)
  expect(app.worktreePicker!.note).toContain('archive failed (exit 4)')

  await Bun.write(join(wt, 'ok'), '')
  await git(['add', 'ok'], wt)
  await git(['commit', '-qm', 'ok'], wt)
  cursorOn(app, wt)
  handleWorktreeKey(app, 'D')
  app.confirm!.onYes()
  await settle(app)
  expect(existsSync(wt)).toBe(false)
  expect(await Bun.file(join(base, 'archived')).text()).toBe('bye\n')
})
