export type ApiError = Error & { code: string };

export function createClient(headers: () => Record<string, string>) {
  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headersInit = new Headers(init.headers);
    const extra = headers();
    for (const [key, value] of Object.entries(extra)) headersInit.set(key, value);
    if (init.body && !(init.body instanceof FormData) && !headersInit.has("Content-Type")) {
      headersInit.set("Content-Type", "application/json");
    }
    const response = await fetch(path, { ...init, headers: headersInit });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const error = new Error(data?.error || "generic") as ApiError;
      error.code = data?.error || "generic";
      throw error;
    }
    return data as T;
  }
  async function text(path: string): Promise<string> {
    const response = await fetch(path, { headers: headers() });
    const body = await response.text();
    if (!response.ok) {
      const error = new Error("generic") as ApiError;
      error.code = "generic";
      throw error;
    }
    return body;
  }
  return { request, text };
}

export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}
