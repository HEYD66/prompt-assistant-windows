import { app, BrowserWindow, clipboard, dialog, ipcMain, net, shell, type IpcMainInvokeEvent } from 'electron'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { IPC } from '../shared/ipc'
import type { LibraryDatabase } from './database'
import type { BackupService } from './backup-service'
import { MEDIA_DIALOG_FILTERS, type MediaService } from './media-service'
import { copyMediaToClipboard, startMediaDrag } from './media-transfer'
import { listTranslationModels, recognizeImagePrompt, translatePrompt } from './translation-service'
import type { DataPaths } from './paths'

const idSchema = z.string().uuid()
const kindSchema = z.enum(['image', 'video'])
const platformKindSchema = z.enum(['image', 'video', 'both'])
const nullableIdSchema = idSchema.nullable()
const platformIdSchema = z.string().min(1).max(100)

const imageParametersSchema = z.object({
  aspectRatio: z.string().max(30).optional(),
  width: z.number().int().min(1).max(32768).nullable().optional(),
  height: z.number().int().min(1).max(32768).nullable().optional(),
  style: z.string().max(200).optional(),
  sampler: z.string().max(100).optional(),
  steps: z.number().int().min(1).max(1000).nullable().optional(),
  cfgScale: z.number().min(0).max(1000).nullable().optional(),
  seed: z.string().max(100).optional()
}).strict()

const videoParametersSchema = z.object({
  aspectRatio: z.string().max(30).optional(),
  duration: z.number().min(0).max(86400).nullable().optional(),
  fps: z.number().min(1).max(1000).nullable().optional(),
  cameraMotion: z.string().max(500).optional(),
  motionStrength: z.number().min(0).max(1000).nullable().optional(),
  startFramePrompt: z.string().max(200_000).optional(),
  endFramePrompt: z.string().max(200_000).optional()
}).strict()

const entryCreateSchema = z.object({
  title: z.string().max(500).optional(),
  kind: kindSchema.optional(),
  positivePrompt: z.string().max(1_000_000).optional(),
  negativePrompt: z.string().max(1_000_000).optional(),
  categoryId: nullableIdSchema.optional(),
  tagNames: z.array(z.string().max(60)).max(100).optional(),
  platformId: platformIdSchema.nullable().optional(),
  model: z.string().max(500).optional(),
  notes: z.string().max(1_000_000).optional(),
  favorite: z.boolean().optional(),
  imageParameters: imageParametersSchema.optional(),
  videoParameters: videoParametersSchema.optional()
}).strict()

const entryUpdateSchema = entryCreateSchema.extend({
  expectedVersion: z.number().int().min(1).optional()
}).strict()

const libraryQuerySchema = z.object({
  search: z.string().max(500).optional(),
  categoryId: nullableIdSchema.optional(),
  uncategorized: z.boolean().optional(),
  tagIds: z.array(idSchema).max(100).optional(),
  favorite: z.boolean().optional(),
  kind: kindSchema.optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(200).optional(),
  sort: z.enum(['updated-desc', 'updated-asc', 'created-desc', 'title-asc']).optional()
}).strict()

const urlSchema = z.string().url().max(4096).refine((value) => {
  const protocol = new URL(value).protocol
  return protocol === 'http:' || protocol === 'https:'
}, '只允许打开 http 或 https 地址')

function register<TSchema extends z.ZodType, TResult>(
  channel: string,
  schema: TSchema,
  listener: (input: z.output<TSchema>, event: IpcMainInvokeEvent) => TResult | Promise<TResult>
): void {
  ipcMain.removeHandler(channel)
  ipcMain.handle(channel, async (event, rawInput) => {
    const result = schema.safeParse(rawInput)
    if (!result.success) throw new Error(`请求参数无效：${z.prettifyError(result.error)}`)
    return await listener(result.data, event)
  })
}

const emptySchema = z.undefined()

