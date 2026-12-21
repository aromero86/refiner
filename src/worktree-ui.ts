/**
 * The worktree panel (`w`): a fixed column left of the tree listing the repo's
 * worktrees. It never takes the focus: `ctrl+↑↓` moves to the next worktree from
 * anywhere, Claude included. `W` opens the worktree menu, a modal whose keys act
 * on the row under its cursor: switch the whole app to it, create one, clear out
 * the ones whose work has landed.
 *
 * Switching is a chdir plus a full reload, because "refiner always runs from the
 * repo root" (CLAUDE.md) holds per worktree: each has its own root, its own
 * index and its own `.refiner/comments.json`, and everything downstream keeps
 * working unchanged once the cwd is the new root. What makes it delicate is the
 * work in flight for the OLD root — see `switchWorktree`.
 *
 * Removal never forces. `git worktree remove` without --force refuses over
 * uncommitted or untracked files, and that refusal is kept as the last guard;
 * the checks here exist to explain the refusal before it happens and to cover
 * the one thing git does NOT protect — ignored files, which is where the threads
 * live.
 */

import { homedir } from 'node:os'
import { basename, relative } from 'node:path'
import { Focus, type App, type WorktreeRow } from './app.ts'
import {
  addWorktree,
  branchExists,
  defaultBase,
  deleteBranch,
  dirtyCount,
  lastFetch,
  listWorktrees,
  mergeState,
  openThreadCount,
  pruneWorktrees,
  removeWorktree,
  validBranchName,
  worktreeName,
  worktreePathFor,
} from './worktrees.ts'
import { existsSync } from 'node:fs'
import { copyIncluded, loadWorktreeScripts, portFor, releasePort, runScript, scriptLog, worktreeEnv } from './worktree-setup.ts'
import { clearStaleAnswering } from './threads-ui.ts'

let pickerGen = 0

/**
 * describeRoot fills the header's view of where we are: which repo (named after
 * the MAIN worktree, so a linked one doesn't rename the project) and which
 * branch, when that is a linked worktree. Best effort — a failure leaves the
 * header as it was.
 */
export async function describeRoot(app: App): Promise<void> {
  try {
    const list = await listWorktrees()
    const me = list.find((w) => w.path === app.root)
    const main = list[0]
    app.linkedWorktree = me !== undefined && !me.main
    app.branch = me?.branch ?? ''
    if (main) app.repoName = basename(main.path)
  } catch {
    // Not fatal: the header just keeps its previous label.
  }
}

/**
 * toggleWorktreePanel is `w`: show the panel or hide it. The list is loaded
 * when the panel appears and dropped when it goes, so nothing keeps asking git
 * about worktrees nobody is looking at.
 */
export function toggleWorktreePanel(app: App): void {
  app.withStableCursor(() => {
    if (app.worktreePanel) {
      app.worktreePanel = false
      app.worktreePicker = null
    } else {
      app.worktreePanel = true
      openWorktreePicker(app)
    }
  })
  app.persistState()
}

/**
 * openWorktreeMenu is `W`: a modal over everything with the worktrees, a cursor
 * and the keys that act on the one under it. The list is the panel's when it is
 * on screen, loaded for the menu alone when it is not.
 */
export function openWorktreeMenu(app: App): void {
  app.worktreeMenu = { back: app.focus }
  if (!app.worktreePicker) openWorktreePicker(app)
  else app.worktreePicker.note = ''
  app.focus = Focus.Worktrees
}

function closeWorktreeMenu(app: App): void {
  const back = app.worktreeMenu?.back ?? Focus.Tree
  app.worktreeMenu = null
  app.focus = back
  if (!app.worktreePanel) app.worktreePicker = null
}

/**
 * stepWorktree is `ctrl+↑↓`: to the worktree before or after this one, in
 * `git worktree list` order, wrapping. Works without the panel on screen.
 */
export async function stepWorktree(app: App, dir: -1 | 1): Promise<void> {
  if (app.switching) return
  let list
  try {
    list = (await listWorktrees()).filter((wt) => !wt.bare && !wt.prunable)
  } catch (err) {
    app.err = err as Error
    app.render()
    return
  }
  const at = list.findIndex((wt) => wt.path === app.root)
  const next = list[(at + dir + list.length) % list.length]
  if (next && next.path !== app.root) await switchWorktree(app, next.path)
}

