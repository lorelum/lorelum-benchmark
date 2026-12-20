import { join } from "node:path";

export const EXPECTED_RUNTIME = { bun: "1.4.4", node: "26.13.0", pi: "1.5.0" } as const;

export const ACTIVE_RUNTIME_ENVIRONMENTS = [
  "environments/formal-pi-deepseek-v4-pro/v5/environment.yaml",
  "environments/local-pi/v6/environment.yaml",
  "environments/local-wsl-pi/v6/environment.yaml",
  "environments/autonomous-pack/v3/environment.yaml",
] as const;

export type RuntimeCheckMode = "local" | "strict-host" | "manifest-only";

export function parseRuntimeCheckMode(argv: readonly string[]): RuntimeCheckMode {
  if (argv.includes("--manifest-only")) return "manifest-only";
  if (argv.includes("--strict-host")) return "strict-host";
  return "local";
}

export function evaluateHostNodeVersion(
  actualNodeVersion: string,
  expectedNodeVersion: string,
  mode: RuntimeCheckMode,
): { ok: boolean; warning: string | null; error: string | null } {
  const expected = `v${expectedNodeVersion}`;
  if (actualNodeVersion === expected) return { ok: true, warning: null, error: null };
  if (mode === "strict-host") {
    return {
      ok: false,
      warning: null,
      error: `Node runtime does not match: expected ${expected}, received ${actualNodeVersion}`,
    };
  }
  return {
    ok: true,
    warning: `Local Node runtime is ${actualNodeVersion} (pinned CI/container version is ${expected}); continuing because --strict-host was not set.`,
    error: null,
  };
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function assertEqual(actual: unknown, expectedValue: string, label: string): void {
  if (actual !== expectedValue) {
    fail(`${label} does not match: expected ${expectedValue}, received ${String(actual)}`);
  }
}

async function readCommandVersion(command: string, cwd: string): Promise<string> {
  const child = Bun.spawn([command, "--version"], { cwd, stdout: "pipe", stderr: "pipe" });
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  if (exitCode !== 0) fail(`Unable to resolve ${command} version: ${(stderr || stdout).trim()}`);
  return (stdout || stderr).trim();
}

async function main(): Promise<void> {
  const mode = parseRuntimeCheckMode(Bun.argv.slice(2));
  const root = process.cwd();

  const rootPackageJson = (await Bun.file(join(root, "package.json")).json()) as {
    engines?: Record<string, unknown>;
    devDependencies?: Record<string, unknown>;
  };
  assertEqual(rootPackageJson.engines?.bun, EXPECTED_RUNTIME.bun, "package.json engines.bun");
  assertEqual(rootPackageJson.engines?.node, EXPECTED_RUNTIME.node, "package.json engines.node");
  assertEqual(
    rootPackageJson.devDependencies?.["@earendil-works/pi-coding-agent"],
    EXPECTED_RUNTIME.pi,
    "package.json Pi dependency",
  );

  const runtimePackageJson = (await Bun.file(
    join(root, "runtime", "pi", "package.json"),
  ).json()) as {
    engines?: Record<string, unknown>;
    dependencies?: Record<string, unknown>;
  };
  assertEqual(
    runtimePackageJson.engines?.bun,
    EXPECTED_RUNTIME.bun,
    "runtime/pi/package.json engines.bun",
  );
  assertEqual(
    runtimePackageJson.engines?.node,
    EXPECTED_RUNTIME.node,
    "runtime/pi/package.json engines.node",
  );
  assertEqual(
    runtimePackageJson.dependencies?.["@earendil-works/pi-coding-agent"],
    EXPECTED_RUNTIME.pi,
    "runtime/pi/package.json Pi dependency",
  );

  const runtimeLockfileSha256 = new Bun.CryptoHasher("sha256")
    .update(await Bun.file(join(root, "runtime", "pi", "bun.lock")).arrayBuffer())
    .digest("hex");

  for (const relativePath of ACTIVE_RUNTIME_ENVIRONMENTS) {
    const environment = Bun.YAML.parse(await Bun.file(join(root, relativePath)).text()) as Record<
      string,
      unknown
    >;
    assertEqual(environment.bun, EXPECTED_RUNTIME.bun, `${relativePath} bun`);
    assertEqual(environment.node, EXPECTED_RUNTIME.node, `${relativePath} node`);
    const agentRuntime = environment.agent_runtime as Record<string, unknown> | undefined;
    assertEqual(
      agentRuntime?.version,
      EXPECTED_RUNTIME.pi,
      `${relativePath} agent_runtime.version`,
    );
    const dependencies = environment.dependencies as Record<string, unknown> | undefined;
    assertEqual(
      dependencies?.package,
      `@earendil-works/pi-coding-agent@${EXPECTED_RUNTIME.pi}`,
      `${relativePath} dependencies.package`,
    );
    assertEqual(
      dependencies?.manifest,
      "runtime/pi/package.json",
      `${relativePath} dependencies.manifest`,
    );
    assertEqual(
      dependencies?.lockfile,
      "runtime/pi/bun.lock",
      `${relativePath} dependencies.lockfile`,
    );
    assertEqual(
      dependencies?.lockfile_sha256,
      runtimeLockfileSha256,
      `${relativePath} dependencies.lockfile_sha256`,
    );
  }

  if (mode !== "manifest-only") {
    assertEqual(Bun.version, EXPECTED_RUNTIME.bun, "Bun runtime");
    assertEqual(await readCommandVersion("pi", root), EXPECTED_RUNTIME.pi, "Pi runtime");
    const nodeVersion = await readCommandVersion("node", root);
    const nodeCheck = evaluateHostNodeVersion(nodeVersion, EXPECTED_RUNTIME.node, mode);
    if (!nodeCheck.ok && nodeCheck.error) fail(nodeCheck.error);
    if (nodeCheck.warning) console.warn(`[warn] ${nodeCheck.warning}`);
  }

  const suffix =
    mode === "manifest-only"
      ? " (host checks skipped)"
      : mode === "strict-host"
        ? " and strict host versions match"
        : " and local runtime checks passed";
  console.log(`Runtime manifests are consistent${suffix}.`);
}

if (import.meta.main) await main();
