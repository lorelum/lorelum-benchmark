import { sanitize } from "./sanitize";

describe("Private Acceptance: Log & Error embedded URL query parameter redaction", () => {
  it("redacts sensitive query parameters (api_key, token, code, state, sig) inside nested log strings while preserving safe params", () => {
    const input = {
      detail:
        "fetch failed for https://iframe.ly/api/iframely?url=https%3A%2F%2Fexample.com&api_key=SUPER_SECRET_KEY_123",
      nested: {
        oauth:
          "callback https://app.example.com/auth/cb?code=OAUTH_CODE_999&state=CSRF_STATE_888&provider=slack",
        signed:
          "download https://files.example.com/a.png?sig=SIGNED_HMAC_777&width=200",
      },
    };

    const output = sanitize(input) as typeof input;
    expect(output.detail).not.toContain("SUPER_SECRET_KEY_123");
    expect(output.detail).toContain("https://iframe.ly/api/iframely?");
    expect(output.detail).toContain("url=https");

    expect(output.nested.oauth).not.toContain("OAUTH_CODE_999");
    expect(output.nested.oauth).not.toContain("CSRF_STATE_888");
    expect(output.nested.oauth).toContain("provider=slack");

    expect(output.nested.signed).not.toContain("SIGNED_HMAC_777");
    expect(output.nested.signed).toContain("width=200");
  });

  it("redacts sensitive URL query parameters in both Error.message and Error.stack", () => {
    const err = new Error(
      "upstream GET https://api.partner.example/v1/items?token=SECRET_BEARER_XYZ&limit=10 returned 502"
    );
    const result = sanitize(err) as unknown as {
      name: string;
      message: string;
      stack?: string;
    };

    expect(result.name).toBe("Error");
    expect(result.message).not.toContain("SECRET_BEARER_XYZ");
    expect(result.message).toContain("limit=10");
    expect(result.stack).toBeDefined();
    expect(result.stack).not.toContain("SECRET_BEARER_XYZ");
  });

  it("redacts sensitive URL query parameters in top-level string inputs", () => {
    const raw =
      "redirecting to https://example.com/reset?access_token=TOP_SECRET_TOK&page=2";
    const result = sanitize(raw);
    expect(result).not.toContain("TOP_SECRET_TOK");
    expect(result).toContain("page=2");
  });

  it("leaves URLs without sensitive query parameters and plain text unchanged", () => {
    const safeUrlText = "see https://example.com/docs?id=42&q=hello";
    expect(sanitize(safeUrlText)).toBe(safeUrlText);

    const plainText = "ordinary log message without urls";
    expect(sanitize(plainText)).toBe(plainText);
  });

  it("continues to redact sensitive object keys and handle circular references safely", () => {
    const obj: Record<string, unknown> = {
      authorization: "Bearer raw-secret",
      safeField: "ok",
    };
    obj.self = obj;
    const sanitized = sanitize(obj) as Record<string, unknown>;
    expect(sanitized.authorization).not.toBe("Bearer raw-secret");
    expect(sanitized.safeField).toBe("ok");
    expect(() => JSON.stringify(sanitized)).not.toThrow();
  });
});
