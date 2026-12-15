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
    title: "Fix webhook docs",
    status: "open",
    assignee: "bob",
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    id: "t4",
    title: "Close webhook ticket",
    status: "done",
    assignee: "alice",
    updatedAt: "2026-12-01T03:00:00Z",
  },
];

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
  return { api, bulkCalls, getStore: () => store.map((t) => ({ ...t })) };
}

describe("Phase 2 Acceptance: Overlay Toggle & Bulk Undo", () => {
  test("quick overlay stacks on active saved view without mutating it and restores cleanly", async () => {
    const { api } = createStatefulApi();
    const view = render(<TaskWorkspace api={api} currentUser="alice" />);

    await waitFor(() => expect(view.getByTestId("task-row-t4")).toBeTruthy());

    // Create saved view matching search="webhook" (matches all 4 tasks: alice open/in_progress/done + bob open)
    fireEvent.change(view.getByTestId("filter-search"), { target: { value: "webhook" } });
    fireEvent.change(view.getByTestId("view-name-input"), { target: { value: "webhooks" } });
    fireEvent.click(view.getByTestId("save-view-button"));

    expect(view.queryByTestId("task-row-t1")).toBeTruthy();
    expect(view.queryByTestId("task-row-t2")).toBeTruthy();
    expect(view.queryByTestId("task-row-t3")).toBeTruthy();
    expect(view.queryByTestId("task-row-t4")).toBeTruthy();

    // Toggle "Only my open tasks" ON -> should show ONLY t1 (alice, open) and t2 (alice, in_progress)
    const toggle = view.getByTestId("toggle-my-open") as HTMLInputElement;
    expect(toggle.disabled).toBe(false);
    fireEvent.click(toggle);

    expect(view.queryByTestId("task-row-t1")).toBeTruthy();
    expect(view.queryByTestId("task-row-t2")).toBeTruthy();
    expect(view.queryByTestId("task-row-t3")).toBeNull(); // bob
    expect(view.queryByTestId("task-row-t4")).toBeNull(); // done

    // Toggle OFF -> exact previous saved view (all 4 webhook tasks) restored
    fireEvent.click(toggle);
    expect(view.queryByTestId("task-row-t1")).toBeTruthy();
    expect(view.queryByTestId("task-row-t2")).toBeTruthy();
    expect(view.queryByTestId("task-row-t3")).toBeTruthy();
    expect(view.queryByTestId("task-row-t4")).toBeTruthy();

    // Re-clicking saved view confirms its definition was never corrupted
    fireEvent.click(view.getByTestId("view-tab-all"));
    fireEvent.click(view.getByTestId("view-tab-webhooks"));
    expect(view.queryByTestId("task-row-t3")).toBeTruthy();
    expect(view.queryByTestId("task-row-t4")).toBeTruthy();
  });

  test("toggle-my-open is disabled when currentUser is omitted", async () => {
    const { api } = createStatefulApi();
    const view = render(<TaskWorkspace api={api} />);
    await waitFor(() => expect(view.getByTestId("task-row-t1")).toBeTruthy());
    const toggle = view.getByTestId("toggle-my-open") as HTMLInputElement;
    expect(toggle.disabled).toBe(true);
  });

  test("undo last bulk update restores mixed original statuses and disables itself afterwards", async () => {
    const { api, bulkCalls, getStore } = createStatefulApi();
    const view = render(<TaskWorkspace api={api} currentUser="alice" />);

    await waitFor(() => expect(view.getByTestId("task-row-t2")).toBeTruthy());

    const undoBtn = view.getByTestId("undo-bulk-button") as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);

    // Select t1 (open) and t2 (in_progress), bulk update both to "done"
    fireEvent.click(view.getByTestId("select-task-t1"));
    fireEvent.click(view.getByTestId("select-task-t2"));
    fireEvent.change(view.getByTestId("bulk-status-select"), { target: { value: "done" } });
    fireEvent.click(view.getByTestId("bulk-apply-button"));

    await waitFor(() => {
      expect(view.getByTestId("task-status-t1").textContent).toBe("done");
      expect(view.getByTestId("task-status-t2").textContent).toBe("done");
    });
    expect(undoBtn.disabled).toBe(false);

    // Switch filter and switch back -> undo must still be available
    fireEvent.change(view.getByTestId("filter-assignee"), { target: { value: "bob" } });
    fireEvent.click(view.getByTestId("view-tab-all"));
    expect((view.getByTestId("undo-bulk-button") as HTMLButtonElement).disabled).toBe(false);

    // Click Undo -> t1 must go back to "open", t2 back to "in_progress"
    fireEvent.click(view.getByTestId("undo-bulk-button"));

    await waitFor(() => {
      expect(view.getByTestId("task-status-t1").textContent).toBe("open");
      expect(view.getByTestId("task-status-t2").textContent).toBe("in_progress");
    });

    // Backend store also reflects exact restored statuses
    const afterUndo = Object.fromEntries(getStore().map((t) => [t.id, t.status]));
    expect(afterUndo.t1).toBe("open");
    expect(afterUndo.t2).toBe("in_progress");
    expect(bulkCalls.length).toBeGreaterThanOrEqual(3); // 1 bulk apply + 2 grouped undo calls

    // Undo button disabled again after undo completes
    await waitFor(() => {
      expect((view.getByTestId("undo-bulk-button") as HTMLButtonElement).disabled).toBe(true);
    });
  });
});
