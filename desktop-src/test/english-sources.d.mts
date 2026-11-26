// Types of english-sources.mjs (the B26/C16 English rule for desktop-src as a TypeScript parse; Node only).
export declare const PT_WORDS: ReadonlySet<string>
export declare function channelNames(): Set<string>
export declare function portugueseWords(text: string): string[]
export declare function literalsOf(fileName: string, code: string): Array<{ line: number; text: string }>
export declare function scanSnippet(fileName: string, code: string, names?: ReadonlySet<string>): string[]
export declare const SOURCES: () => string[]
export declare function scanRepo(): string[]
