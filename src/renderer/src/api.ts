import type {
  Category,
  Entry,
  EntryCreateInput,
  EntrySummary,
  EntryUpdateInput,
  ImportMediaResult,
  LibraryQuery,
  MediaAsset,
  ModelCatalog,
  PageResult,
  Platform,
  ImagePromptResult,
  PromptTranslationField,
  PromptTranslationResult,
  Settings,
  Tag
} from '../../shared/models'

export interface BootstrapData {
  page: PageResult<EntrySummary>
  categories: Category[]
  tags: Tag[]
  platforms: Platform[]
  settings: Settings
}

function entryUpdateInput(entry: Entry): EntryUpdateInput {
  return {
    title: entry.title,
    kind: entry.kind,
    positivePrompt: entry.positivePrompt,
    negativePrompt: entry.negativePrompt,
    categoryId: entry.categoryId,
    tagNames: entry.tags.map((tag) => tag.name),
    platformId: entry.platformId,
    model: entry.model,
    notes: entry.notes,
    favorite: entry.favorite,
    imageParameters: entry.imageParameters,
    videoParameters: entry.videoParameters,
    expectedVersion: entry.version
  }
}

async function syncCategories(previous: Category[], next: Category[]): Promise<Category[]> {
  const previousById = new Map(previous.map((item) => [item.id, item]))
  const nextIds = new Set(next.map((item) => item.id))

  for (const category of previous) {
    if (!nextIds.has(category.id)) await window.promptAssistant.categories.remove(category.id)
  }
  for (const category of next) {
    const existing = previousById.get(category.id)
    if (!existing) {
      await window.promptAssistant.categories.create({ name: category.name, color: category.color })
    } else if (existing.name !== category.name || existing.color !== category.color) {
      await window.promptAssistant.categories.update(category.id, { name: category.name, color: category.color })
    }
  }
  return window.promptAssistant.categories.list()
}

async function syncPlatforms(previous: Platform[], next: Platform[]): Promise<Platform[]> {
  const previousById = new Map(previous.map((item) => [item.id, item]))
  const nextIds = new Set(next.map((item) => item.id))

  for (const platform of previous) {
    if (!platform.builtin && !nextIds.has(platform.id)) await window.promptAssistant.platforms.remove(platform.id)
  }
  for (const platform of next) {
    const existing = previousById.get(platform.id)
    if (!existing) {
      await window.promptAssistant.platforms.create({ name: platform.name, url: platform.url, kind: platform.kind })
    } else if (
      existing.name !== platform.name ||
      existing.url !== platform.url ||
      existing.kind !== platform.kind ||
      existing.sortOrder !== platform.sortOrder
    ) {
      await window.promptAssistant.platforms.update(platform.id, {
        name: platform.name,
        url: platform.url,
        kind: platform.kind,
        sortOrder: platform.sortOrder
      })
    }
  }
  return window.promptAssistant.platforms.list()
}

