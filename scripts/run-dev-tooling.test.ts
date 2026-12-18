import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ACTIVE_TOOLING_TARGETS,
  buildDevToolingCommand,
  isDevToolingCommand,
} from "./run-dev-tooling.ts";

const tempDirs: string[] = [];

function createTempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), "lorelum-dev-tooling-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("dev tooling runner", () => {
  test("recognizes only supported subcommands", () => {
    expect(isDevToolingCommand("typecheck")).toBe(true);
    expect(isDevToolingCommand("lint")).toBe(true);
    expect(isDevToolingCommand("fmt")).toBe(true);
    expect(isDevToolingCommand("fmt:check")).toBe(true);
    expect(isDevToolingCommand("unknown")).toBe(false);
  });

  test("fails closed with install hint when tooling dependencies are missing", () => {
    const root = createTempRoot();
    expect(() => buildDevToolingCommand(root, "typecheck")).toThrow("bun run tooling:install");
    expect(() => buildDevToolingCommand(root, "lint")).toThrow("bun run tooling:install");
    expect(() => buildDevToolingCommand(root, "fmt:check")).toThrow("bun run tooling:install");
  });

  test("builds scoped commands without targeting suites or incubator", () => {
    const root = createTempRoot();
    mkdirSync(join(root, "tooling", "node_modules", "@types", "bun"), { recursive: true });
    mkdirSync(join(root, "tooling", "node_modules", "oxlint"), { recursive: true });
    mkdirSync(join(root, "tooling", "node_modules", "oxfmt"), { recursive: true });
    mkdirSync(join(root, "node_modules", ".bin"), { recursive: true });
    writeFileSync(join(root, "tooling", "node_modules", "@types", "bun", "package.json"), "{}");
    writeFileSync(join(root, "tooling", "node_modules", "oxlint", "package.json"), "{}");
    writeFileSync(join(root, "tooling", "node_modules", "oxfmt", "package.json"), "{}");
    writeFileSync(join(root, "node_modules", ".bin", "tsc"), "");

    const typecheck = buildDevToolingCommand(root, "typecheck", [], "linux");
    expect(typecheck.args).toEqual(["--project", join(root, "tsconfig.json"), "--noEmit"]);

    const lint = buildDevToolingCommand(root, "lint", [], "linux");
    expect(lint.args).toEqual([
      "--config",
      join(root, ".oxlintrc.json"),
      ...ACTIVE_TOOLING_TARGETS,
    ]);

    const quietLint = buildDevToolingCommand(root, "lint", ["--quiet"], "linux");
    expect(quietLint.args).toEqual([
      "--config",
      join(root, ".oxlintrc.json"),
      "--quiet",
      ...ACTIVE_TOOLING_TARGETS,
    ]);

    const fmtCheck = buildDevToolingCommand(root, "fmt:check", [], "linux");
    expect(fmtCheck.args).toEqual([
      "--config",
      join(root, ".oxfmtrc.json"),
      "--check",
      ...ACTIVE_TOOLING_TARGETS,
    ]);
  });
});
