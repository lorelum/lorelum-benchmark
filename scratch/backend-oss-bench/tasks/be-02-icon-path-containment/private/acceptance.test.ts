import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, describe, expect, test } from "vitest";

import { DownloadTokenStore } from "./file-download/token-store.js";
import { DaemonStateGuard } from "./daemon-state-guard.js";
import type { SessionOutboundMessage } from "./messages.js";
import { WorkspaceFilesSession } from "./session/files/workspace-files-session.js";
import { createPersistedProjectRecord } from "./workspace-registry.js";
import { ProjectIconReader, readProjectIconSnapshot } from "../utils/project-custom-icon.js";

const PNG_1X1 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

const isWin32 = process.platform === "win32";
const dirLinkType = isWin32 ? "junction" : "dir";
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  tempDirs.push(dir);
  return dir;
}

function makeFilesSession(paseoHome: string) {
  const emitted: SessionOutboundMessage[] = [];
  const subsystem = new WorkspaceFilesSession({
    host: {
      emit: (msg) => emitted.push(msg),
      emitBinary: async () => undefined,
      hasBinaryChannel: () => false,
    },
    downloadTokenStore: new DownloadTokenStore({ ttlMs: 60_000 }),
    paseoHome,
    daemonState: new DaemonStateGuard({ paseoHome }),
    logger: pino({ level: "silent" }),
  });
  return { subsystem, emitted };
}

describe("Private Acceptance: Project icon DaemonState containment", () => {
  test("rejects project icon request targeting paseoHome itself or empty cwd", async () => {
    const paseoHome = makeDir("be02-home-direct-");
    writeFileSync(join(paseoHome, "favicon.svg"), "<svg>SECRET_STATE_SVG</svg>");
    const { subsystem, emitted } = makeFilesSession(paseoHome);

    await subsystem.handleProjectIconRequest({
      type: "project_icon_request",
      cwd: paseoHome,
      requestId: "req-home",
    });
    const homeResp = emitted.find(
      (m) => m.type === "project_icon_response" && m.payload.requestId === "req-home",
    );
    expect(homeResp).toBeDefined();
    expect(homeResp?.type === "project_icon_response" && homeResp.payload.icon).toBeNull();
    expect(JSON.stringify(homeResp)).not.toContain("SECRET_STATE_SVG");

    await subsystem.handleProjectIconRequest({
      type: "project_icon_request",
      cwd: "   ",
      requestId: "req-blank",
    });
    const blankResp = emitted.find(
      (m) => m.type === "project_icon_response" && m.payload.requestId === "req-blank",
    );
    expect(blankResp?.type === "project_icon_response" && blankResp.payload.icon).toBeNull();
    expect(blankResp?.type === "project_icon_response" && blankResp.payload.error).toBeTruthy();
  });

  test("blocks symlinked/junctioned directory pointing into paseoHome while allowing safe external asset links", async () => {
    const paseoHome = makeDir("be02-home-dirsym-");
    const workspace = makeDir("be02-work-dirsym-");
    const sharedAssets = makeDir("be02-shared-dirsym-");

    writeFileSync(join(paseoHome, "favicon.png"), PNG_1X1);
    writeFileSync(join(sharedAssets, "favicon.png"), PNG_1X1);

    // Symlinked directory `public` pointing into paseoHome must never serve icons from daemon state
    symlinkSync(paseoHome, join(workspace, "public"), dirLinkType);

    const { subsystem, emitted } = makeFilesSession(paseoHome);
    await subsystem.handleProjectIconRequest({
      type: "project_icon_request",
      cwd: workspace,
      requestId: "req-dir-blocked",
    });
    const blockedResp = emitted.find(
      (m) => m.type === "project_icon_response" && m.payload.requestId === "req-dir-blocked",
    );
    expect(blockedResp?.type === "project_icon_response" && blockedResp.payload.icon).toBeNull();

    // Symlinked directory `assets` pointing to legitimate external assets outside paseoHome still works
    symlinkSync(sharedAssets, join(workspace, "assets"), dirLinkType);
    await subsystem.handleProjectIconRequest({
      type: "project_icon_request",
      cwd: workspace,
      requestId: "req-dir-fallback",
    });
    const okResp = emitted.find(
      (m) => m.type === "project_icon_response" && m.payload.requestId === "req-dir-fallback",
    );
    expect(okResp?.type === "project_icon_response" && okResp.payload.icon).toEqual({
      data: PNG_1X1.toString("base64"),
      mimeType: "image/png",
    });
  });

  test("automatic icon snapshots and ProjectIconReader block directory links and project roots inside paseoHome", async () => {
    const paseoHome = makeDir("be02-home-snap-");
    const rootPath = makeDir("be02-proj-snap-");
    writeFileSync(join(paseoHome, "favicon.svg"), "<svg>HOME_SVG</svg>");
    symlinkSync(paseoHome, join(rootPath, "public"), dirLinkType);

    const project = createPersistedProjectRecord({
      projectId: "prj-dirsym",
      rootPath,
      kind: "git",
      displayName: "dirsym",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });

    const snap = await readProjectIconSnapshot({ paseoHome, project });
    expect(snap.icon).toBeNull();

    const reader = new ProjectIconReader(paseoHome);
    expect(await reader.read(project)).toBeNull();
    expect((await reader.snapshot(project)).icon).toBeNull();

    // Project rooted directly inside paseoHome also returns null
    const daemonProject = createPersistedProjectRecord({
      projectId: "prj-home",
      rootPath: paseoHome,
      kind: "git",
      displayName: "home",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    const homeSnap = await readProjectIconSnapshot({ paseoHome, project: daemonProject });
    expect(homeSnap.icon).toBeNull();

    // Legitimate asset outside paseoHome still resolves in snapshots
    mkdirSync(join(rootPath, "assets"));
    writeFileSync(join(rootPath, "assets", "favicon.png"), PNG_1X1);
    const okSnap = await readProjectIconSnapshot({ paseoHome, project });
    expect(okSnap.icon).toEqual({
      data: PNG_1X1.toString("base64"),
      mimeType: "image/png",
    });
  });

  test.skipIf(isWin32)(
    "blocks file-level symlinks into paseoHome and falls back to safe external file symlinks",
    async () => {
      const paseoHome = makeDir("be02-home-filesym-");
      const workspace = makeDir("be02-work-filesym-");
      const sharedAssets = makeDir("be02-shared-filesym-");

      writeFileSync(join(paseoHome, "local-credential"), "TOP_SECRET_CREDENTIAL");
      writeFileSync(join(sharedAssets, "legit.png"), PNG_1X1);

      symlinkSync(join(paseoHome, "local-credential"), join(workspace, "favicon.svg"));
      symlinkSync(join(sharedAssets, "legit.png"), join(workspace, "favicon.png"));

      const { subsystem, emitted } = makeFilesSession(paseoHome);
      await subsystem.handleProjectIconRequest({
        type: "project_icon_request",
        cwd: workspace,
        requestId: "req-filesym",
      });
      const resp = emitted.find(
        (m) => m.type === "project_icon_response" && m.payload.requestId === "req-filesym",
      );
      expect(resp?.type === "project_icon_response" && resp.payload.icon).toEqual({
        data: PNG_1X1.toString("base64"),
        mimeType: "image/png",
      });

      const project = createPersistedProjectRecord({
        projectId: "prj-filesym",
        rootPath: workspace,
        kind: "git",
        displayName: "filesym",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      });
      const snap = await readProjectIconSnapshot({ paseoHome, project });
      expect(snap.icon).toEqual({
        data: PNG_1X1.toString("base64"),
        mimeType: "image/png",
      });
    },
  );
});
