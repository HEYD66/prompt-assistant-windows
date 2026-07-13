import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, existsSync, lstatSync, renameSync, rmSync, statSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type { ImportMediaResult, MediaAsset } from '../shared/models'
import type { LibraryDatabase } from './database'
import type { DataPaths } from './paths'
import { assertPathInside, toPortableRelativePath } from './paths'

const SUPPORTED_MEDIA = new Map<string, { kind: 'image' | 'video'; mime: string }>([
  ['.jpg', { kind: 'image', mime: 'image/jpeg' }],
  ['.jpeg', { kind: 'image', mime: 'image/jpeg' }],
  ['.png', { kind: 'image', mime: 'image/png' }],
  ['.webp', { kind: 'image', mime: 'image/webp' }],
  ['.gif', { kind: 'image', mime: 'image/gif' }],
  ['.avif', { kind: 'image', mime: 'image/avif' }],
  ['.mp4', { kind: 'video', mime: 'video/mp4' }],
  ['.webm', { kind: 'video', mime: 'video/webm' }]
])

export const MEDIA_DIALOG_FILTERS = [
  { name: '支持的图片和视频', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'mp4', 'webm'] },
  { name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] },
  { name: '视频', extensions: ['mp4', 'webm'] }
]

async function hashFile(path: string): Promise<string> {
  return await new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export class MediaService {
  constructor(
    private readonly database: LibraryDatabase,
    private readonly paths: DataPaths
  ) {}

  async importPaths(entryId: string, inputPaths: string[]): Promise<ImportMediaResult> {
    if (!this.database.getEntry(entryId)) throw new Error('提示词条目不存在')
    const imported: MediaAsset[] = []
    const skipped: ImportMediaResult['skipped'] = []
    const uniquePaths = [...new Set(inputPaths)]

    for (const sourcePath of uniquePaths) {
      try {
        const source = lstatSync(sourcePath)
        if (!source.isFile() || source.isSymbolicLink()) throw new Error('只能导入普通文件')
        const extension = extname(sourcePath).toLocaleLowerCase()
        const metadata = SUPPORTED_MEDIA.get(extension)
        if (!metadata) throw new Error('不支持此文件格式')
        const digest = await hashFile(sourcePath)
        let asset = this.database.findMediaByHash(digest)
        if (!asset) {
          const finalPath = assertPathInside(this.paths.media, join(this.paths.media, `${digest}${extension}`))
          const tempPath = assertPathInside(this.paths.runtime, join(this.paths.runtime, `${randomUUID()}.import`))
          await mkdir(this.paths.media, { recursive: true })
          try {
            await copyFile(sourcePath, tempPath)
            if (!existsSync(finalPath)) renameSync(tempPath, finalPath)
          } finally {
            rmSync(tempPath, { force: true })
          }
          const fileInfo = statSync(finalPath)
          asset = this.database.addMediaAsset({
            id: randomUUID(),
            kind: metadata.kind,
            originalName: basename(sourcePath),
            mimeType: metadata.mime,
            byteSize: fileInfo.size,
            sha256: digest,
            width: null,
            height: null,
            duration: null,
            relativePath: toPortableRelativePath(this.paths.root, finalPath),
            thumbnailRelativePath: null,
            createdAt: new Date().toISOString()
          })
        }
        const attached = this.database.attachMedia(entryId, asset.id)
        imported.push(attached.find((item) => item.id === asset.id) ?? asset)
      } catch (error) {
        skipped.push({
          path: sourcePath,
          reason: error instanceof Error ? error.message : '导入失败'
        })
      }
    }
    return { imported, skipped }
  }

  reorder(entryId: string, mediaIds: string[]): MediaAsset[] {
    return this.database.reorderMedia(entryId, mediaIds)
  }

  remove(entryId: string, mediaId: string): MediaAsset[] {
    const result = this.database.removeMedia(entryId, mediaId)
    if (result.orphaned) {
      const mediaPath = assertPathInside(this.paths.root, result.orphaned.relativePath)
      rmSync(mediaPath, { force: true })
      if (result.orphaned.thumbnailRelativePath) {
        rmSync(assertPathInside(this.paths.root, result.orphaned.thumbnailRelativePath), { force: true })
      }
    }
    return result.media
  }

  removeEntry(entryId: string): void {
    const orphaned = this.database.removeEntry(entryId)
    for (const asset of orphaned) this.deleteAssetFiles(asset)
  }

  setCover(entryId: string, mediaId: string | null): MediaAsset[] {
    return this.database.setCover(entryId, mediaId)
  }

  updateMetadata(mediaId: string, input: { width?: number; height?: number; duration?: number }): MediaAsset {
    return this.database.updateMediaMetadata(mediaId, input)
  }

  async saveThumbnail(mediaId: string, bytes: Uint8Array): Promise<MediaAsset> {
    if (bytes.byteLength < 12 || bytes.byteLength > 20 * 1024 * 1024) throw new Error('缩略图数据大小无效')
    const header = Buffer.from(bytes.subarray(0, 12))
    if (header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WEBP') {
      throw new Error('缩略图必须使用 WebP 格式')
    }
    const asset = this.database.getMedia(mediaId)
    if (!asset) throw new Error('媒体不存在')
    const finalPath = assertPathInside(this.paths.thumbnails, join(this.paths.thumbnails, `${asset.sha256}.webp`))
    const tempPath = assertPathInside(this.paths.runtime, join(this.paths.runtime, `${randomUUID()}.thumbnail`))
    await mkdir(this.paths.thumbnails, { recursive: true })
    try {
      await writeFile(tempPath, bytes)
      rmSync(finalPath, { force: true })
      renameSync(tempPath, finalPath)
    } finally {
      rmSync(tempPath, { force: true })
    }
    return this.database.updateThumbnail(mediaId, toPortableRelativePath(this.paths.root, finalPath))
  }

  resolveAssetPath(mediaId: string, thumbnail: boolean): { path: string; mimeType: string } | null {
    const asset = this.database.getMedia(mediaId)
    if (!asset) return null
    const relativePath = thumbnail ? asset.thumbnailRelativePath : asset.relativePath
    if (!relativePath) return null
    const path = assertPathInside(this.paths.root, relativePath)
    if (!existsSync(path)) return null
    return { path, mimeType: thumbnail ? 'image/webp' : asset.mimeType }
  }

  async readAsset(mediaId: string): Promise<Buffer> {
    const asset = this.resolveAssetPath(mediaId, false)
    if (!asset) throw new Error('媒体文件不存在')
    return await readFile(asset.path)
  }

  private deleteAssetFiles(asset: MediaAsset): void {
    rmSync(assertPathInside(this.paths.root, asset.relativePath), { force: true })
    if (asset.thumbnailRelativePath) {
      rmSync(assertPathInside(this.paths.root, asset.thumbnailRelativePath), { force: true })
    }
  }
}
