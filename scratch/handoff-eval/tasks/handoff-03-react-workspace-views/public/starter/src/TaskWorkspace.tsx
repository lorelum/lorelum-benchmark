import React, { useEffect, useState } from "react";
import type { TaskItem, TaskWorkspaceProps } from "./types";

export function TaskWorkspace({ api }: TaskWorkspaceProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<string>("");

  async function loadTasks() {
    setLoading(true);
    try {
      const next = await api.listTasks();
      setTasks(next);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTasks();
  }, [api]);

  function startEdit(task: TaskItem) {
    setEditingId(task.id);
    setEditDraft(task.title);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft("");
  }

  async function saveEdit(id: string) {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    const updated = await api.updateTaskTitle(id, trimmed);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setEditingId(null);
    setEditDraft("");
  }

  return (
    <section data-testid="task-workspace">
      <header>
        <h1>Tasks</h1>
        <button
          type="button"
          data-testid="refresh-button"
          onClick={() => void loadTasks()}
        >
          Refresh
        </button>
      </header>

      {loading && tasks.length === 0 ? (
        <p data-testid="loading-state">Loading tasks...</p>
      ) : (
        <ul data-testid="task-list">
          {tasks.map((task) => (
            <li key={task.id} data-testid={`task-row-${task.id}`}>
              {editingId === task.id ? (
                <>
                  <input
                    data-testid={`edit-input-${task.id}`}
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    data-testid={`save-edit-${task.id}`}
                    onClick={() => void saveEdit(task.id)}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    data-testid={`cancel-edit-${task.id}`}
                    onClick={cancelEdit}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <span data-testid={`task-title-${task.id}`}>{task.title}</span>{" "}
                  <span data-testid={`task-status-${task.id}`}>{task.status}</span>{" "}
                  <span data-testid={`task-assignee-${task.id}`}>{task.assignee}</span>{" "}
                  <button
                    type="button"
                    data-testid={`edit-task-${task.id}`}
                    onClick={() => startEdit(task)}
                  >
                    Edit
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
