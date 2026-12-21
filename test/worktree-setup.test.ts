/**
 * What the repo asks of its worktrees: refiner.toml's `[worktree]` scripts,
 * `.worktreeinclude`, and a port block per worktree. Against real repos, as
 * every answer here comes from git.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PORT_SPAN,
  copyIncluded,
  heldPort,
  loadWorktreeScripts,
  mainWorktreePath,
  portFor,
  releasePort,
  runScript,
  worktreeEnv,
} from '../src/worktree-setup.ts'

let base = ''
let dir = ''

async function git(args: string[], at = dir): Promise<string> {
  const p = Bun.spawn(['git', ...args], { cwd: at, stdout: 'pipe', stderr: 'pipe' })
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited])
  if (code !== 0) throw new Error(`git ${args.join(' ')}: ${err}`)
  return out
}

beforeEach(async () => {
  base = realpathSync(await mkdtemp(join(tmpdir(), 'refiner-setup-')))
  dir = join(base, 'repo')
  await Bun.$`git init -q -b master ${dir}`.quiet()
  await git(['config', 'user.email', 't@t'])
  await git(['config', 'user.name', 'Test'])
  await git(['config', 'commit.gpgsign', 'false'])
  writeFileSync(join(dir, '.gitignore'), '.env*\nnode_modules/\nsecret/\n')
  writeFileSync(join(dir, 'a.txt'), 'a\n')
  await git(['add', '-A'])
  await git(['commit', '-qm', 'base'])
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

async function worktree(name: string): Promise<string> {
  const path = join(base, name)
  await git(['worktree', 'add', '-q', '-b', name, path])
  return path
}

test('loadWorktreeScripts reads [worktree], and is null without it', () => {
  expect(loadWorktreeScripts(dir)).toBeNull()
  writeFileSync(join(dir, 'refiner.toml'), '[other]\nx = 1\n')
  expect(loadWorktreeScripts(dir)).toBeNull()
  writeFileSync(join(dir, 'refiner.toml'), '[worktree]\nsetup = " bun install "\n')
  expect(loadWorktreeScripts(dir)).toEqual({ setup: 'bun install', archive: '' })
  writeFileSync(join(dir, 'refiner.toml'), 'not toml [')
  expect(loadWorktreeScripts(dir)).toBeNull()
})

test('copyIncluded copies the ignored files .worktreeinclude names, and nothing else', async () => {
  const wt = await worktree('feat')
  writeFileSync(join(dir, '.worktreeinclude'), '.env\n.env.local\nsecret/\na.txt\n')
  writeFileSync(join(dir, '.env'), 'PORT=1\n')
  writeFileSync(join(dir, '.env.local'), 'X=1\n')
  writeFileSync(join(dir, '.env.example'), 'not named\n')
  mkdirSync(join(dir, 'secret'))
  writeFileSync(join(dir, 'secret/key'), 'k\n')
  mkdirSync(join(dir, 'node_modules'))
  writeFileSync(join(dir, 'node_modules/x.js'), '\n')
  // Already there: left alone.
  writeFileSync(join(wt, '.env.local'), 'MINE=1\n')

  expect(copyIncluded(dir, wt).sort()).toEqual(['.env', 'secret/key'])
  expect(readFileSync(join(wt, '.env'), 'utf8')).toBe('PORT=1\n')
  expect(readFileSync(join(wt, '.env.local'), 'utf8')).toBe('MINE=1\n')
  expect(existsSync(join(wt, '.env.example'))).toBe(false)
  expect(existsSync(join(wt, 'node_modules'))).toBe(false)
})

test('copyIncluded does nothing without .worktreeinclude', async () => {
  const wt = await worktree('feat')
  writeFileSync(join(dir, '.env'), 'PORT=1\n')
  expect(copyIncluded(dir, wt)).toEqual([])
})

test('each worktree gets its own port block, kept across asks and freed on removal', async () => {
  const a = await worktree('a')
  const b = await worktree('b')
  const pa = portFor(a)
  const pb = portFor(b)
  expect(pb - pa).toBe(PORT_SPAN)
  expect(portFor(a)).toBe(pa)
  expect(heldPort(dir)).toBe(0)
  releasePort(dir, a)
  expect(heldPort(a)).toBe(0)
  // The freed block is the next one given.
  const c = await worktree('c')
  expect(portFor(c)).toBe(pa)
  expect(portFor(b)).toBe(pb)
})

test('worktreeEnv: nothing without [worktree]; with it, where the worktree is and its port', async () => {
  const wt = await worktree('feat')
  expect(worktreeEnv(wt)).toEqual({})
  writeFileSync(join(wt, 'refiner.toml'), '[worktree]\n')
  const env = worktreeEnv(wt)
  expect(env).toEqual({
    REFINER_ROOT_PATH: dir,
    REFINER_WORKTREE_PATH: wt,
    REFINER_WORKTREE_NAME: 'feat',
    REFINER_PORT: String(heldPort(wt)),
  })
  expect(mainWorktreePath(wt)).toBe(dir)
})

test('runScript runs in the worktree with its env, and logs what it printed', async () => {
  const log = join(base, 'logs/x.log')
  expect(await runScript('echo "$REFINER_PORT" > port.txt; echo hi; exit 3', dir, { REFINER_PORT: '41000' }, log)).toBe(3)
  expect(readFileSync(join(dir, 'port.txt'), 'utf8')).toBe('41000\n')
  const text = readFileSync(log, 'utf8')
  expect(text).toContain('hi\n')
  expect(text).toContain('--- exit 3')
})
