import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@deepseek-ai/dsh-client-resources/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { parsePortAddress } from './address.ts'
import { portProvider } from './provider.ts'

const id = '@deepseek-ai/dsh-dataos/published-port'
export const inject = ['resources', 'remote', 'remote.dataos', 'slots', 'sidebarRightTabs']

function PortBody({ useTabInfo, useResource }: PropsRuntime<'sidebar.right.pane.tab'>) {
  const { tab } = useTabInfo()
  const state = useResource<'dataos-port'>(tab.contentId)
  if (state.status !== 'live' || state.value?.status !== 'available') {
    return <p role="status">{state.status === 'loading' ? 'Loading authorized metadata…' : 'Resource unavailable / 资源不可用'}</p>
  }
  // First native workspace seat. The professional editor replaces this read-only
  // projection in CP03; it must not show any cached frame on revocation.
  return <section aria-label="Published port metadata" style={{ overflow: 'auto', padding: 12 }}>
    <h2>Published port / 已发布端口</h2>
    <p>Metadata only · no data access granted</p>
    <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{state.value.viewJson}</pre>
  </section>
}
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.resources.register(portProvider(ctx.remote.dataos)), 'dataos: native port provider')
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id, kind: 'dataos-published-port', patterns: ['dsh-resource://dataos-port/**'],
    canOpen: address => parsePortAddress(address) !== undefined,
    title: address => {
      const request = parsePortAddress(address)
      return request ? request.productRef.id + ' / ' + request.portId : 'DataOS'
    },
  }), 'dataos: native port tab')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab', key: id,
  }, PortBody)), 'dataos: native port body')
}
