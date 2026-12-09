/** TypeScript declaration for the keyless Node-testable V1.1 diagnostic module. */
export interface WorkPackagePreview {
  componentId: string
  componentRevision: number
  target: 'DATA' | 'SERVICE' | 'BI' | 'APPLICATION' | 'CONFIGURATION' | 'FULFILLMENT'
  specification: Record<string, string>
  dependencyIds: string[]
}
export interface PlanInspection {
  kind: 'NON_AUTHORITATIVE_DIAGNOSTIC'
  errors: string[]
  workPackages: WorkPackagePreview[]
  planConsistent: boolean
  canCommit: false
}
export declare const transitions: Record<'Demand' | 'Issue', Record<string, readonly string[]>>
export declare const requiredFields: Record<string, readonly string[]>
export declare function mayTransition(kind: 'Demand' | 'Issue', current: string, next: string): boolean
export declare function inspectPlan(input: unknown): PlanInspection
export declare function consumptionAccepted(componentVerdicts: readonly string[], consumptionVerdicts: readonly string[]): boolean
