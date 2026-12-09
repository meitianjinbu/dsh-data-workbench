/** Keyless shipped-profile Loader smoke, distinct from in-process Cordis unit tests. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'

const driver = fileURLToPath(new URL('./fixtures/workbench-requirements-driver.ts', import.meta.url))
const basePatch = fileURLToPath(new URL('./headless/tests/fixtures/cli.patch.yml', import.meta.url))
const subjectPlugin = fileURLToPath(new URL('../../../../workbench/requirements/src/plugin.ts', import.meta.url))
const tsconfig = fileURLToPath(new URL('../../../../tsconfig.json', import.meta.url))

describe('Workbench on shipped DSH profile', () => {
  it('loads the native plugin through the real headless Loader and rejects empty plans', async () => {
    const overlayDir = await mkdtemp(join(tmpdir(), 'workbench-profile-config-'))
    try {
      const subjectPatch = join(overlayDir, 'workbench.patch.yml')
      await writeFile(subjectPatch, JSON.stringify([
        { insert: [{ id: 'workbench-requirement-diagnostics', name: subjectPlugin }] },
      ]))
      const { stdout } = await runLoaderSmoke({
        label: 'workbench-profile',
        tempDirPrefix: 'workbench-profile-run-',
        binScript: driver,
        libBinScript: driver,
        binArgs: [basePatch, subjectPatch],
        configPath: subjectPatch,
        tsconfigPath: tsconfig,
        mode: 'src',
        sourceImport: 'tsx/esm',
        processTimeoutMs: 90_000,
        env: { DSH_TELEMETRY_DISABLED: '1' },
      })
      const line = stdout.split('\n').find(value => value.startsWith('WORKBENCH_PROFILE_PROBE '))
      expect(line).toBeDefined()
      const evidence = JSON.parse(line!.slice('WORKBENCH_PROFILE_PROBE '.length)) as {
        loaderActive: boolean
        toolRegistered: boolean
        output: { errors: string[]; canCommit: boolean }
      }
      expect(evidence.loaderActive).toBe(true)
      expect(evidence.toolRegistered).toBe(true)
      expect(evidence.output).toMatchObject({ errors: ['EMPTY_PLAN'], canCommit: false })
    } finally {
      await rm(overlayDir, { recursive: true, force: true })
    }
  }, 110_000)
})
