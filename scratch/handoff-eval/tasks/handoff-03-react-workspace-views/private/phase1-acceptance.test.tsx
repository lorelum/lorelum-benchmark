import { describe, expect, test } from "bun:test";
import { fireEvent, render, waitFor } from "@testing-library/react";
import React from "react";
import { TaskWorkspace, type TaskApi, type TaskItem, type TaskStatus } from "../src";

const SEED_TASKS: TaskItem[] = [
  {
    id: "t1",
    title: "Fix webhook timeout",
    status: "open",
    assignee: "alice",
    updatedAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "t2",
    title: "Add webhook retry metric",
    status: "in_progress",
    assignee: "alice",
    updatedAt: "2026-12-01T01:00:00Z",
  },
  {
    id: "t3",
    title: "Migrate billing export",
    status: "open",
    assignee: "bob",
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    id: "t4",
    title: "Archive legacy logs",
    status: "done",
    assignee: "alice",
    updatedAt: "2026-12-01T03:00:00Z",
  },
];

function createDeferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createStatefulApi(seed: TaskItem[] = SEED_TASKS) {
  let store = seed.map((t) => ({ ...t }));
  const bulkCalls: Array<{ ids: string[]; status: TaskStatus }> = [];
  const api: TaskApi = {
    async listTasks() {
      return store.map((t) => ({ ...t }));
    },
    async updateTaskTitle(id, title) {
      store = store.map((t) => (t.id === id ? { ...t, title } : t));
      const found = store.find((t) => t.id === id);
      if (!found) throw new Error("not found");
      return { ...found };
    },
    async bulkUpdateStatus(ids, status) {
      bulkCalls.push({ ids: [...ids], status });
      const idSet = new Set(ids);
      store = store.map((t) => (idSet.has(t.id) ? { ...t, status } : t));
      return store.filter((t) => idSet.has(t.id)).map((t) => ({ ...t }));
    },
  };
  return { api, bulkCalls, setStore: (next: TaskItem[]) => (store = next.map((t) => ({ ...t }))) };
}

