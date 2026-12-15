export type TaskStatus = "open" | "in_progress" | "done";

export interface TaskItem {
  id: string;
  title: string;
  status: TaskStatus;
  assignee: string;
  updatedAt: string;
}

export interface TaskApi {
  listTasks: () => Promise<TaskItem[]>;
  updateTaskTitle: (id: string, title: string) => Promise<TaskItem>;
  bulkUpdateStatus: (ids: string[], status: TaskStatus) => Promise<TaskItem[]>;
}

export interface TaskWorkspaceProps {
  api: TaskApi;
  currentUser?: string;
}