export function openWorktreePicker(app: App): void {
  const gen = ++pickerGen
  app.worktreePicker = {
    cursor: 0,
    rows: [],
    base: '',
    fetched: null,
    loading: true,
    note: '',
    busy: false,
    naming: false,
    gen,
  }
  void loadPicker(app, gen, app.root)
}

/**
 * loadPicker lists the worktrees, puts them on screen, and only THEN asks the
 * slow questions — status, threads, merged — one row at a time, so the picker
 * opens at `git worktree list` speed and the tags fill in.
 */
async function loadPicker(app: App, gen: number, focusPath: string): Promise<void> {
  let list, base, fetched
  try {
    ;[list, base, fetched] = await Promise.all([listWorktrees(), defaultBase(), lastFetch()])
  } catch (err) {
    const p = app.worktreePicker
    if (!p || p.gen !== gen) return
    p.loading = false
    p.note = (err as Error).message
    app.render()
    return
  }
  const p = app.worktreePicker
  if (!p || p.gen !== gen) return
  // A bare main repo has no working tree to review or remove.
  p.rows = list
    .filter((wt) => !wt.bare)
    .map((wt) => ({ wt, merge: null, dirty: null, threads: null, port: 0 }))
  p.base = base
  p.fetched = fetched
  p.loading = false
  const at = p.rows.findIndex((r) => r.wt.path === focusPath)
  p.cursor = at >= 0 ? at : Math.min(p.cursor, Math.max(0, p.rows.length - 1))
  app.render()
  for (const row of p.rows) fillRow(app, gen, row, base)
}

function fillRow(app: App, gen: number, row: WorktreeRow, base: string): void {
  const land = (apply: () => void): void => {
    const p = app.worktreePicker
    if (!p || p.gen !== gen) return
    apply()
    app.render()
  }
  // The main worktree usually HAS the base branch checked out; asking whether
  // it is merged into itself would only ever answer "no commits".
  if (row.wt.main) row.merge = 'none'
  else {
    void mergeState(row.wt.branch, base)
      .catch(() => 'none' as const)
      .then((m) => land(() => (row.merge = m)))
  }
  if (!row.wt.prunable && loadWorktreeScripts(row.wt.path)) row.port = portFor(row.wt.path)
  if (row.wt.prunable) {
    // The directory is gone: nothing to count, nothing to lose.
    row.dirty = 0
    row.threads = 0
    return
  }
  void dirtyCount(row.wt.path)
    .catch(() => -1)
    .then((n) => land(() => (row.dirty = n)))
  void openThreadCount(row.wt.path).then((n) => land(() => (row.threads = n)))
}

/**
 * Same as `openWorktreePicker`'s load, for a list that may have changed: after
 * a removal, a switch, a refresh. The cursor stays on the row it was on, or
 * lands on `focusPath` when given.
 */
export function reloadPicker(app: App, focusPath?: string): void {
  const p = app.worktreePicker
  if (!p) return
  p.gen = ++pickerGen
  p.loading = true
  const at = focusPath ?? p.rows[p.cursor]?.wt.path ?? app.root
  void loadPicker(app, p.gen, at)
}

