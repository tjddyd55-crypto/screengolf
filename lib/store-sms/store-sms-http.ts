export type StoreSmsHttpAttempt = {
  httpStatus: number
  bodyText: string | null
  json: Record<string, unknown> | null
  networkError: boolean
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

export async function postStoreSmsRequest(
  url: string,
  init: {
    headers: Record<string, string>
    body: string
  },
  timeoutMs: number,
): Promise<StoreSmsHttpAttempt> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: init.headers,
      body: init.body,
      signal: controller.signal,
    })
    let bodyText: string | null = null
    try {
      bodyText = await res.text()
    } catch {
      bodyText = null
    }
    return {
      httpStatus: res.status,
      bodyText,
      json: bodyText ? parseJsonObject(bodyText) : null,
      networkError: false,
    }
  } catch {
    return {
      httpStatus: 0,
      bodyText: null,
      json: null,
      networkError: true,
    }
  } finally {
    clearTimeout(timer)
  }
}