export const gateway = {
  async initialize(): Promise<BootstrapData> {
    const [page, categories, tags, platforms, settings] = await Promise.all([
      window.promptAssistant.entries.list({ page: 1, pageSize: 200, sort: 'updated-desc' }),
      window.promptAssistant.categories.list(),
      window.promptAssistant.tags.list(),
      window.promptAssistant.platforms.list(),
      window.promptAssistant.settings.get()
    ])
    return { page, categories, tags, platforms, settings }
  },

  listEntries(query: LibraryQuery): Promise<PageResult<EntrySummary>> {
    return window.promptAssistant.entries.list(query)
  },

  getEntry(id: string): Promise<Entry | null> {
    return window.promptAssistant.entries.get(id)
  },

  createEntry(input: EntryCreateInput): Promise<Entry> {
    return window.promptAssistant.entries.create(input)
  },

  updateEntry(entry: Entry): Promise<Entry> {
    return window.promptAssistant.entries.update(entry.id, entryUpdateInput(entry))
  },

  deleteEntry(id: string): Promise<void> {
    return window.promptAssistant.entries.remove(id)
  },

  duplicateEntry(id: string): Promise<Entry> {
    return window.promptAssistant.entries.duplicate(id)
  },

  importMedia(entryId: string): Promise<ImportMediaResult> {
    return window.promptAssistant.media.chooseAndImport(entryId)
  },

  chooseMediaPaths(): Promise<string[]> {
    return window.promptAssistant.dialogs.chooseFiles([
      { name: '图片与视频', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'mp4', 'webm'] }
    ])
  },

  importMediaPaths(entryId: string, paths: string[]): Promise<ImportMediaResult> {
    return window.promptAssistant.media.importPaths(entryId, paths)
  },

  importDroppedMedia(entryId: string, files: File[]): Promise<ImportMediaResult> {
    const paths = files.map((file) => window.promptAssistant.media.getPathForFile(file)).filter(Boolean)
    if (paths.length === 0) return Promise.reject(new Error('无法读取拖入文件的路径，请使用“导入”按钮'))
    return window.promptAssistant.media.importPaths(entryId, paths)
  },

  removeMedia(entryId: string, mediaId: string): Promise<MediaAsset[]> {
    return window.promptAssistant.media.remove(entryId, mediaId)
  },

  setCover(entryId: string, mediaId: string): Promise<MediaAsset[]> {
    return window.promptAssistant.media.setCover(entryId, mediaId)
  },

  reorderMedia(entryId: string, mediaIds: string[]): Promise<MediaAsset[]> {
    return window.promptAssistant.media.reorder(entryId, mediaIds)
  },

  updateMediaMetadata(mediaId: string, input: { width?: number; height?: number; duration?: number }): Promise<MediaAsset> {
    return window.promptAssistant.media.updateMetadata(mediaId, input)
  },

  saveThumbnail(mediaId: string, bytes: Uint8Array): Promise<MediaAsset> {
    return window.promptAssistant.media.saveThumbnail(mediaId, bytes)
  },

  copyMedia(mediaId: string): Promise<void> {
    return window.promptAssistant.media.copy(mediaId)
  },

  startMediaDrag(mediaId: string): void {
    window.promptAssistant.media.startDrag(mediaId)
  },

  translatePrompt(entryId: string, text: string, field: PromptTranslationField): Promise<PromptTranslationResult> {
    return window.promptAssistant.translation.translate(entryId, text, field)
  },

  recognizeImage(entryId: string, mediaId: string): Promise<ImagePromptResult> {
    return window.promptAssistant.translation.recognizeImage(entryId, mediaId)
  },

  listTranslationModels(input: { apiBaseUrl: string; apiKey: string }): Promise<ModelCatalog> {
    return window.promptAssistant.translation.listModels(input)
  },

  saveSettings(settings: Settings): Promise<Settings> {
    return window.promptAssistant.settings.update(settings)
  },

  saveCategories(previous: Category[], next: Category[]): Promise<Category[]> {
    return syncCategories(previous, next)
  },

  createCategory(name: string, color?: string): Promise<Category> {
    return window.promptAssistant.categories.create({ name, color })
  },

  listTags(): Promise<Tag[]> {
    return window.promptAssistant.tags.list()
  },

  savePlatforms(previous: Platform[], next: Platform[]): Promise<Platform[]> {
    return syncPlatforms(previous, next)
  },

  copyAndOpen(text: string, platform: Platform | null): Promise<void> {
    if (!platform) return window.promptAssistant.system.copyText(text)
    return window.promptAssistant.system.copyAndOpen(text, platform.url)
  },

  copyText(text: string): Promise<void> {
    return window.promptAssistant.system.copyText(text)
  },

  exportEntry(id: string): Promise<string | null> {
    return window.promptAssistant.entries.exportZip(id)
  },

  createBackup(): Promise<string | null> {
    return window.promptAssistant.backups.create()
  },

  restoreBackup(): Promise<boolean> {
    return window.promptAssistant.backups.restore()
  },

  windowAction(action: 'minimize' | 'maximize' | 'close'): Promise<void> {
    return window.promptAssistant.system[action]()
  }
}