export function handleWorktreeKey(app: App, key: string): boolean {
  const p = app.worktreePicker
  if (!p) return false
  if (p.naming) {
    switch (app.keys.action('worktree_name', key)) {
      case 'create':
        if (!p.busy) void createWorktree(app)
        return true
      case 'cancel':
        p.naming = false
        p.note = ''
        return true
      default:
        // Typing: the name field gets it. `q` here is a letter, not a close.
        return false
    }
  }
  const n = p.rows.length
  switch (app.keys.action('worktree_menu', key)) {
    case 'close':
      closeWorktreeMenu(app)
      return true
    case 'up':
      if (n > 0) p.cursor = (p.cursor - 1 + n) % n
      return true
    case 'down':
      if (n > 0) p.cursor = (p.cursor + 1) % n
      return true
    case 'switch': {
      if (p.busy) return true
      const row = p.rows[p.cursor]
      if (!row) return true
      if (row.wt.prunable) {
        const del = app.keys.label('worktree_menu', 'delete')
        p.note = `its directory is gone${del === '' ? '' : ` — ${del} prunes the entry`}`
        return true
      }
      closeWorktreeMenu(app)
      if (row.wt.path !== app.root) void switchWorktree(app, row.wt.path)
      return true
    }
    case 'new':
      if (p.busy) return true
      p.naming = true
      p.note = ''
      app.inputs.setWorktreeNameValue('')
      return true
    case 'delete':
      if (!p.busy) askRemoveOne(app)
      return true
    case 'clean_merged':
      if (!p.busy) askCleanup(app)
      return true
    default:
      break
  }
  // Three globals keep working over the menu: its own key closes it, and the
  // steps go to the next worktree. Nothing else behind it hears a key.
  switch (app.keys.action('global', key)) {
    case 'worktree_menu':
      closeWorktreeMenu(app)
      return true
    case 'prev_worktree':
    case 'next_worktree':
      closeWorktreeMenu(app)
      void stepWorktree(app, app.keys.action('global', key) === 'prev_worktree' ? -1 : 1)
      return true
    default:
      return true
  }
}

/**
 * switchWorktree moves the app to the worktree at `path`.
 *
 * The order is the whole point. Staging jobs run git in the cwd, so the queue
 * must be EMPTY before the chdir or a queued patch lands in the new worktree's
 * index; `app.switching` makes `route()` drop keys meanwhile so nothing new is
 * queued behind it. The store is flushed before it is replaced, the same as
 * `refresh()` does. Only then the chdir, then `enterRoot`, whose generation bump
 * discards every load still in flight for the old root.
 */
export async function switchWorktree(app: App, path: string): Promise<void> {
  if (app.switching) return
  app.switching = true
  app.render()
  try {
    await app.stagingIdle()
    await app.store.flush().catch(() => {})
    // Throws if the directory vanished; nothing has been torn down yet.
    process.chdir(path)
    app.stopWatching?.()
    app.stopWatching = null
    await app.enterRoot(path)
    await describeRoot(app)
    if (app.startWatching) {
      try {
        app.stopWatching = app.startWatching(path)
      } catch {
        // Not watchable: `r` still refreshes on demand.
      }
    }
    if (app.staleAnswering.delete(path) && app.claude.state(path) !== 'working') clearStaleAnswering(app)
    // Each worktree opens the way it was left: in its Claude, or in its files.
    app.claudeReturn = null
    if (app.claudeView) {
      app.claude.start(path)
      app.claude.seen(path)
      app.focus = Focus.Claude
    } else if (app.focus === Focus.Claude) {
      app.focus = Focus.Tree
    }
    // The panel re-reads the list from the new root: the `●` moves, and the
    // tags were measured against a cwd that is no longer ours.
    reloadPicker(app, path)
  } catch (err) {
    app.err = err as Error
  } finally {
    app.switching = false
    app.render()
  }
}

/**
 * What `n` would create for the name typed so far: where, and whether the
 * branch is new or an existing one checked out. Null while the field is empty
 * or the main worktree is unknown. For the live preview under the field.
 */
export function creationPreview(app: App, name: string): { path: string; shown: string } | null {
  const p = app.worktreePicker
  const main = p?.rows.find((r) => r.wt.main)
  const branch = name.trim()
  if (!p || !main || branch === '') return null
  const path = worktreePathFor(main.wt.path, branch, app.worktreeDir)
  // Relative to the main worktree: `../app-feat-x` says where it lands in the
  // width of one row, where the absolute path rarely fits. Further away than
  // that (`worktree_dir`), a chain of `../` says nothing and `~/…` does.
  const rel = relative(main.wt.path, path)
  const home = homedir()
  const far = path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path
  return { path, shown: rel.startsWith('../../') ? far : rel }
}

/**
 * createWorktree turns the typed name into a worktree and moves the app into
 * it. git judges the name (`check-ref-format`); an existing directory is
 * refused rather than adopted, since `git worktree add` into a non-empty one
 * fails anyway and an empty one is somebody's.
 */
