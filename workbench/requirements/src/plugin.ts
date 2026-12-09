/** Optional native Cordis diagnostic tool; no external permissions or mutation. */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { inspectPlan } from './domain.mjs'

export const name = 'data-workbench-requirement-diagnostics'
export const inject = ['tools']

/** Register the V1.1 read-only planning diagnostic on the existing DSH registry. */
export function apply(ctx: Context): void {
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
