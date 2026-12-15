import type { PortRequest } from '../types.ts'
const prefix = 'dsh-resource://dataos-port/'
const segment = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const hash = /^[0-9a-f]{64}$/
export function parsePortAddress(address: string): PortRequest | undefined {
  if (!address.startsWith(prefix)) return undefined
  const parts = address.slice(prefix.length).split('/')
  if (parts.length !== 7) return undefined
  const [demandId, domainId, id, version, contentHash, portId, releaseHash] = parts
  if (demandId === undefined || domainId === undefined || id === undefined || version === undefined ||
      contentHash === undefined || portId === undefined || releaseHash === undefined) return undefined
  if (![demandId, domainId, id, version, portId].every(value => segment.test(value)) ||
      !hash.test(contentHash) || !hash.test(releaseHash)) return undefined
  return { demandId, portId, releaseHash, productRef: { kind: 'DataProduct', domainId, id, version, contentHash } }
}
