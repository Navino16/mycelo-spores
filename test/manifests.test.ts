import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

const ROOT = join(import.meta.dirname, '..')
const SPORES = join(ROOT, 'spores')

function manifestRange(dir: string): string {
  const raw: unknown = parse(readFileSync(join(SPORES, dir, 'spore.yaml'), 'utf8'))
  const range = (raw as { septum?: unknown }).septum
  if (typeof range !== 'string') throw new Error(`${dir}/spore.yaml declares no septum range`)
  return range
}

function resolvedSeptum(dir: string): string {
  const pkg: unknown = JSON.parse(
    readFileSync(join(SPORES, dir, 'node_modules/@mycelo/septum/package.json'), 'utf8'),
  )
  return (pkg as { version: string }).version
}

interface PackageJson {
  version: string
  dependencies?: Record<string, string>
}

function packageJson(dir: string): PackageJson {
  return JSON.parse(readFileSync(join(SPORES, dir, 'package.json'), 'utf8')) as PackageJson
}

function changelogVersion(dir: string): string | undefined {
  return /^## (\S+)$/m.exec(readFileSync(join(SPORES, dir, 'CHANGELOG.md'), 'utf8'))?.[1]
}

const lockfile = Bun.JSONC.parse(readFileSync(join(ROOT, 'bun.lock'), 'utf8')) as {
  workspaces: Record<string, { version?: string }>
}

const dirs = readdirSync(SPORES, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)

describe('every manifest admits the septum it resolves', () => {
  it.each(dirs)('%s', (dir) => {
    const range = manifestRange(dir)
    const version = resolvedSeptum(dir)
    expect(Bun.semver.satisfies(version, range)).toBe(true)
  })

  // Bun.semver treats an unparseable range as `*`, so a typo would make every assertion
  // above pass vacuously (design §10.1). A caret range rejects 0.0.1; `*` does not.
  it.each(dirs)('%s declares a range that is actually a range', (dir) => {
    expect(Bun.semver.satisfies('0.0.1', manifestRange(dir))).toBe(false)
  })
})

// Two declarations of the same fact that nothing else compares (9.8B campaign S1-S3).
describe('every spore declares the same thing everywhere', () => {
  // The 2026-08-27 ruling: a caret each time, never a wide range such as `>=0.10 <2`.
  it.each(dirs)('%s declares its septum range as a caret', (dir) => {
    expect(manifestRange(dir)).toMatch(/^\^\d+\.\d+$/)
  })

  it.each(dirs)('%s depends on the septum range its manifest declares', (dir) => {
    expect(packageJson(dir).dependencies?.['@mycelo/septum']).toBe(`${manifestRange(dir)}.0`)
  })

  it.each(dirs)('%s has the version its CHANGELOG and the lockfile record', (dir) => {
    const { version } = packageJson(dir)
    expect(changelogVersion(dir)).toBe(version)
    expect(lockfile.workspaces[`spores/${dir}`]?.version).toBe(version)
  })
})
