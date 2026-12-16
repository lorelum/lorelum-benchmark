import type { Strategy } from "@outlinewiki/koa-passport";
import { HttpsProxyAgent } from "https-proxy-agent";
import { withProxyAgent } from "./passport";

function makeFakeOAuthStrategy(tokenUrl: string) {
  let attachedAgent: unknown;
  const strategy = {
    name: "test-oauth",
    _oauth2: {
      _getAccessTokenUrl: () => tokenUrl,
      setAgent: (agent: unknown) => {
        attachedAgent = agent;
      },
    },
  } as unknown as Strategy;
  return {
    strategy,
    getAgent: () => attachedAgent,
  };
}

describe("Private Acceptance: OAuth proxy agent honors NO_PROXY", () => {
  const savedEnv = {
    HTTPS_PROXY: process.env.HTTPS_PROXY,
    https_proxy: process.env.https_proxy,
    NO_PROXY: process.env.NO_PROXY,
    no_proxy: process.env.no_proxy,
  };

  afterEach(() => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  beforeEach(() => {
    delete process.env.HTTPS_PROXY;
    delete process.env.https_proxy;
    delete process.env.NO_PROXY;
    delete process.env.no_proxy;
  });

  it("attaches HttpsProxyAgent when HTTPS_PROXY is set and token URL is not excluded", () => {
    process.env.HTTPS_PROXY = "http://proxy.corp.example:8080";
    process.env.NO_PROXY = "idp.internal.local,.lan.corp";

    const { strategy, getAgent } = makeFakeOAuthStrategy(
      "https://oauth2.googleapis.com/token"
    );
    const returned = withProxyAgent(strategy);

    expect(returned).toBe(strategy);
    expect(getAgent()).toBeInstanceOf(HttpsProxyAgent);
  });

  it("skips attaching a proxy agent when NO_PROXY matches the token endpoint host exactly", () => {
    process.env.HTTPS_PROXY = "http://proxy.corp.example:8080";
    process.env.NO_PROXY = "idp.internal.local,127.0.0.1";

    const { strategy, getAgent } = makeFakeOAuthStrategy(
      "https://idp.internal.local/oauth/token"
    );
    withProxyAgent(strategy);

    expect(getAgent()).toBeUndefined();
  });

  it("skips attaching a proxy agent when NO_PROXY matches via subdomain suffix or lowercase no_proxy", () => {
    process.env.https_proxy = "http://proxy.corp.example:8080";
    process.env.no_proxy = ".corp.internal,localhost";

    const { strategy, getAgent } = makeFakeOAuthStrategy(
      "https://sso.auth.corp.internal/realms/main/protocol/openid-connect/token"
    );
    withProxyAgent(strategy);

    expect(getAgent()).toBeUndefined();
  });

  it("skips attaching a proxy agent when NO_PROXY is wildcard *", () => {
    process.env.HTTPS_PROXY = "http://proxy.corp.example:8080";
    process.env.NO_PROXY = "*";

    const { strategy, getAgent } = makeFakeOAuthStrategy(
      "https://idp.example.org/oauth/token"
    );
    withProxyAgent(strategy);

    expect(getAgent()).toBeUndefined();
  });

  it("degrades gracefully without throwing when strategy lacks _oauth2 or token URL accessor", () => {
    process.env.HTTPS_PROXY = "http://proxy.corp.example:8080";

    const noOauth = { name: "local" } as unknown as Strategy;
    expect(() => withProxyAgent(noOauth)).not.toThrow();

    const partialOauth = {
      name: "partial",
      _oauth2: { setAgent: vi.fn() },
    } as unknown as Strategy;
    expect(() => withProxyAgent(partialOauth)).not.toThrow();
  });
});