export function registerIpcHandlers(
  database: LibraryDatabase,
  media: MediaService,
  backups: BackupService,
  paths: DataPaths
): void {
  register(IPC.entriesList, libraryQuerySchema.optional(), (query) => database.listEntries(query))
  register(IPC.entriesGet, z.object({ id: idSchema }).strict(), ({ id }) => database.getEntry(id))
  register(IPC.entriesCreate, entryCreateSchema.optional(), (input) => database.createEntry(input))
  register(IPC.entriesUpdate, z.object({ id: idSchema, input: entryUpdateSchema }).strict(), ({ id, input }) => database.updateEntry(id, input))
  register(IPC.entriesDuplicate, z.object({ id: idSchema }).strict(), ({ id }) => database.duplicateEntry(id))
  register(IPC.entriesRemove, z.object({ id: idSchema }).strict(), ({ id }) => media.removeEntry(id))
  register(IPC.entriesExportText, z.object({ id: idSchema }).strict(), async ({ id }) => {
    const entry = database.getEntry(id)
    if (!entry) throw new Error('提示词条目不存在')
    return await backups.exportText(entry)
  })
  register(IPC.entriesExportZip, z.object({ id: idSchema }).strict(), async ({ id }) => {
    const entry = database.getEntry(id)
    if (!entry) throw new Error('提示词条目不存在')
    return await backups.exportEntryZip(entry)
  })

  register(IPC.mediaChooseAndImport, z.object({ entryId: idSchema }).strict(), async ({ entryId }) => {
    const selection = await dialog.showOpenDialog({
      title: '导入参考媒体',
      properties: ['openFile', 'multiSelections'],
      filters: MEDIA_DIALOG_FILTERS
    })
    if (selection.canceled) return { imported: [], skipped: [] }
    return await media.importPaths(entryId, selection.filePaths)
  })
  register(IPC.mediaImportPaths, z.object({ entryId: idSchema, paths: z.array(z.string().min(1).max(32767)).max(200) }).strict(),
    ({ entryId, paths: inputPaths }) => media.importPaths(entryId, inputPaths))
  register(IPC.mediaReorder, z.object({ entryId: idSchema, mediaIds: z.array(idSchema).max(1000) }).strict(),
    ({ entryId, mediaIds }) => media.reorder(entryId, mediaIds))
  register(IPC.mediaRemove, z.object({ entryId: idSchema, mediaId: idSchema }).strict(),
    ({ entryId, mediaId }) => media.remove(entryId, mediaId))
  register(IPC.mediaSetCover, z.object({ entryId: idSchema, mediaId: nullableIdSchema }).strict(),
    ({ entryId, mediaId }) => media.setCover(entryId, mediaId))
  register(IPC.mediaUpdateMetadata, z.object({
    mediaId: idSchema,
    input: z.object({
      width: z.number().int().min(1).max(32768).optional(),
      height: z.number().int().min(1).max(32768).optional(),
      duration: z.number().min(0).max(86400).optional()
    }).strict()
  }).strict(), ({ mediaId, input }) => media.updateMetadata(mediaId, input))
  register(IPC.mediaSaveThumbnail, z.object({
    mediaId: idSchema,
    bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array, '缩略图数据无效')
  }).strict(), ({ mediaId, bytes }) => media.saveThumbnail(mediaId, bytes))
  register(IPC.mediaCopy, z.object({ mediaId: idSchema }).strict(), async ({ mediaId }) => {
    const asset = database.getMedia(mediaId)
    const resolved = media.resolveAssetPath(mediaId, false)
    if (!asset || !resolved) throw new Error('媒体文件不存在')
    await copyMediaToClipboard(resolved.path, asset.kind)
  })

  register(IPC.translationTranslate, z.object({
    entryId: idSchema,
    text: z.string().trim().min(1).max(200_000),
    field: z.enum(['positivePrompt', 'negativePrompt', 'startFramePrompt', 'endFramePrompt'])
  }).strict(), async ({ entryId, text, field }) => {
    if (!database.getEntry(entryId)) throw new Error('提示词条目不存在')
    const settings = database.getSettings()
    const mode = settings.translationTargetLanguage.trim() || 'auto-zh-en'
    const cached = database.getCachedTranslation(entryId, field, text, mode)
    if (cached !== null) return { text: cached, cached: true }
    const translated = await translatePrompt(settings, text, field, (input, init) => net.fetch(input, init))
    database.cacheTranslation(entryId, field, text, mode, translated, settings.translationModel.trim())
    if (mode === 'auto-zh-en') {
      database.cacheTranslation(entryId, field, translated, mode, text.trim(), settings.translationModel.trim())
    }
    return { text: translated, cached: false }
  })
  register(IPC.translationRecognizeImage, z.object({
    entryId: idSchema,
    mediaId: idSchema
  }).strict(), async ({ entryId, mediaId }) => {
    const entry = database.getEntry(entryId)
    const asset = database.getMedia(mediaId)
    if (!entry || !entry.media.some((item) => item.id === mediaId)) throw new Error('图片未关联到当前素材')
    if (!asset || asset.kind !== 'image') throw new Error('当前媒体不是图片')
    const settings = database.getSettings()
    const model = settings.imageRecognitionModel.trim()
    if (!model) throw new Error('请先配置识图模型')
    const cached = database.getCachedImagePrompt(mediaId, model)
    if (cached !== null) return { text: cached, cached: true }
    const original = media.resolveAssetPath(mediaId, false)
    if (!original) throw new Error('图片文件不存在')
    let source = original
    let bytes = await readFile(source.path)
    if (bytes.byteLength > 24 * 1024 * 1024) {
      const thumbnail = media.resolveAssetPath(mediaId, true)
      if (!thumbnail) throw new Error('图片过大，请先生成缩略图或压缩图片')
      source = thumbnail
      bytes = await readFile(source.path)
    }
    const prompt = await recognizeImagePrompt(settings, bytes, source.mimeType, (input, init) => net.fetch(input, init))
    database.cacheImagePrompt(mediaId, model, prompt)
    return { text: prompt, cached: false }
  })
  register(IPC.translationListModels, z.object({
    apiBaseUrl: z.string().trim().url().max(4096).refine((value) => ['http:', 'https:'].includes(new URL(value).protocol)),
    apiKey: z.string().max(4096)
  }).strict(), (input) => listTranslationModels(input, (url, init) => net.fetch(url, init)))

  ipcMain.removeAllListeners(IPC.mediaStartDrag)
  ipcMain.on(IPC.mediaStartDrag, (event, rawInput) => {
    try {
      const input = z.object({ mediaId: idSchema }).strict().safeParse(rawInput)
      if (!input.success) return
      const resolved = media.resolveAssetPath(input.data.mediaId, false)
      if (!resolved) return
      const thumbnail = media.resolveAssetPath(input.data.mediaId, true)
      startMediaDrag(event.sender, resolved.path, thumbnail?.path)
    } catch {
      // A failed native drag should leave the renderer running normally.
    }
  })

  register(IPC.categoriesList, emptySchema, () => database.listCategories())
  register(IPC.categoriesCreate, z.object({ name: z.string().trim().min(1).max(100), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).strict(),
    (input) => database.createCategory(input))
  register(IPC.categoriesUpdate, z.object({
    id: idSchema,
    input: z.object({ name: z.string().trim().min(1).max(100).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).strict()
  }).strict(), ({ id, input }) => database.updateCategory(id, input))
  register(IPC.categoriesRemove, z.object({ id: idSchema }).strict(), ({ id }) => database.removeCategory(id))

  register(IPC.tagsList, emptySchema, () => database.listTags())
  register(IPC.tagsRemove, z.object({ id: idSchema }).strict(), ({ id }) => database.removeTag(id))

  register(IPC.platformsList, emptySchema, () => database.listPlatforms())
  register(IPC.platformsCreate, z.object({
    name: z.string().trim().min(1).max(100), url: urlSchema, kind: platformKindSchema.optional()
  }).strict(), (input) => database.createPlatform(input))
  register(IPC.platformsUpdate, z.object({
    id: z.string().min(1).max(100),
    input: z.object({
      name: z.string().trim().min(1).max(100).optional(),
      url: urlSchema.optional(),
      kind: platformKindSchema.optional(),
      sortOrder: z.number().int().min(-100_000).max(100_000).optional()
    }).strict()
  }).strict(), ({ id, input }) => database.updatePlatform(id, input))
  register(IPC.platformsRemove, z.object({ id: z.string().min(1).max(100) }).strict(), ({ id }) => database.removePlatform(id))

  register(IPC.settingsGet, emptySchema, () => database.getSettings())
  register(IPC.settingsUpdate, z.object({
    theme: z.enum(['dark', 'light', 'system']).optional(),
    galleryDensity: z.enum(['compact', 'comfortable', 'large']).optional(),
    defaultKind: kindSchema.optional(),
    lastPlatformId: platformIdSchema.nullable().optional(),
    confirmBeforeDelete: z.boolean().optional(),
    translationApiBaseUrl: z.string().trim().max(4096).refine((value) => {
      if (!value) return true
      try {
        const protocol = new URL(value).protocol
        return protocol === 'http:' || protocol === 'https:'
      } catch {
        return false
      }
    }, '翻译接口地址必须是 http 或 https 地址').optional(),
    translationApiKey: z.string().max(4096).optional(),
    translationModel: z.string().trim().max(200).optional(),
    imageRecognitionModel: z.string().trim().max(200).optional(),
    translationTargetLanguage: z.string().trim().max(80).optional(),
    translationModeVersion: z.number().int().min(0).max(100).optional()
  }).strict(), (input) => database.updateSettings(input))

  register(IPC.backupsCreate, emptySchema, () => backups.chooseAndCreateBackup())
  register(IPC.backupsRestore, emptySchema, () => backups.chooseAndRestoreBackup())

  register(IPC.dialogsChooseFiles, z.object({
    filters: z.array(z.object({
      name: z.string().min(1).max(100),
      extensions: z.array(z.string().regex(/^[a-zA-Z0-9]+$/)).min(1).max(100)
    }).strict()).max(20).optional()
  }).strict().optional(), async (input) => {
    const selection = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: input?.filters
    })
    return selection.canceled ? [] : selection.filePaths
  })

  register(IPC.systemCopyText, z.object({ text: z.string().max(2_000_000) }).strict(), ({ text }) => clipboard.writeText(text))
  register(IPC.systemCopyAndOpen, z.object({ text: z.string().max(2_000_000), url: urlSchema }).strict(), async ({ text, url }) => {
    clipboard.writeText(text)
    await shell.openExternal(url)
  })
  register(IPC.systemOpenExternal, z.object({ url: urlSchema }).strict(), ({ url }) => shell.openExternal(url))
  register(IPC.systemGetDataRoot, emptySchema, () => paths.root)
  register(IPC.systemGetAppVersion, emptySchema, () => app.getVersion())
  register(IPC.systemMinimize, emptySchema, (_input, event) => BrowserWindow.fromWebContents(event.sender)?.minimize())
  register(IPC.systemMaximize, emptySchema, (_input, event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  register(IPC.systemClose, emptySchema, (_input, event) => BrowserWindow.fromWebContents(event.sender)?.close())
}
