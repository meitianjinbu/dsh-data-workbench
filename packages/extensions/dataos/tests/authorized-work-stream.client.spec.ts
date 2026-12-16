import { describe, expect, it } from 'vitest'
import type { RemoteStreamOptions } from '@deepseek-ai/dsh-api-gateway/client'
import type { WorkListFrame } from '../src/types.ts'
import { createAuthorizedWorkFollower } from '../src/client/authorized-work-stream.ts'

const frame: WorkListFrame = { status: 'available', hasMore: false, items: [{ demandId: 'd1', projectId: 'p1', sessionId: 's1', title: 'Renewal', status: 'ANALYZING', revision: 2 }] }
const unavailable: WorkListFrame = { status: 'unavailable' }
async function* open() { yield frame }

function fixture(sequence: (options: RemoteStreamOptions<WorkListFrame>, accept: () => void) => AsyncGenerator<{ value: WorkListFrame; signal: AbortSignal; accept(): void }>) {
  let accepted = 0, disposed = 0
  const follow = createAuthorizedWorkFollower(options => ({
    [Symbol.asyncIterator]: () => sequence(options, () => { accepted++ }),
    dispose: async () => { disposed++ },
  }), open)
  return { follow, accepted: () => accepted, disposed: () => disposed }
}

describe('authorized work carrier lifecycle', () => {
  it('withdraws the old projection before accepting the replacement generation', async () => {
    const old = new AbortController(), next = new AbortController()
    const replacement: WorkListFrame = { ...frame, items: [{ ...frame.items[0]!, revision: 3 }] }
    const events: string[] = []
    const f = fixture(async function* (options, accept) {
      yield { value: frame, signal: old.signal, accept }
      options.carrierFailed?.({ name: 'Error', message: 'carrier lost', code: 'gateway/carrier-lost' })
      old.abort()
      yield { value: frame, signal: old.signal, accept }
      yield { value: replacement, signal: next.signal, accept }
    })
    for await (const value of f.follow(new AbortController().signal, () => { events.push('withdraw') })) {
      if (value.status === 'available') events.push('r' + value.items[0]?.revision)
    }
    expect(events).toEqual(['r2', 'withdraw', 'r3'])
    expect(f.accepted()).toBe(2)
    expect(f.disposed()).toBe(1)
  })
  it('treats explicit denial as terminal, never showing a subsequent frame', async () => {
    const signal = new AbortController().signal
    const f = fixture(async function* (_options, accept) {
      yield { value: unavailable, signal, accept }
      yield { value: frame, signal, accept }
    })
    const result: WorkListFrame[] = []
    for await (const value of f.follow(signal, () => {})) result.push(value)
    expect(result).toEqual([unavailable])
    expect(f.accepted()).toBe(0)
    expect(f.disposed()).toBe(1)
  })
  it('rejects malformed snapshots instead of accepting or retrying them', async () => {
    const signal = new AbortController().signal
    const bad: WorkListFrame = { ...frame, items: [frame.items[0]!, frame.items[0]!] }
    const f = fixture(async function* (_options, accept) { yield { value: bad, signal, accept } })
    const result: WorkListFrame[] = []
    for await (const value of f.follow(signal, () => {})) result.push(value)
    expect(result).toEqual([unavailable])
    expect(f.accepted()).toBe(0)
  })
  it('disposes on consumer cancellation without accepting late frames', async () => {
    const controller = new AbortController(), generation = new AbortController()
    const f = fixture(async function* (_options, accept) {
      yield { value: frame, signal: generation.signal, accept }
      yield { value: frame, signal: generation.signal, accept }
    })
    const iterator = f.follow(controller.signal, () => {})[Symbol.asyncIterator]()
    expect((await iterator.next()).value).toEqual(frame)
    controller.abort()
    expect((await iterator.next()).done).toBe(true)
    expect(f.accepted()).toBe(1)
    expect(f.disposed()).toBeGreaterThan(0)
  })
  it('does not start a stream after its caller has already been cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    const f = fixture(async function* (_options, accept) { yield { value: frame, signal: controller.signal, accept } })
    expect((await f.follow(controller.signal, () => {})[Symbol.asyncIterator]().next()).done).toBe(true)
    expect(f.disposed()).toBe(0)
  })
})
