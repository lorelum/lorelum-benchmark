# Security Policy

## Supported Versions

`lorelum-benchmark` is under active development. Security fixes are applied to the `main` branch.

| Version | Supported |
| --- | --- |
| `main` | Yes |
| Older commits / retired revisions | Best effort only |

## Reporting a Vulnerability

**Please do NOT report security vulnerabilities via public GitHub issues.**

Report them privately instead:

- Email: **security@lorelum.com**
- Preferred: [GitHub Private Vulnerability Reporting](https://github.com/lorelum/lorelum-benchmark/security/advisories/new)

Include the following when possible:

- A description of the issue and its potential impact
- Steps to reproduce (minimal PoC, logs, or affected configuration)
- Affected commits, runners, or Dockerfiles
- Suggested fix or mitigation (optional)

### Response timeline

| Step | Target |
| --- | --- |
| Acknowledge receipt | Within 48 hours |
| Initial assessment | Within 5 business days |
| Fix or mitigation | Depends on severity; we coordinate disclosure with you |

We follow **coordinated disclosure**. Once a fix is available, we will credit you in the advisory unless you prefer to remain anonymous.

## Scope

**In scope:**

- Sandbox, container, and egress-proxy isolation flaws in the benchmark runners (`src/benchmark/runner/`, `src/benchmark/autonomous-pack/`, `environments/`, `Dockerfile.*`)
- Credential or API key exposure in runner configurations, proxies, traces, or logs
- Path traversal, symlink escape, or archive-extraction vulnerabilities in snapshot, bundle, or index-restore code
- Boundary violations that leak `private/` evaluators, oracle material, or scoring inputs into an agent workspace or model input

**Out of scope:**

- Vulnerabilities in third-party dependencies, Docker, Bun, Node.js, Pi, or upstream LLM providers (report to their maintainers)
- Vulnerabilities in the Lorelum CLI itself (report to [`lorelum/lorelum`](https://github.com/lorelum/lorelum/security/advisories/new))
- Malicious third-party Packs or untrusted verifier scripts executed outside the documented trust boundary
- Social engineering, physical attacks, or DoS

## Security Design Notes

- **Trust boundary for execution:** The Docker daemon, host environment, base images, model proxy, and verifier drivers are part of the trusted computing base. Do not execute untrusted verifiers or unreviewed third-party Packs on a sensitive host.
- **No secrets in repository artifacts:** Never commit API keys, access tokens, `.env` files, private Pack snapshots, unredacted traces, or handoff bundles containing private data. Keep credentials in process environment variables only during authorized runs.
- **Public/private separation:** Benchmark integrity depends on keeping `private/` evaluators, calibration references, and scoring rubrics out of agent-visible workspaces and model inputs.
