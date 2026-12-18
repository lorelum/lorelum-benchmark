import { existsSync } from "node:fs";
import { join } from "node:path";

export type DevToolingCommand = "typecheck" | "lint" | "fmt" | "fmt:check";

export const ACTIVE_TOOLING_TARGETS = ["scripts", "src/benchmark/autonomous-pack"] as const;

export type CommandSpec = {
  command: string;
  args: string[];
};

const VALID_COMMANDS = new Set<DevToolingCommand>(["typecheck", "lint", "fmt", "fmt:check"]);

export function isDevToolingCommand(value: string): value is DevToolingCommand {
  return VALID_COMMANDS.has(value as DevToolingCommand);
}

export function resolveBinPath(
  rootDir: string,
  nodeModulesSubdir: string,
  binaryName: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const binDir = join(rootDir, nodeModulesSubdir, ".bin");
  if (platform === "win32") {
    const exePath = join(binDir, `${binaryName}.exe`);
    if (existsSync(exePath)) return exePath;
    const cmdPath = join(binDir, `${binaryName}.cmd`);
    if (existsSync(cmdPath)) return cmdPath;
  }
  return join(binDir, binaryName);
}

export function assertToolingInstalled(rootDir: string, command: DevToolingCommand): void {
  const requiredPaths =
    command === "typecheck"
      ? [join(rootDir, "tooling", "node_modules", "@types", "bun", "package.json")]
      : [
          join(
            rootDir,
            "tooling",
            "node_modules",
            command === "lint" ? "oxlint" : "oxfmt",
            "package.json",
          ),
        ];

  for (const requiredPath of requiredPaths) {
    if (!existsSync(requiredPath)) {
      throw new Error(
        `Dev tooling dependencies are missing (${requiredPath}). Run "bun run tooling:install" first.`,
      );
    }
  }
}

export function buildDevToolingCommand(
  rootDir: string,
  command: DevToolingCommand,
  extraArgs: readonly string[] = [],
  platform: NodeJS.Platform = process.platform,
): CommandSpec {
  assertToolingInstalled(rootDir, command);

  if (command === "typecheck") {
    const tscPath = resolveBinPath(rootDir, "node_modules", "tsc", platform);
    if (!existsSync(tscPath)) {
      throw new Error(
        `TypeScript compiler binary not found (${tscPath}). Run "bun install --frozen-lockfile" first.`,
      );
    }
    return {
      command: tscPath,
      args: ["--project", join(rootDir, "tsconfig.json"), "--noEmit", ...extraArgs],
    };
  }

  const hasPositionalTargets = extraArgs.some((arg) => !arg.startsWith("-"));
  const resolvedTargets = hasPositionalTargets ? [] : [...ACTIVE_TOOLING_TARGETS];

  if (command === "lint") {
    return {
      command: resolveBinPath(rootDir, join("tooling", "node_modules"), "oxlint", platform),
      args: ["--config", join(rootDir, ".oxlintrc.json"), ...extraArgs, ...resolvedTargets],
    };
  }

  const oxfmtArgs = ["--config", join(rootDir, ".oxfmtrc.json")];
  if (command === "fmt:check") oxfmtArgs.push("--check");
  else oxfmtArgs.push("--write");

  return {
    command: resolveBinPath(rootDir, join("tooling", "node_modules"), "oxfmt", platform),
    args: [...oxfmtArgs, ...extraArgs, ...resolvedTargets],
  };
}

function main(): void {
  const [commandArg, ...extraArgs] = Bun.argv.slice(2);
  if (!commandArg || !isDevToolingCommand(commandArg)) {
    console.error(
      "Usage: bun run scripts/run-dev-tooling.ts <typecheck|lint|fmt|fmt:check> [args...]",
    );
    process.exit(2);
  }

  const rootDir = process.cwd();
  let spec: CommandSpec;
  try {
    spec = buildDevToolingCommand(rootDir, commandArg, extraArgs);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const result = Bun.spawnSync([spec.command, ...spec.args], {
    cwd: rootDir,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  process.exit(result.exitCode);
}

if (import.meta.main) main();