async function createWorktree(app: App): Promise<void> {
  const p = app.worktreePicker
  if (!p) return
  const branch = app.inputs.worktreeNameValue().trim()
  const main = p.rows.find((r) => r.wt.main)
  const preview = creationPreview(app, branch)
  if (!preview) {
    p.note = branch === '' ? 'type a branch name' : 'still loading — try again in a moment'
    return
  }
  p.busy = true
  p.note = 'creating…'
  app.render()
  try {
    if (!(await validBranchName(branch))) throw new Error(`"${branch}" is not a valid branch name`)
    if (existsSync(preview.path)) throw new Error(`${preview.path} already exists`)
    const exists = await branchExists(branch)
    if (exists && p.rows.some((r) => r.wt.branch === branch)) {
      throw new Error(`${branch} is already checked out in another worktree`)
    }
    await addWorktree(preview.path, branch, p.base)
  } catch (err) {
    p.busy = false
    p.note = firstLine((err as Error).message)
    app.render()
    return
  }
  p.busy = false
  p.naming = false
  p.note = ''
  closeWorktreeMenu(app)
  if (main) copyIncluded(main.wt.path, preview.path)
  setUpWorktree(app, preview.path)
  await switchWorktree(app, preview.path)
}

/**
 * setUpWorktree runs the repo's `[worktree] setup` in a worktree refiner has
 * just made, in the background: you are already in it, and its card says how
 * the setup is going. Its output goes to `scriptLog`.
 */
function setUpWorktree(app: App, path: string): void {
  const setup = loadWorktreeScripts(path)?.setup ?? ''
  if (setup === '') return
  app.setups.set(path, 'running')
  const frames = setInterval(() => app.render(), 100)
  void runScript(setup, path, worktreeEnv(path), scriptLog(path)).then((code) => {
    clearInterval(frames)
    if (code === 0) app.setups.delete(path)
    else app.setups.set(path, code)
    reloadPicker(app)
    app.render()
  })
}

/** Why a row can't be removed right now, or '' when it can. */
function blocker(app: App, row: WorktreeRow): string {
  if (row.wt.main) return 'the main worktree stays'
  if (row.wt.path === app.root) return 'you are in it — switch to another one first'
  if (row.wt.locked) return 'locked — `git worktree unlock` it first'
  if (row.wt.prunable) return ''
  if (row.dirty === null || row.threads === null || row.merge === null) {
    return 'still checking it — try again in a moment'
  }
  if (row.dirty < 0) return "couldn't read its status"
  if (row.dirty > 0) {
    return `${row.dirty} uncommitted ${row.dirty === 1 ? 'change' : 'changes'} — commit or discard first`
  }
  return ''
}

function threadWarning(row: WorktreeRow): string {
  if (row.threads === null || row.threads === 0) return ''
  if (row.threads < 0) return '.refiner/comments.json is unreadable — whatever is in it goes too'
  return `${row.threads} open ${row.threads === 1 ? 'thread' : 'threads'} in .refiner/ will be lost`
}

function askRemoveOne(app: App): void {
  const p = app.worktreePicker
  const row = p?.rows[p.cursor]
  if (!p || !row) return
  const why = blocker(app, row)
  if (why !== '') {
    p.note = why
    return
  }
  const name = worktreeName(row.wt)
  if (row.wt.prunable) {
    app.confirm = {
      title: `Prune the stale entry ${name}?`,
      detail: ['its directory no longer exists'],
      yes: 'prune',
      no: 'keep',
      onYes: () => void runRemoval(app, [], true),
    }
    return
  }
  const detail: string[] = []
  const b = row.wt.branch
  if (b === '') detail.push('detached HEAD — no branch to delete')
  else if (row.merge === 'merged') detail.push(`branch ${b} goes too — merged into ${p.base}`)
  else if (row.merge === 'empty') detail.push(`branch ${b} stays — it has no commits of its own`)
  else detail.push(`branch ${b} stays — not merged into ${p.base || 'a base branch'}`)
  const warn = threadWarning(row)
  app.confirm = {
    title: `Delete worktree ${name}?`,
    detail,
    warning: warn === '' ? undefined : warn,
    yes: 'delete',
    no: 'keep',
    onYes: () => void runRemoval(app, [row], false),
  }
}

