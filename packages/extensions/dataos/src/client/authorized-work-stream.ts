import type { RemoteStream, RemoteStreamItem, RemoteStreamOptions } from '@deepseek-ai/dsh-api-gateway/client'
import type { WorkListFrame } from '../types.ts'
import { verifyAssignedWork } from './assigned-work.ts'

type WorkStream = AsyncIterable<Pick<RemoteStreamItem<WorkListFrame>, 'value' | 'signal' | 'accept'>> & Pick<RemoteStream<WorkListFrame>, 'dispose'>
type CreateStream = (options: RemoteStreamOptions<WorkListFrame>) => WorkStream
export type WorkFollower = (signal: AbortSignal, onCarrierLost: () => void) => AsyncIterable<WorkListFrame>

/** Follow authorized snapshots with native DSH carrier recovery. A carrier loss withdraws
 * the current projection immediately; explicit denial and malformed frames are terminal.
 * @param create - native Remote stream factory.
 * @param open - generated Remote for one exact assigned or session scope.
 * @returns a cancellable follower; the caller clears its projection on carrier loss.
 */
export function createAuthorizedWorkFollower(create: CreateStream, open: (signal: AbortSignal) => AsyncIterable<WorkListFrame>): WorkFollower {
  return async function* (signal, onCarrierLost) {
    if (signal.aborted) return
    const stream = create({
      name: 'DataOS authorized work', open,
      ended: () => new Error('Authorized work stream ended'),
      carrierFailed: () => { if (!signal.aborted) onCarrierLost() },
    })
    const cancel = () => { void stream.dispose() }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      if (signal.aborted) return
      for await (const item of stream) {
        if (signal.aborted) return
        if (item.signal.aborted) continue
        const frame = verifyAssignedWork(item.value)
        if (!frame) { yield { status: 'unavailable' }; return }
        item.accept()
        yield frame
      }
    } finally {
      signal.removeEventListener('abort', cancel)
      await stream.dispose()
    }
  }
}
