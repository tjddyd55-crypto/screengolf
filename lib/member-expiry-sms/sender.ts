import { sendStoreSms, type StoreSmsSendResult } from "@/lib/store-sms/store-sms-gateway"

export type ExpirySmsSender = (input: {
  to: string
  message: string
  title?: string | null
}) => Promise<StoreSmsSendResult>

let senderOverride: ExpirySmsSender | null = null

export function setExpirySmsSenderForTests(sender: ExpirySmsSender | null): void {
  senderOverride = sender
}

export async function sendExpirySms(input: {
  to: string
  message: string
  title?: string | null
}): Promise<StoreSmsSendResult> {
  if (senderOverride) return senderOverride(input)
  return sendStoreSms(input)
}
