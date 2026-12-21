/**
 * What refiner sets for itself stays with it: a child that inherits
 * OTUI_ASSET_ROOT resolves its own OpenTUI's assets in refiner's directory.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BoxRenderable } from '@opentui/core'
import { createTestRenderer } from '@opentui/core/testing'
import { App } from '../src/app.ts'
import { childEnv, setOwnEnv } from '../src/child-env.ts'
import { EmbeddedClaude } from '../src/claude-host.ts'
import { Store } from '../src/comments.ts'
import { Mode } from '../src/git.ts'
import { configureAssetRoot } from '../src/syntax.ts'
import { runScript } from '../src/worktree-setup.ts'

const KEY = 'OTUI_ASSET_ROOT'
let before: string | undefined
let dir = ''

beforeEach(() => {
  before = process.env[KEY]
  dir = mkdtempSync(join(tmpdir(), 'refiner-env-'))
})

afterEach(() => {
  if (before === undefined) delete process.env[KEY]
  else process.env[KEY] = before
  rmSync(dir, { recursive: true, force: true })
})

test('the asset root refiner configures reaches no child', async () => {
  delete process.env[KEY]
  configureAssetRoot()
  expect(process.env[KEY]).toBeTruthy()
  expect(KEY in childEnv()).toBe(false)

  const log = join(dir, 'x.log')
  expect(await runScript('echo "[${OTUI_ASSET_ROOT-unset}] [$MINE]"', dir, { MINE: 'yes' }, log)).toBe(0)
  expect(readFileSync(log, 'utf8')).toContain('[unset] [yes]')
})

test('nor the Claude pane', async () => {
  delete process.env[KEY]
  configureAssetRoot()
  const out = join(dir, 'env')
  const stub = join(dir, 'claude-stub')
  writeFileSync(stub, `#!/bin/sh\necho "[\${OTUI_ASSET_ROOT-unset}] [$TERM]" > ${out}\n`)
  chmodSync(stub, 0o755)
  const { renderer } = await createTestRenderer({ width: 80, height: 24 })
  const override = process.env['REFINER_CLAUDE']
  process.env['REFINER_CLAUDE'] = stub
  try {
    const app = new App({ mode: Mode.Uncommitted, target: '' }, new Store())
    app.root = dir
    const box = new BoxRenderable(renderer, {})
    renderer.root.add(box)
    const host = new EmbeddedClaude(app, renderer, box)
    host.start(dir)
    for (let i = 0; i < 100 && host.has(dir); i++) await Bun.sleep(20)
    expect(readFileSync(out, 'utf8')).toBe('[unset] [xterm-256color]\n')
  } finally {
    if (override === undefined) delete process.env['REFINER_CLAUDE']
    else process.env['REFINER_CLAUDE'] = override
    renderer.destroy()
  }
})

test('one the user exported goes through', () => {
  process.env[KEY] = '/theirs'
  configureAssetRoot()
  expect(childEnv()[KEY]).toBe('/theirs')
})

test('the rest of the environment is untouched, and extras win', () => {
  setOwnEnv(KEY, '/ours')
  expect(childEnv()['PATH']).toBe(process.env['PATH'])
  expect(childEnv({ [KEY]: '/asked' })[KEY]).toBe('/asked')
})
