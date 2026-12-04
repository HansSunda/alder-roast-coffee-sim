import "server-only";

export async function callSimEngine<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const opsSecret = process.env.OPS_API_SECRET;

  if (!baseUrl || !opsSecret) {
    throw new Error("Missing server configuration for simulation engine.");
  }

  const res = await fetch(`${baseUrl}/functions/v1/sim-engine`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-ops-secret": opsSecret,
    },
    body: JSON.stringify({ action, ...payload }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) {
    const err = new Error(data?.error || `Simulation engine error (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  return data.result as T;
}
