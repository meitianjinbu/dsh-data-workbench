/** Host composition entry. The deployment owns enterprise identity and policy inputs. */
import type { Context } from '@deepseek-ai/cordis'
import { createSqliteReviewGateway, type GatewayOptions, type SqliteReviewGateway } from './sqlite-gateway.mjs'
import { createDataOSAuthority } from './dataos-authority.ts'
import DataOSRemote from './dataos-remote.ts'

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
  ctx.provide('dataosAuthority', authority)
  ctx.plugin(DataOSRemote)
}