/**
 * askCleanup offers every MERGED worktree that is also safe to drop without a
 * question each: clean, no open threads. The ones it leaves are listed with the
 * reason, so a skipped worktree is a decision you can see, not a silence.
 */
function askCleanup(app: App): void {
  const p = app.worktreePicker
  if (!p) return
  if (p.loading || p.rows.some((r) => r.merge === null || r.dirty === null || r.threads === null)) {
    p.note = 'still checking — try again in a moment'
    return
  }
  const take: WorktreeRow[] = []
  const skipped: string[] = []
  for (const row of p.rows) {
    if (row.wt.prunable || row.merge !== 'merged') continue
    const why = blocker(app, row) || (row.threads !== 0 ? threadWarning(row) : '')
    if (why === '') take.push(row)
    else skipped.push(`${worktreeName(row.wt)}: ${why}`)
  }
  const stale = p.rows.filter((r) => r.wt.prunable).length
  if (take.length === 0 && stale === 0) {
    p.note =
      skipped.length > 0
        ? `nothing to clean — ${skipped.join(' · ')}`
        : `nothing merged into ${p.base || 'the base branch'}`
    return
  }
  const detail: string[] = []
  const shown = take.slice(0, 8)
  for (const row of shown) {
    detail.push(`${worktreeName(row.wt)}${row.wt.branch ? `  (${row.wt.branch})` : ''}`)
  }
  if (take.length > shown.length) detail.push(`… and ${take.length - shown.length} more`)
  if (stale > 0) detail.push(`+ prune ${stale} stale ${stale === 1 ? 'entry' : 'entries'}`)
  for (const s of skipped.slice(0, 4)) detail.push(`skipped ${s}`)
  const total = take.length
  app.confirm = {
    title:
      total > 0
        ? `Delete ${total} merged ${total === 1 ? 'worktree' : 'worktrees'} and their branches?`
        : 'Prune stale worktree entries?',
    detail,
    yes: 'delete',
    no: 'keep',
    onYes: () => void runRemoval(app, take, stale > 0),
  }
}

/**
 * runRemoval removes the worktrees one after another — git takes a lock per
 * removal, so in parallel they would fail each other — and then each merged
 * branch. A failure is reported and the rest still run.
 */
async function runRemoval(app: App, rows: WorktreeRow[], prune: boolean): Promise<void> {
  const p = app.worktreePicker
  if (!p) return
  p.busy = true
  p.note = 'removing…'
  app.render()
  const failed: string[] = []
  let removed = 0
  for (const row of rows) {
    const name = worktreeName(row.wt)
    const archive = row.wt.prunable ? '' : (loadWorktreeScripts(row.wt.path)?.archive ?? '')
    if (archive !== '') {
      p.note = `archiving ${name}…`
      app.render()
      const code = await runScript(archive, row.wt.path, worktreeEnv(row.wt.path), scriptLog(row.wt.path))
      if (code !== 0) {
        failed.push(`${name}: archive failed (exit ${code}) — kept`)
        continue
      }
      p.note = 'removing…'
    }
    try {
      await removeWorktree(row.wt.path)
      releasePort(app.root, row.wt.path)
      app.setups.delete(row.wt.path)
      removed++
    } catch (err) {
      failed.push(`${name}: ${firstLine((err as Error).message)}`)
      continue
    }
    if (row.merge === 'merged' && row.wt.branch !== '') {
      try {
        await deleteBranch(row.wt.branch)
      } catch (err) {
        failed.push(`branch ${row.wt.branch}: ${firstLine((err as Error).message)}`)
      }
    }
  }
  if (prune) {
    try {
      await pruneWorktrees()
    } catch (err) {
      failed.push(`prune: ${firstLine((err as Error).message)}`)
    }
  }
  p.busy = false
  const parts: string[] = []
  if (removed > 0) parts.push(`removed ${removed}`)
  if (prune && !failed.some((f) => f.startsWith('prune:'))) parts.push('pruned stale entries')
  parts.push(...failed)
  p.note = parts.join(' · ')
  reloadPicker(app)
  app.render()
}

function firstLine(s: string): string {
  const line = s.split('\n').find((l) => l.trim() !== '') ?? s
  return line.replace(/^(fatal|error): /, '')
}
