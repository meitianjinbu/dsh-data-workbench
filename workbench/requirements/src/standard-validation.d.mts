export interface StandardValidationIssue { instancePath: string; schemaPath: string; keyword: string }
export type StandardValidationResult = { valid: true; errors: StandardValidationIssue[] } | { valid: false; code: string; errors: StandardValidationIssue[] }
export declare function validateStandardInstance(kind: string, instance: unknown): StandardValidationResult
export declare function validateV11Instance(kind: string, instance: unknown): StandardValidationResult
export declare function supportedStandardVersions(): { family: string; version: string; dialect: string }[]
