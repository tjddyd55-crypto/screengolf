import { STORE_NAME } from "@/lib/brand";

export function htmlMessage(message: string, status: number): Response {
  const body = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${STORE_NAME}</title></head><body style="margin:24px;font-family:sans-serif;font-size:16px;line-height:1.7;color:#1c1917"><p>${STORE_NAME}</p><p>${message}</p></body></html>`;
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
