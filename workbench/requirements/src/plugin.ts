/** Native Cordis diagnostics; explicitly opted-in headless fixture composition. */
import type { Context } from '@deepseek-ai/cordis'
import { isAbsolute } from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { inspectPlan } from './domain.mjs'

export const name = 'data-workbench-requirement-diagnostics'
export const inject = ['tools']

interface LocalConfig {
  mode?: 'LOCAL_FIXTURE'
  databasePath?: string
}
interface LocalFixtureService {
  readonly mode: 'LOCAL_FIXTURE'
  submit(request: unknown): Promise<unknown>
}
declare module '@deepseek-ai/cordis' {
  interface Context {
    workbenchLocal: LocalFixtureService
  }
}

/** Mount only diagnostics by default. Local fixture is a trusted single-user
 * headless composition, never a production identity provider or public API. */
export async function apply(ctx: Context, config: LocalConfig = {}): Promise<void> {
  if (config.mode !== undefined) {
    const profile = ctx.get('profileContext') as {name?: string} | undefined
    if (config.mode !== 'LOCAL_FIXTURE' || profile?.name !== 'headless'
      || typeof config.databasePath !== 'string' || !isAbsolute(config.databasePath)) {
      throw new Error('INVALID_LOCAL_FIXTURE_COMPOSITION')
    }
    const { createSqliteReviewGateway } = await import('./sqlite-gateway.mjs')
    const { createRequirementAnalysisPlugin } = await import('./analysis-tool.ts')
    const principal = Object.freeze({
      tenantId: 'local-fixture', actorId: 'local-business', roles: Object.freeze(['BUSINESS']), projectIds: Object.freeze(['local-project']),
    })
    // The gateway accepts only this private in-process host capability.
    // No model argument or service request can supply a principal.
    const hostCapability = Object.freeze({})
    const gateway = createSqliteReviewGateway({
      path: config.databasePath,
      authenticate: (context: unknown) => context === hostCapability ? principal : null,
    })
    ctx.effect(() => () => gateway.close(), 'workbench.localFixture.close')
    await ctx.plugin(createRequirementAnalysisPlugin({
      connector: {
        async search({ signal }) {
          signal?.throwIfAborted()
          // No enterprise connector is configured. Never manufacture evidence.
          return []
        },
      },
      resolvePrincipal: () => principal,
      async loadDemandState(actor,demandId,signal){
        signal.throwIfAborted()
        if(actor.tenantId!==principal.tenantId||actor.actorId!==principal.actorId)throw Error('FORBIDDEN')
        const demand=await gateway.loadDemandState(hostCapability,{demandId})
        signal.throwIfAborted()
        return demand
      },
      async loadInitialIntake(actor, demandId, signal) {
        signal.throwIfAborted()
        if (actor.tenantId !== principal.tenantId || actor.actorId !== principal.actorId
          || actor.roles.length !== 1 || actor.roles[0] !== 'BUSINESS') {
          throw new Error('FORBIDDEN')
        }
        const intake = await gateway.getInitialIntake(hostCapability, { demandId })
        signal.throwIfAborted()
        return intake
      },
    }))
    ctx.provide('workbenchLocal', Object.freeze({
      mode: 'LOCAL_FIXTURE' as const,
      submit: (request: unknown) => gateway.submitDemand(hostCapability, request),
    }))
  }

  ctx.tools.register(defineTool({
    name: 'requirement_plan_diagnostics',
    description: 'Inspect a multi-form requirement delivery proposal. Local diagnostics only; NOT an authorization, Agreement baseline or acceptance decision.',
    parameters: {
      planJson: {
        type: 'string',
        required: true,
        description: 'JSON with components, consumptionIds, gapIds and obligationIds; do not include secrets or raw enterprise data.'
      }
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }]
    },
    isConcurrencySafe: () => true,
    async execute({ planJson }) {
      if (Buffer.byteLength(planJson, 'utf8') > 131072) {
        return JSON.stringify({
          kind: 'NON_AUTHORITATIVE_DIAGNOSTIC',
          errors: ['INPUT_TOO_LARGE'],
          workPackages: [],
          planConsistent: false,
          canCommit: false
        })
      }
      try {
        return JSON.stringify(inspectPlan(JSON.parse(planJson)))
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
        return JSON.stringify({
          kind: 'NON_AUTHORITATIVE_DIAGNOSTIC',
          errors: ['INVALID_JSON'],
          workPackages: [],
          planConsistent: false,
          canCommit: false
        })
      }
    }
  }))
}
