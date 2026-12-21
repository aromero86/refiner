/**
 * The environment refiner's children get: ours, minus what we set for ourselves.
 *
 * OpenTUI takes its asset directory from OTUI_ASSET_ROOT, so `configureAssetRoot`
 * (`src/syntax.ts`) has to put it in `process.env` — and every child spawned with
 * `{ ...process.env }` then inherited it. Anything built on OpenTUI run from there
 * (the Claude pane, the `a` window, a worktree's setup) looked for ITS assets in
 * refiner's, and refiner's own test suite failed under a Claude that refiner had
 * opened. A value the user exported themselves is theirs, and still goes through.
 *
 * A `Bun.spawn` WITHOUT `env` needs none of this: Bun hands the child the
 * environment refiner was started with, not the live `process.env`.
 */

const own = new Map<string, string>()

/** Set a variable for this process only: `childEnv` leaves it out. */
export function setOwnEnv(name: string, value: string): void {
  process.env[name] = value
  own.set(name, value)
}

/** `process.env` for a child process, with `extra` on top. */
export function childEnv(extra: Record<string, string> = {}): Record<string, string | undefined> {
  const env = { ...process.env }
  for (const [name, value] of own) if (env[name] === value) delete env[name]
  return { ...env, ...extra }
}
