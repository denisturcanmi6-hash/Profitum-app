export type OutButton = { text: string; callbackData: string };

export type OutMeta = {
  kind: "chat" | "vip" | "task" | "response" | "broadcast";
  taskId?: number;
  threadMasterId?: number;
  claimId?: number;
};

export type Outgoing = {
  chatId: number;
  text: string;
  photoPath?: string;
  buttons?: OutButton[];
  meta?: OutMeta;
};

export interface Notifier {
  send(message: Outgoing): Promise<{ messageId?: number }>;
}

export class RecordingNotifier implements Notifier {
  sent: Outgoing[] = [];
  failIds = new Set<number>();
  blockIds = new Set<number>();
  async send(message: Outgoing): Promise<{ messageId?: number }> {
    if (this.blockIds.has(message.chatId)) {
      const error = new Error("Forbidden: bot was blocked by the user") as Error & { error_code?: number; description?: string };
      error.error_code = 403;
      error.description = "Forbidden: bot was blocked by the user";
      throw error;
    }
    if (this.failIds.has(message.chatId)) {
      const error = new Error("boom") as Error & { error_code?: number };
      error.error_code = 500;
      throw error;
    }
    this.sent.push(message);
    return { messageId: this.sent.length };
  }
}

export function classifySendError(err: unknown): { kind: "retry" | "blocked" | "failed"; retryAfterMs: number } {
  const e = err as { error_code?: number; description?: string; parameters?: { retry_after?: number }; message?: string };
  if (e?.error_code === 429) {
    const sec = e.parameters?.retry_after ?? 1;
    return { kind: "retry", retryAfterMs: Math.min(Math.max(sec, 1), 30) * 1000 };
  }
  const desc = `${e?.description ?? ""} ${e?.message ?? ""}`.toLowerCase();
  if (e?.error_code === 403 || desc.includes("blocked") || desc.includes("deactivated") || desc.includes("chat not found")) {
    return { kind: "blocked", retryAfterMs: 0 };
  }
  return { kind: "failed", retryAfterMs: 0 };
}
