// Minimal ambient Node.js declarations so tsc --noEmit passes without external @types/node.
declare namespace NodeJS {
  type Platform = 'aix' | 'android' | 'darwin' | 'freebsd' | 'haiku' | 'linux' | 'openbsd' | 'sunos' | 'win32' | 'cygwin' | 'netbsd'
  interface ProcessEnv {
    [key: string]: string | undefined
  }
  interface Process {
    readonly platform: Platform
    readonly env: ProcessEnv
  }
}

declare const process: NodeJS.Process

declare class Buffer extends Uint8Array {
  static from(input: string, encoding?: string): Buffer
  static from(input: Uint8Array): Buffer
  toString(encoding?: string): string
}

declare module 'node:os' {
  export function homedir(): string
  export function tmpdir(): string
  export function userInfo(): { username: string }
}

declare module 'node:path' {
  export function join(...paths: string[]): string
  export function resolve(...paths: string[]): string
  export function dirname(p: string): string
  export function basename(p: string): string
  export const delimiter: string
}

declare module 'node:fs' {
  export interface Dirent {
    name: string
    isDirectory(): boolean
    isFile(): boolean
  }
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function readdirSync(path: string, options: { withFileTypes: true }): Dirent[]
  export function readdirSync(path: string): string[]
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function writeFileSync(path: string, data: string | Uint8Array, options?: string | { encoding?: string; mode?: number }): void
  export function statSync(path: string): { size: number; isDirectory(): boolean; isFile(): boolean }
}

declare module 'node:child_process' {
  export interface ExecFileOptions {
    encoding?: string
    timeout?: number
    windowsHide?: boolean
    env?: NodeJS.ProcessEnv
  }
  export interface ExecFileSyncOptions {
    encoding?: string
    timeout?: number
    windowsHide?: boolean
    input?: string
  }
  export interface WritableStreamLike {
    write(chunk: string): boolean
    end(chunk?: string): void
  }
  export interface ChildProcess {
    readonly stdin: WritableStreamLike | null
    kill(signal?: string): boolean
  }
  export type ExecFileCallback = (error: Error | null, stdout: string, stderr: string) => void
  export function execFile(file: string, args: readonly string[], options: ExecFileOptions, callback: ExecFileCallback): ChildProcess
  export function execFileSync(file: string, args: readonly string[], options?: ExecFileSyncOptions): string
}
