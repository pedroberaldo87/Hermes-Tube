// Types of dom-scope.mjs (the DOM-scope rule as a TypeScript parse; Node only).
export interface DomHit {
  file: string
  line: number
  rule: string
  text: string
}
export declare const RULE: {
  readonly listener: string
  readonly handler: string
  readonly markup: string
  readonly interval: string
  readonly member: string
  readonly computed: string
  readonly prototype: string
  readonly root: string
  readonly loose: string
  readonly capture: string
}
export declare const ALLOWED: { readonly document: ReadonlySet<string>; readonly window: ReadonlySet<string> }
export declare const FIXTURE_PRELUDE: string
export declare function scanRepoFiles(rels: readonly string[]): DomHit[]
export declare function scanSnippets(snippets: readonly string[]): DomHit[][]
