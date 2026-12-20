/**
 * Which agent reply you have seen, per thread: `.refiner/read.json` beside the
 * threads, `{ "<thread id>": "<id of the last comment you saw>" }`. Kept out of
 * comments.json on purpose — it is one reader's state, not the thread's, and
 * the VSCode extension and the agents share that file.
 *
 * Best effort both ways: an unreadable file reads as nothing seen, and a write
 * that fails only means a reply shows as new again next time.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function pathFor(root: string): string {
  return join(root, '.refiner', 'read.json')
}

export function loadReadMarks(root: string): Map<string, string> {
  try {
    const raw = JSON.parse(readFileSync(pathFor(root), 'utf8')) as unknown
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return new Map()
    return new Map(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string'))
  } catch {
    return new Map()
  }
}

export function saveReadMarks(root: string, marks: Map<string, string>): void {
  const path = pathFor(root)
  try {
    mkdirSync(join(root, '.refiner'), { recursive: true })
    writeFileSync(`${path}.tmp`, JSON.stringify(Object.fromEntries(marks), null, 2) + '\n')
    renameSync(`${path}.tmp`, path)
  } catch {
    // Not fatal: the reply just reads as new again.
  }
}
