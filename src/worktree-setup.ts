/**
 * What a new worktree needs before it is any use, and what an old one needs
 * before it goes: the repo says so, in files it commits, so the whole team gets
 * the same worktrees.
 *
 * - `refiner.toml`, `[worktree]`: `setup` runs in a worktree refiner has just
 *   created, `archive` in one it is about to remove. Its presence also gives
 *   every worktree a port of its own.
 * - `.worktreeinclude`: gitignore patterns for files git ignores but a worktree
 *   needs (`.env`), copied from the main worktree into a new one. The same file
 *   Claude Code and Conductor read.
 *
 * Ports: each worktree gets a block of PORT_SPAN ports, `REFINER_PORT` being
 * the first, kept in the repo's common git dir so they stay put across runs and
 * worktrees never share one. A dev server started with `--port $REFINER_PORT`
 * in two worktrees then runs both at once.
 */

import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { childEnv } from './child-env.ts'

export const PORT_SPAN = 10
const DEFAULT_PORT_BASE = 41000

export interface WorktreeScripts {
  setup: string
  archive: string
}

/** `[worktree]` of the repo's `refiner.toml`, or null when it has none. */
export function loadWorktreeScripts(root: string): WorktreeScripts | null {
  let parsed: unknown
  try {
    parsed = Bun.TOML.parse(readFileSync(join(root, 'refiner.toml'), 'utf8'))
  } catch {
    return null
  }
  const table = (parsed as Record<string, unknown> | null)?.['worktree']
  if (typeof table !== 'object' || table === null) return null
  const t = table as Record<string, unknown>
  const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
  return { setup: str(t['setup']), archive: str(t['archive']) }
}

function gitSync(args: string[], cwd: string, input?: string): { out: string; ok: boolean } {
  const r = spawnSync('git', args, { cwd, input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return { out: r.stdout ?? '', ok: r.status === 0 }
}

const commonDirs = new Map<string, string>()

/** The repo's common git dir (shared by all its worktrees), absolute; '' outside git. */
export function commonGitDir(cwd: string): string {
  const known = commonDirs.get(cwd)
  if (known !== undefined) return known
  const r = gitSync(['rev-parse', '--git-common-dir'], cwd)
  const dir = r.out.trim()
  const common = !r.ok || dir === '' ? '' : isAbsolute(dir) ? dir : resolve(cwd, dir)
  if (common !== '') commonDirs.set(cwd, common)
  return common
}

/** The main worktree's path: the one the common git dir belongs to. */
export function mainWorktreePath(cwd: string): string {
  const common = commonGitDir(cwd)
  return common !== '' && basename(common) === '.git' ? dirname(common) : cwd
}

/**
 * copyIncluded copies, from `from` into `to`, the files `.worktreeinclude`
 * names that git ignores there, keeping their paths. A file the new worktree
 * already has is left alone. Returns what it copied.
 */
export function copyIncluded(from: string, to: string): string[] {
  const include = join(from, '.worktreeinclude')
  if (!existsSync(include)) return []
  const matched = gitSync(['ls-files', '--others', '--ignored', `--exclude-from=${include}`], from)
  if (!matched.ok || matched.out.trim() === '') return []
  const ignored = gitSync(['check-ignore', '--stdin'], from, matched.out)
  const copied: string[] = []
  for (const rel of ignored.out.split('\n')) {
    if (rel === '' || existsSync(join(to, rel))) continue
    try {
      mkdirSync(dirname(join(to, rel)), { recursive: true })
      copyFileSync(join(from, rel), join(to, rel))
      copied.push(rel)
    } catch {
      // A file that vanished or can't be read is one the worktree goes without.
    }
  }
  return copied
}

function portsFile(common: string): string {
  return join(common, 'refiner', 'ports.json')
}

function readPorts(common: string): Record<string, number> {
  try {
    const data = JSON.parse(readFileSync(portsFile(common), 'utf8')) as unknown
    if (typeof data !== 'object' || data === null) return {}
    return Object.fromEntries(
      Object.entries(data as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number'),
    )
  } catch {
    return {}
  }
}

function writePorts(common: string, ports: Record<string, number>): void {
  const file = portsFile(common)
  try {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(ports, null, 2) + '\n')
    renameSync(tmp, file)
  } catch {
    // Unwritable: the port still holds for this run.
  }
}

function portBase(): number {
  const n = Number(process.env['REFINER_PORT_BASE'])
  return Number.isInteger(n) && n > 0 && n < 65536 - PORT_SPAN ? n : DEFAULT_PORT_BASE
}

/** The worktree's port, given it on first ask: the lowest block no other worktree holds. */
export function portFor(path: string): number {
  const common = commonGitDir(path)
  if (common === '') return 0
  const ports = readPorts(common)
  const held = ports[path]
  if (held !== undefined) return held
  const taken = new Set(Object.values(ports))
  let port = portBase()
  while (taken.has(port)) port += PORT_SPAN
  ports[path] = port
  writePorts(common, ports)
  return port
}

/** The port a worktree holds, without giving it one; 0 when it has none. */
export function heldPort(path: string): number {
  const common = commonGitDir(path)
  return common === '' ? 0 : (readPorts(common)[path] ?? 0)
}

/** Frees the port of a removed worktree. `cwd` is anywhere in the repo. */
export function releasePort(cwd: string, path: string): void {
  const common = commonGitDir(cwd)
  if (common === '') return
  const ports = readPorts(common)
  if (!(path in ports)) return
  delete ports[path]
  writePorts(common, ports)
}

/**
 * What a worktree's processes are told about it — its scripts, its Claude, the
 * `a` window. Empty when the repo has no `[worktree]`: no port nobody asked for.
 */
export function worktreeEnv(path: string): Record<string, string> {
  if (!loadWorktreeScripts(path)) return {}
  return {
    REFINER_ROOT_PATH: mainWorktreePath(path),
    REFINER_WORKTREE_PATH: path,
    REFINER_WORKTREE_NAME: basename(path),
    REFINER_PORT: String(portFor(path)),
  }
}

/** Where a worktree's setup and archive write what they print. */
export function scriptLog(path: string): string {
  const common = commonGitDir(path) || join(path, '.git')
  return join(common, 'refiner', 'logs', `${basename(path)}.log`)
}

/**
 * runScript runs `cmd` with sh in `cwd`, appending its output to `log`.
 * Resolves to its exit code (-1 when it could not start).
 */
export async function runScript(cmd: string, cwd: string, env: Record<string, string>, log: string): Promise<number> {
  try {
    mkdirSync(dirname(log), { recursive: true })
    const proc = Bun.spawn(['sh', '-c', cmd], {
      cwd,
      env: childEnv(env),
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    const stamp = new Date().toISOString()
    let prev = ''
    try {
      prev = readFileSync(log, 'utf8')
    } catch {}
    writeFileSync(log, `${prev}--- ${stamp} $ ${cmd}\n${out}${err}--- exit ${code}\n`)
    return code
  } catch {
    return -1
  }
}
