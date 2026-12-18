import { describe, expect, test } from "bun:test";
import { evaluateHostNodeVersion, parseRuntimeCheckMode } from "./check-runtime.ts";

describe("check-runtime mode and host Node policy", () => {
  test("parses CLI modes with manifest-only taking precedence", () => {
    expect(parseRuntimeCheckMode([])).toBe("local");
    expect(parseRuntimeCheckMode(["--strict-host"])).toBe("strict-host");
    expect(parseRuntimeCheckMode(["--manifest-only"])).toBe("manifest-only");
    expect(parseRuntimeCheckMode(["--strict-host", "--manifest-only"])).toBe("manifest-only");
  });

  test("warns locally but fails under --strict-host when Node patch differs", () => {
    const localResult = evaluateHostNodeVersion("v22.21.0", "26.13.0", "local");
    expect(localResult.ok).toBe(true);
    expect(localResult.warning).toContain("v22.21.0");
    expect(localResult.error).toBeNull();

    const strictResult = evaluateHostNodeVersion("v22.21.0", "26.13.0", "strict-host");
    expect(strictResult.ok).toBe(false);
    expect(strictResult.error).toContain("expected v26.13.0, received v22.21.0");

    const matchingResult = evaluateHostNodeVersion("v26.13.0", "26.13.0", "strict-host");
    expect(matchingResult).toEqual({ ok: true, warning: null, error: null });
  });
});
