// Bun 1.4.4 exposes Bun.cwd at runtime, omitted from @types/bun@1.4.4.
declare module "bun" {
  export const cwd: string;
}

export {};
