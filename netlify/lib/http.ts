export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

export const fail = (status: number, error: string, code?: string) => json({ error, code }, status);

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const text = await req.text();
    if (!text) return {} as T;
    if (text.length > 200_000) throw new HttpError(413, 'That request was too large.');
    return JSON.parse(text) as T;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, 'The request was not valid JSON.');
  }
}

export const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
export const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
