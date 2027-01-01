import {
  TEMPLATE_VARIABLES,
  type TemplateVariable,
} from "@/lib/member-expiry-sms/constants"
import {
  estimateSmsByteLength,
  resolveMessageType,
} from "@/lib/store-sms/store-sms-message"

export type TemplateValues = Record<TemplateVariable, string>

export type TemplateRenderResult =
  | {
      ok: true
      message: string
      bytes: number
      messageType: "SMS" | "LMS"
      usedVariables: TemplateVariable[]
    }
  | {
      ok: false
      missing: TemplateVariable[]
      usedVariables: TemplateVariable[]
    }

const VARIABLE_PATTERN = /\{([^{}]+)\}/g

export function listTemplateVariables(template: string): TemplateVariable[] {
  const found = new Set<TemplateVariable>()
  const source = String(template ?? "")
  for (const match of source.matchAll(VARIABLE_PATTERN)) {
    const name = match[1] as TemplateVariable
    if ((TEMPLATE_VARIABLES as readonly string[]).includes(name)) {
      found.add(name)
    }
  }
  return TEMPLATE_VARIABLES.filter((name) => found.has(name))
}

export function findUnknownTemplateTokens(template: string): string[] {
  const unknown: string[] = []
  for (const match of String(template ?? "").matchAll(VARIABLE_PATTERN)) {
    const name = match[1]
    if (!(TEMPLATE_VARIABLES as readonly string[]).includes(name)) {
      unknown.push(name)
    }
  }
  return unknown
}

function isPresent(value: string | null | undefined): boolean {
  return Boolean(value && value.trim())
}

export function renderExpirySmsTemplate(
  template: string,
  values: Partial<TemplateValues>,
): TemplateRenderResult {
  const usedVariables = listTemplateVariables(template)
  const missing = usedVariables.filter((name) => !isPresent(values[name]))
  if (missing.length > 0) {
    return { ok: false, missing, usedVariables }
  }

  let message = String(template ?? "")
  for (const name of usedVariables) {
    message = message.replaceAll(`{${name}}`, values[name]!.trim())
  }

  return {
    ok: true,
    message,
    bytes: estimateSmsByteLength(message),
    messageType: resolveMessageType(message),
    usedVariables,
  }
}

export function formatAmountWon(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return ""
  return Math.trunc(amount).toLocaleString("ko-KR")
}

export function insertVariableAtCursor(
  template: string,
  variable: TemplateVariable,
  selectionStart: number,
  selectionEnd: number,
): { next: string; cursor: number } {
  const token = `{${variable}}`
  const start = Math.max(0, Math.min(selectionStart, template.length))
  const end = Math.max(start, Math.min(selectionEnd, template.length))
  const next = `${template.slice(0, start)}${token}${template.slice(end)}`
  return { next, cursor: start + token.length }
}
