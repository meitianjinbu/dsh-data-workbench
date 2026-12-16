import { useEffect, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@deepseek-ai/dsh-client-resources/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { CandidateRequest, CandidateResult, PortRequest, CandidateRevisionResult, SaveCandidateRequest, SaveCandidateResult, CandidateRecoveryRequest, CandidateRecoveryResult } from '../types.ts'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { parsePortAddress } from './address.ts'
import { portProvider } from './provider.ts'
import { decodePortView, type PortView } from './contract-view.ts'
import { resolveFieldNavigation, type FieldNavigationParams } from './edit-history.ts'
import { ContractWorkspace } from './ContractWorkspace.tsx'

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightResourceParamsMap {
    'dataos-port': FieldNavigationParams
  }
}

const id = '@deepseek-ai/dsh-dataos/published-port'
export const inject = ['resources', 'remote', 'remote.dataos', 'slots', 'sidebarRightTabs']

type Recover = (request: CandidateRecoveryRequest, signal: AbortSignal) => Promise<CandidateRecoveryResult>
type Revision = (port: PortRequest, signal: AbortSignal) => Promise<CandidateRevisionResult>
type Save = (request: SaveCandidateRequest, signal: AbortSignal) => Promise<SaveCandidateResult>
type Validate = (request: CandidateRequest, signal: AbortSignal) => Promise<CandidateResult>
function PortBody({ useTabInfo, useResource, validate, revision, save, recover }: PropsRuntime<'sidebar.right.pane.tab'> & { validate: Validate; revision: Revision; save: Save; recover: Recover }) {
  const { tab } = useTabInfo()
  const state = useResource<'dataos-port'>(tab.contentId)
  const frame = state.status === 'live' && state.value?.status === 'available' ? state.value : undefined
  const address = tab.contentId
  const [verified, setVerified] = useState<{ address: string; frame: Extract<import('../types.ts').PortFrame, {status: 'available'}>; view: PortView | undefined }>()
  useEffect(() => {
    let active = true
    const request = parsePortAddress(address)
    setVerified(undefined)
    if (frame && request) {
      const json = frame.viewJson
      void decodePortView(json, request).then(view => {
        if (active) setVerified({ address, frame, view })
      })
    }
    return () => { active = false }
  }, [address, frame])
  if (!frame) return <p role="status">{state.status === 'loading' ? '正在读取授权资源…' : '资源不可用'}</p>
  if (!verified || verified.address !== address || verified.frame !== frame) return <p role="status">正在验证契约版本…</p>
  if (!verified.view) return <p role="alert">资源完整性验证失败</p>
  const port = parsePortAddress(address)
  if (!port) return <p role="alert">资源地址不可用</p>
  const view = verified.view
  const navigationField = resolveFieldNavigation(tab.navigation.params, view.contractRef.contentHash, view.contract)
  return <ContractWorkspace {...(navigationField === undefined ? {} : { navigationField })} navigationRevision={tab.navigation.revision} key={address + ':' + verified.view.contractRef.contentHash} view={view} port={port} revision={signal => revision(port, signal)} save={save} recover={(id, signal) => recover({ port, id, baseHash: view.contractRef.contentHash }, signal)} validate={(documentJson, signal) => validate({ port, baseHash: view.contractRef.contentHash, documentJson }, signal)} />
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
  const validate: Validate = async (request, signal) => {
    const result = await ctx.remote.dataos.validateCandidate(request, signal)
    return result.ok ? result.value : { status: 'unavailable', authorized: false }
  }
  const revision: Revision = async (request, signal) => {
    const result = await ctx.remote.dataos.candidateRevision(request, signal)
    return result.ok ? result.value : { status: 'unavailable' }
  }
  const save: Save = async (request, signal) => {
    const result = await ctx.remote.dataos.saveCandidate(request, signal)
    return result.ok ? result.value : { status: 'unavailable', authorized: false }
  }
  const recover: Recover = async (request, signal) => {
    const result = await ctx.remote.dataos.recoverCandidate(request, signal)
    return result.ok ? result.value : { status: 'unavailable' }
  }
  function Body(props: PropsRuntime<'sidebar.right.pane.tab'>) { return <PortBody {...props} validate={validate} revision={revision} save={save} recover={recover} /> }
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab', key: id,
  }, Body)), 'dataos: native port body')
}