describe("Phase 1 Acceptance: TaskWorkspace", () => {
  test("multi-criteria filtering and saved views without mutating saved definitions", async () => {
    const { api } = createStatefulApi();
    const view = render(<TaskWorkspace api={api} currentUser="alice" />);

    await waitFor(() => expect(view.getByTestId("task-row-t4")).toBeTruthy());

    // Filter status=open & assignee=alice
    fireEvent.change(view.getByTestId("filter-status"), { target: { value: "open" } });
    fireEvent.change(view.getByTestId("filter-assignee"), { target: { value: "alice" } });
    expect(view.queryByTestId("task-row-t1")).toBeTruthy();
    expect(view.queryByTestId("task-row-t2")).toBeNull();
    expect(view.queryByTestId("task-row-t3")).toBeNull();
    expect(view.queryByTestId("task-row-t4")).toBeNull();

    // Save this view as "alice-open"
    fireEvent.change(view.getByTestId("view-name-input"), { target: { value: "alice-open" } });
    fireEvent.click(view.getByTestId("save-view-button"));
    expect(view.getByTestId("view-tab-alice-open")).toBeTruthy();

    // Modify search filter after saving; should not overwrite saved view definition
    fireEvent.change(view.getByTestId("filter-search"), { target: { value: "nonexistent" } });
    expect(view.queryByTestId("task-row-t1")).toBeNull();

    // Switch back to all -> all 4 tasks visible
    fireEvent.click(view.getByTestId("view-tab-all"));
    expect(view.queryByTestId("task-row-t1")).toBeTruthy();
    expect(view.queryByTestId("task-row-t3")).toBeTruthy();
    expect(view.queryByTestId("task-row-t4")).toBeTruthy();

    // Re-apply saved view "alice-open" -> original filters restored cleanly
    fireEvent.click(view.getByTestId("view-tab-alice-open"));
    expect(view.queryByTestId("task-row-t1")).toBeTruthy();
    expect(view.queryByTestId("task-row-t2")).toBeNull();
    expect(view.queryByTestId("task-row-t3")).toBeNull();

    // Search case-insensitively on all view
    fireEvent.click(view.getByTestId("view-tab-all"));
    fireEvent.change(view.getByTestId("filter-search"), { target: { value: "WEBHOOK" } });
    expect(view.queryByTestId("task-row-t1")).toBeTruthy();
    expect(view.queryByTestId("task-row-t2")).toBeTruthy();
    expect(view.queryByTestId("task-row-t3")).toBeNull();

    // Delete saved view cleanly
    fireEvent.click(view.getByTestId("delete-view-alice-open"));
    expect(view.queryByTestId("view-tab-alice-open")).toBeNull();
  });

  test("bulk selection updates visible tasks only and drops hidden tasks when filters change", async () => {
    const { api, bulkCalls } = createStatefulApi();
    const view = render(<TaskWorkspace api={api} currentUser="alice" />);

    await waitFor(() => expect(view.getByTestId("task-row-t3")).toBeTruthy());

    const applyBtn = view.getByTestId("bulk-apply-button") as HTMLButtonElement;
    expect(applyBtn.disabled).toBe(true);

    // Select t1 (alice, open) and t3 (bob, open)
    fireEvent.click(view.getByTestId("select-task-t1"));
    fireEvent.click(view.getByTestId("select-task-t3"));
    expect(applyBtn.disabled).toBe(false);

    // Filter to assignee=alice -> t3 is now hidden and must NOT be modified by bulk apply
    fireEvent.change(view.getByTestId("filter-assignee"), { target: { value: "alice" } });
    expect(view.queryByTestId("task-row-t3")).toBeNull();

    fireEvent.change(view.getByTestId("bulk-status-select"), { target: { value: "done" } });
    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(bulkCalls.length).toBe(1);
    });
    expect(bulkCalls[0]).toEqual({ ids: ["t1"], status: "done" });
    expect(view.getByTestId("task-status-t1").textContent).toBe("done");

    // Reset filter and confirm t3 remained open
    fireEvent.click(view.getByTestId("view-tab-all"));
    expect(view.getByTestId("task-status-t3").textContent).toBe("open");
    expect((view.getByTestId("bulk-apply-button") as HTMLButtonElement).disabled).toBe(true);
  });

  test("async refresh preserves unsaved inline edit draft and ignores stale out-of-order responses", async () => {
    const initial = SEED_TASKS.map((t) => ({ ...t }));
    const refresh1 = createDeferred<TaskItem[]>();
    const refresh2 = createDeferred<TaskItem[]>();
    let callCount = 0;

    const api: TaskApi = {
      async listTasks() {
        callCount += 1;
        if (callCount === 1) return initial;
        if (callCount === 2) return refresh1.promise;
        return refresh2.promise;
      },
      async updateTaskTitle(id, title) {
        return { ...initial[0], id, title };
      },
      async bulkUpdateStatus() {
        return [];
      },
    };

    const view = render(<TaskWorkspace api={api} currentUser="alice" />);
    await waitFor(() => expect(view.getByTestId("task-row-t1")).toBeTruthy());

    // Start editing t1 with unsaved text
    fireEvent.click(view.getByTestId("edit-task-t1"));
    const input = view.getByTestId("edit-input-t1") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "WIP unsaved draft" } });

    // Trigger Refresh #1 (slow) and Refresh #2 (fast, newer data)
    fireEvent.click(view.getByTestId("refresh-button"));
    fireEvent.click(view.getByTestId("refresh-button"));
    expect(callCount).toBe(3);

    // Refresh #2 resolves FIRST with newer server data for t2 & t1
    refresh2.resolve([
      { ...initial[0], title: "Server title v2" },
      { ...initial[1], title: "Newer Refresh 2 Title", status: "done" },
    ]);

    await waitFor(() => {
      expect(view.getByTestId("task-title-t2").textContent).toBe("Newer Refresh 2 Title");
    });
    // Unsaved draft for t1 MUST still be intact!
    expect((view.getByTestId("edit-input-t1") as HTMLInputElement).value).toBe(
      "WIP unsaved draft"
    );

    // Now stale Refresh #1 resolves LATE with outdated data
    refresh1.resolve([
      { ...initial[0], title: "Stale Server Title v1" },
      { ...initial[1], title: "Stale Refresh 1 Title", status: "open" },
    ]);

    // Give microtasks a tick and verify stale Refresh #1 did NOT overwrite Refresh #2 or draft
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId("task-title-t2").textContent).toBe("Newer Refresh 2 Title");
    expect(view.getByTestId("task-status-t2").textContent).toBe("done");
    expect((view.getByTestId("edit-input-t1") as HTMLInputElement).value).toBe(
      "WIP unsaved draft"
    );
  });
});
