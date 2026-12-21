/**
 * Leaves a commented config.toml where refiner reads it, so the settings and the
 * keys are there to edit instead of in a repo the user may have deleted.
 *
 * Only ever creates: a file that exists is somebody's, whatever is in it.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * `created`; `kept` (it was there, `keys` says whether it has any `[keys]`); or
 * `failed`, which the installer reports without stopping: refiner runs the same
 * with no config at all.
 */
export type SeedResult = { kind: 'created' } | { kind: 'kept'; keys: boolean } | { kind: 'failed'; why: string }

export async function seedConfig(path: string, example: string): Promise<SeedResult> {
  try {
    const text = await readFile(example, 'utf8')
    await mkdir(dirname(path), { recursive: true })
    // `wx` and not a check first: it also refuses a dangling dotfiles symlink.
    await writeFile(path, text, { flag: 'wx' })
    return { kind: 'created' }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') return { kind: 'failed', why: (err as Error).message }
  }
  const current = await readFile(path, 'utf8').catch(() => '')
  return { kind: 'kept', keys: /^\s*\[\s*keys\b/m.test(current) }
}
