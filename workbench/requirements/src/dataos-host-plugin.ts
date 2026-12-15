/** Host composition entry. The deployment owns enterprise identity and policy inputs. */
import type { Context } from '@deepseek-ai/cordis'
import { createSqliteReviewGateway, type GatewayOptions, type SqliteReviewGateway } from './sqlite-gateway.mjs'
import { createDataOSAuthority, type DataOSAuthority } from './dataos-authority.ts'
import { validatePortCandidate } from './dataos-candidate.ts'
import { readPortFrame } from './dataos-port-reader.ts'
import DataOSRemote from './dataos-remote.ts'

declare module '@deepseek-ai/cordis' {
  interface Context { dataosHostAuthority: DataOSAuthority }
}

export const name = 'dataos-host'
export const inject = ['typert']

/** Programmatic configuration only; policy callbacks are trusted Host code. */
export type HostOptions = Omit<GatewayOptions, 'authenticate'> & {
  readonly authorizeProductMetadata: NonNullable<GatewayOptions['authorizeProductMetadata']>
}
export function apply(ctx: Context, options: HostOptions): void {
  if (!options || typeof options.authorizeProductMetadata !== 'function' || !options.path) {
    throw Error('DATAOS_HOST_POLICY_REQUIRED')
  }
  let sqlite: SqliteReviewGateway | undefined
  const authority = createDataOSAuthority(authenticate => {
    sqlite = createSqliteReviewGateway({ ...options, authenticate })
    return sqlite
  })
  ctx.effect(() => () => { authority.close(); sqlite?.close() }, 'dataos: host authority lifetime')
  ctx.provide('dataosHostAuthority', authority)
  ctx.provide('dataosAuthority', {
    lease: peer => authority.lease(peer),
    validateCandidate: (context, request, signal) => validatePortCandidate(authority.gateway, context, request, signal),
    readPort: (context, request, signal) => readPortFrame(authority.gateway, context, request, signal),
  })
  ctx.plugin(DataOSRemote)
}
