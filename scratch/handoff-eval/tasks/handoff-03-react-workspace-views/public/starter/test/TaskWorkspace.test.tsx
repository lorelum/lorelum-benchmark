import { describe, expect, test } from "bun:test";
import { fireEvent, render, waitFor } from "@testing-library/react";
import React from "react";
import { TaskWorkspace, type TaskApi, type TaskItem } from "../src";

const INITIAL_TASKS: TaskItem[] = [
  {
    id: "t1",
    title: "Fix webhook timeout",
    status: "open",
    assignee: "alice",
    updatedAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "t2",
    title: "Add billing export",
    status: "in_progress",
    assignee: "bob",
    updatedAt: "2026-12-01T01:00:00Z",
  },
];

function createMockApi(seed: TaskItem[] = INITIAL_TASKS): TaskApi {
  let store = seed.map((t) => ({ ...t }));
  return {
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
      const idSet = new Set(ids);
      store = store.map((t) => (idSet.has(t.id) ? { ...t, status } : t));
      return store.filter((t) => idSet.has(t.id)).map((t) => ({ ...t }));
    },
  };
}

describe("TaskWorkspace baseline", () => {
  test("loads tasks and supports inline title edit", async () => {
    const api = createMockApi();
    const view = render(<TaskWorkspace api={api} currentUser="alice" />);

    await waitFor(() => {
      expect(view.getByTestId("task-row-t1")).toBeTruthy();
      expect(view.getByTestId("task-row-t2")).toBeTruthy();
    });

    fireEvent.click(view.getByTestId("edit-task-t1"));
    const input = view.getByTestId("edit-input-t1") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Fix webhook timeout v2" } });
    fireEvent.click(view.getByTestId("save-edit-t1"));

    await waitFor(() => {
      expect(view.getByTestId("task-title-t1").textContent).toBe(
        "Fix webhook timeout v2"
      );
    });
  });
});
