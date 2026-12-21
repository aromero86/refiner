/**
 * The repo's worktrees: listing them, telling which ones are done with, and
 * removing them.
 *
 * Every command here names its directory explicitly (`cwd`) instead of leaning on
 * the process cwd the rest of `git.ts` assumes — these questions are about OTHER
 * worktrees, and the answer for the one we happen to be in is just one of them.
 *
 * Nothing here fetches. "Merged" is decided against the remote-tracking ref as it
 * is right now, so a PR merged on the server shows up once something else has run
 * `git fetch`. `lastFetch()` is there so the picker can say how old that is.
 */

import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { stat } from 'node:fs/promises'
import { DEFAULT_WORKTREE_DIR } from './config.ts'

export interface Worktree {
  /** Absolute path, exactly as git reports it. */
  path: string
  /** Commit checked out; '' for a bare entry. */
  head: string
  /** Short branch name; '' when detached or bare. */
  branch: string
  /** The first entry git lists: the repo the others hang off. */
  main: boolean
  bare: boolean
  detached: boolean
  locked: boolean
  /** git's verdict that the directory is gone; `git worktree prune` removes it. */
  prunable: boolean
}

/** What the picker knows about a worktree beyond `git worktree list`. Null = not known yet. */
export type MergeState = 'merged' | 'unmerged' | 'empty' | 'none'

interface RunResult {
  stdout: string
  stderr: string
  exitCode: number
}

