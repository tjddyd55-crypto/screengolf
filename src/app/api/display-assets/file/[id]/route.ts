import { NextResponse } from "next/server"
import fs from "fs"
import { getDisplayAssetStorageMeta } from "@/lib/db/display-assets"
import {
  getFileStats,
  resolveStoredFilePath,
} from "@/lib/storage/display-storage"

export const dynamic = "force-dynamic"

type RouteContext = {
  params: Promise<{ id: string }>
}

function parseId(rawId: string): number | null {
  const id = Number(rawId)
  if (!Number.isInteger(id) || id <= 0) return null
  return id
}

function encodeContentDispositionFilename(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, "_")
  const encoded = encodeURIComponent(filename)
  return `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

function parseRange(header: string | null, size: number): { start: number; end: number } | null {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return null
  const start = match[1] ? Number(match[1]) : 0
  const end = match[2] ? Number(match[2]) : size - 1
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end >= size || start > end) {
    return null
  }
  return { start, end }
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id: rawId } = await context.params
    const id = parseId(rawId)

    if (!id) {
      return NextResponse.json(
        { success: false, error: "유효하지 않은 id입니다." },
        { status: 400 },
      )
    }

    const meta = getDisplayAssetStorageMeta(id)
    if (!meta?.storedName) {
      console.warn(`[display-assets] assetId=${id} missing/storedName=null`)
      return new NextResponse("Not Found", { status: 404 })
    }

    const absolutePath = resolveStoredFilePath(meta.storedName)
    const stats = getFileStats(meta.storedName)

    if (!absolutePath || !stats.exists || stats.sizeBytes == null) {
      return new NextResponse("Not Found", { status: 404 })
    }

    const size = stats.sizeBytes
    const range = parseRange(request.headers.get("range"), size)
    const headers = {
      "Content-Type": meta.mimeType,
      "Accept-Ranges": "bytes",
      "Content-Disposition": encodeContentDispositionFilename(
        meta.originalName || meta.title || meta.storedName,
      ),
      "Cache-Control": "public, max-age=300",
    }

    if (range) {
      const length = range.end - range.start + 1
      const fd = fs.openSync(absolutePath, "r")
      const buffer = Buffer.alloc(length)
      fs.readSync(fd, buffer, 0, length, range.start)
      fs.closeSync(fd)
      return new NextResponse(buffer, {
        status: 206,
        headers: {
          ...headers,
          "Content-Length": String(length),
          "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
        },
      })
    }

    const fileBuffer = fs.readFileSync(absolutePath)
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        ...headers,
        "Content-Length": String(fileBuffer.length),
      },
    })
  } catch (error) {
    console.error("[display-assets/file] GET failed:", error)
    return new NextResponse("Internal Server Error", { status: 500 })
  }
}
