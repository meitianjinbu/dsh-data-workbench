import { useEffect, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@deepseek-ai/dsh-client-resources/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { parsePortAddress } from './address.ts'
import { portProvider } from './provider.ts'
import { decodePortView, type PortView } from './contract-view.ts'
import { ContractWorkspace } from './ContractWorkspace.tsx'

const id = '@deepseek-ai/dsh-dataos/published-port'
export const inject = ['resources', 'remote', 'remote.dataos', 'slots', 'sidebarRightTabs']

function PortBody({ useTabInfo, useResource }: PropsRuntime<'sidebar.right.pane.tab'>) {
  const { tab } = useTabInfo()
  const state = useResource<'dataos-port'>(tab.contentId)
  const frame = state.status === 'live' && state.value?.status === 'available' ? state.value : undefined
  const address = tab.contentId
  const [verified, setVerified] = useState<{ address: string; json: string; view: PortView | undefined }>()
  useEffect(() => {
    let active = true
    const request = parsePortAddress(address)
    setVerified(undefined)
    if (frame && request) {
      const json = frame.viewJson
      void decodePortView(json, request).then(view => {
        if (active) setVerified({ address, json, view })
      })
    }
    return () => { active = false }
  }, [address, frame])
  if (!frame) return <p role="status">{state.status === 'loading' ? '正在读取授权资源…' : '资源不可用'}</p>
  if (!verified || verified.address !== address || verified.json !== frame.viewJson) return <p role="status">正在验证契约版本…</p>
  if (!verified.view) return <p role="alert">资源完整性验证失败</p>
  return <ContractWorkspace key={address + ':' + verified.view.contractRef.contentHash} view={verified.view} />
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