async function git(args: string[], cwd?: string): Promise<RunResult> {
  const proc = Bun.spawn(['git', ...args], {
    cwd,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { stdout, stderr, exitCode }
}

/**
 * parseWorktreeList reads `git worktree list --porcelain -z`: NUL-terminated
 * `key value` fields, an empty field between entries. `-z` because a path may
 * hold a newline, and the line form would split it into two entries.
 */
export function parseWorktreeList(out: string): Worktree[] {
  const list: Worktree[] = []
  let cur: Worktree | null = null
  for (const field of out.split('\0')) {
    if (field === '') {
      if (cur) list.push(cur)
      cur = null
      continue
    }
    const sp = field.indexOf(' ')
    const key = sp < 0 ? field : field.slice(0, sp)
    const value = sp < 0 ? '' : field.slice(sp + 1)
    if (key === 'worktree') {
      if (cur) list.push(cur)
      cur = {
        path: value,
        head: '',
        branch: '',
        main: list.length === 0,
        bare: false,
        detached: false,
        locked: false,
        prunable: false,
      }
      continue
    }
    if (!cur) continue
    switch (key) {
      case 'HEAD':
        cur.head = value
        break
      case 'branch':
        cur.branch = value.startsWith('refs/heads/') ? value.slice('refs/heads/'.length) : value
        break
      case 'detached':
        cur.detached = true
        break
      case 'bare':
        cur.bare = true
        break
      case 'locked':
        cur.locked = true
        break
      case 'prunable':
        cur.prunable = true
        break
    }
  }
  if (cur) list.push(cur)
  return list
}

export async function listWorktrees(): Promise<Worktree[]> {
  const r = await git(['worktree', 'list', '--porcelain', '-z'])
  if (r.exitCode !== 0) throw new Error(`git worktree list: ${r.stderr.trim()}`)
  return parseWorktreeList(r.stdout)
}

/** The name a worktree goes by in the UI: its directory. */
export function worktreeName(w: Worktree): string {
  return basename(w.path)
}

async function refExists(ref: string): Promise<boolean> {
  const r = await git(['rev-parse', '--verify', '--quiet', ref + '^{commit}'])
  return r.exitCode === 0
}

/**
 * defaultBase answers "merged into WHAT", per repo, since it is `main` in some
 * and `master` in others. The remote's own default comes first — it is what a PR
 * merges into, and it moves with a fetch while the local branch may lag. Returns
 * a short name (`origin/main`), or '' when nothing fits.
 */
export async function defaultBase(): Promise<string> {
  const head = await git(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'])
  if (head.exitCode === 0 && head.stdout.trim() !== '') return head.stdout.trim()
  for (const ref of ['origin/main', 'origin/master', 'main', 'master']) {
    if (await refExists(ref)) return ref
  }
  const cfg = await git(['config', 'init.defaultBranch'])
  const name = cfg.stdout.trim()
  if (cfg.exitCode === 0 && name !== '' && (await refExists(name))) return name
  return ''
}

/**
 * mergeState says whether `branch`'s work is already in `base`, in the three
 * ways a PR can land:
 *
 * 1. Merge commit (or fast-forward): the tip is an ancestor of `base`. Of those,
 *    a tip sitting on `base`'s FIRST-PARENT line never had commits of its own —
 *    a branch created and not yet worked on — and comes back `empty`, so a fresh
 *    worktree an agent has just been handed is never reported as finished.
 * 2. Rebase and merge: new hashes, same patches — `git cherry` matches them by
 *    patch id.
 * 3. Squash and merge: one commit carrying the whole branch. A throwaway commit
 *    with the branch's final tree on top of the fork point stands in for it, and
 *    `git cherry` compares THAT. `commit-tree` writes one unreferenced object and
 *    touches no ref, index or working tree; gc collects it.
 */
export async function mergeState(branch: string, base: string): Promise<MergeState> {
  if (branch === '' || base === '') return 'none'
  const tip = (await git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`])).stdout.trim()
  if (tip === '') return 'none'

  const ancestor = await git(['merge-base', '--is-ancestor', tip, base])
  if (ancestor.exitCode === 0) {
    // Oldest commit on base's first-parent line that the tip cannot reach: its
    // first parent IS the tip exactly when that line runs through the tip.
    const chain = await git(['rev-list', '--first-parent', '--reverse', `${tip}..${base}`])
    const oldest = chain.stdout.split('\n')[0]?.trim() ?? ''
    if (oldest === '') return 'empty'
    const parent = (await git(['rev-parse', '--verify', '--quiet', `${oldest}^1`])).stdout.trim()
    return parent === tip ? 'empty' : 'merged'
  }

  const cherry = await git(['cherry', base, tip])
  if (cherry.exitCode === 0) {
    const lines = cherry.stdout.split('\n').filter((l) => l.trim() !== '')
    if (lines.length > 0 && lines.every((l) => l.startsWith('-'))) return 'merged'
  }

  const mb = (await git(['merge-base', base, tip])).stdout.trim()
  if (mb === '') return 'unmerged'
  const synth = await git(['commit-tree', `${tip}^{tree}`, '-p', mb, '-m', 'refiner squash check'])
  const sha = synth.stdout.trim()
  if (synth.exitCode !== 0 || sha === '') return 'unmerged'
  const squash = await git(['cherry', base, sha])
  return squash.exitCode === 0 && squash.stdout.trim().startsWith('-') ? 'merged' : 'unmerged'
}

/**
 * Lines `git status` would show for the worktree, untracked included: exactly
 * what `git worktree remove` refuses to throw away. Ignored files are NOT
 * counted, and git deletes those without asking — `openThreadCount` is the
 * other half of the warning.
 */
export async function dirtyCount(path: string): Promise<number> {
  // With -z a rename carries its source as an extra field; --no-renames keeps
  // one field per entry.
  const r = await git(['status', '--porcelain', '-z', '--no-renames', '--untracked-files=normal'], path)
  if (r.exitCode !== 0) throw new Error(r.stderr.trim())
  return r.stdout.split('\0').filter((f) => f !== '').length
}

/**
 * Open threads in the worktree's `.refiner/comments.json`. That file is commonly
 * git-ignored, so `git worktree remove` deletes it without a word; counting is
 * what lets the confirmation say so. Unreadable counts as -1 — "something is
 * there and we don't know what", which the caller must treat as worth keeping.
 */
export async function openThreadCount(path: string): Promise<number> {
  const file = Bun.file(join(path, '.refiner', 'comments.json'))
  try {
    if (!(await file.exists())) return 0
    const text = await file.text()
    if (text.trim() === '') return 0
    const data = JSON.parse(text) as { threads?: { status?: string }[] }
    const threads = Array.isArray(data.threads) ? data.threads : []
    return threads.filter((t) => t?.status !== 'resolved').length
  } catch {
    return -1
  }
}

/** When this repo last fetched, from FETCH_HEAD's mtime; null if it never has. */
export async function lastFetch(): Promise<Date | null> {
  const dir = await git(['rev-parse', '--path-format=absolute', '--git-common-dir'])
  if (dir.exitCode !== 0) return null
  try {
    return (await stat(join(dir.stdout.trim(), 'FETCH_HEAD'))).mtime
  } catch {
    return null
  }
}

/** The git dir for the worktree at `root` — `.git/worktrees/<name>` for a linked one. */
export async function gitDirOf(root: string): Promise<string> {
  const r = await git(['rev-parse', '--absolute-git-dir'], root)
  if (r.exitCode !== 0) throw new Error(`git rev-parse: ${r.stderr.trim()}`)
  return r.stdout.trim()
}

/**
 * removeWorktree runs `git worktree remove` WITHOUT --force, on purpose: git's
 * own refusal (uncommitted or untracked files, a lock) is the last guard, and
 * the caller only gets here after its own checks agreed.
 */
export async function removeWorktree(path: string): Promise<void> {
  const r = await git(['worktree', 'remove', path])
  if (r.exitCode !== 0) throw new Error(r.stderr.trim() || 'git worktree remove failed')
}

/**
 * deleteBranch uses -D because -d judges "merged" by ancestry alone and so
 * refuses every squash- or rebase-merged branch. Only call it on a branch
 * `mergeState` reported `merged`.
 */
export async function deleteBranch(branch: string): Promise<void> {
  const r = await git(['branch', '-D', '--', branch])
  if (r.exitCode !== 0) throw new Error(r.stderr.trim() || 'git branch -D failed')
}

export async function pruneWorktrees(): Promise<void> {
  const r = await git(['worktree', 'prune'])
  if (r.exitCode !== 0) throw new Error(r.stderr.trim() || 'git worktree prune failed')
}

/**
 * Where a new worktree for `branch` goes: into `dir`, named after the main one
 * and the branch (`app` + `feat/x` → `../app-feat-x`). `dir` is config.toml's
 * `worktree_dir`: relative to the main worktree, absolute, or under `~`.
 *
 * The default is outside the main worktree on purpose — nested inside it, every
 * edit an agent made there would wake the main worktree's recursive watcher,
 * unless git ignores the directory.
 */
export function worktreePathFor(mainPath: string, branch: string, dir = DEFAULT_WORKTREE_DIR): string {
  const slug = branch.replace(/[/\\]+/g, '-').replace(/^[-.]+/, '')
  const parent = resolve(mainPath, dir.replace(/^~(?=\/|$)/, homedir()))
  return join(parent, `${basename(mainPath)}-${slug}`)
}

/** git's own verdict on a branch name, so the rules are never ours to get wrong. */
export async function validBranchName(name: string): Promise<boolean> {
  if (name === '') return false
  const r = await git(['check-ref-format', '--branch', name])
  return r.exitCode === 0
}

export async function branchExists(name: string): Promise<boolean> {
  const r = await git(['show-ref', '--verify', '--quiet', `refs/heads/${name}`])
  return r.exitCode === 0
}

/**
 * addWorktree creates the worktree at `path` on `branch`: checked out if the
 * branch exists, otherwise created from `base` (or HEAD when there is none).
 *
 * `--no-track` because the base is usually `origin/main`, and git would
 * otherwise set it as the new branch's upstream — after which `git pull` on
 * the feature branch pulls main into it.
 */
export async function addWorktree(path: string, branch: string, base: string): Promise<void> {
  const args = (await branchExists(branch))
    ? ['worktree', 'add', '--', path, branch]
    : ['worktree', 'add', '--no-track', '-b', branch, '--', path, ...(base !== '' ? [base] : [])]
  const r = await git(args)
  if (r.exitCode !== 0) throw new Error(r.stderr.trim() || 'git worktree add failed')
}
