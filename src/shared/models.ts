export type EntryKind = 'image' | 'video'

export type ThemeMode = 'dark' | 'light' | 'system'

export type PromptTranslationField = 'positivePrompt' | 'negativePrompt' | 'startFramePrompt' | 'endFramePrompt'

export interface ModelCatalog {
  all: string[]
  text: string[]
  vision: string[]
}

export interface PromptTranslationResult {
  text: string
  cached: boolean
}

export interface ImagePromptResult {
  text: string
  cached: boolean
}

export interface ImageParameters {
  aspectRatio: string
  width: number | null
  height: number | null
  style: string
  sampler: string
  steps: number | null
  cfgScale: number | null
  seed: string
}

export interface VideoParameters {
  aspectRatio: string
  duration: number | null
  fps: number | null
  cameraMotion: string
  motionStrength: number | null
  startFramePrompt: string
  endFramePrompt: string
}

export interface Category {
  id: string
  name: string
  color: string
  createdAt: string
  updatedAt: string
}

export interface Tag {
  id: string
  name: string
  createdAt: string
}

export interface Platform {
  id: string
  name: string
  url: string
  kind: EntryKind | 'both'
  sortOrder: number
  builtin: boolean
  createdAt: string
  updatedAt: string
}

export type MediaKind = 'image' | 'video'

export interface MediaAsset {
  id: string
  kind: MediaKind
  originalName: string
  mimeType: string
  byteSize: number
  sha256: string
  width: number | null
  height: number | null
  duration: number | null
  relativePath: string
  thumbnailRelativePath: string | null
  mediaUrl: string
  thumbnailUrl: string | null
  createdAt: string
  position: number
  isCover: boolean
}

export interface EntryCover {
  entryId: string
  mediaId: string | null
  media: MediaAsset | null
}

export interface Entry {
  id: string
  title: string
  kind: EntryKind
  positivePrompt: string
  negativePrompt: string
  categoryId: string | null
  category: Category | null
  tags: Tag[]
  platformId: string | null
  platform: Platform | null
  model: string
  notes: string
  favorite: boolean
  imageParameters: ImageParameters
  videoParameters: VideoParameters
  media: MediaAsset[]
  coverMediaId: string | null
  version: number
  createdAt: string
  updatedAt: string
}

export interface EntrySummary {
  id: string
  title: string
  kind: EntryKind
  positivePrompt: string
  category: Category | null
  tags: Tag[]
  favorite: boolean
  cover: MediaAsset | null
  mediaCount: number
  createdAt: string
  updatedAt: string
}

export interface EntryCreateInput {
  title?: string
  kind?: EntryKind
  positivePrompt?: string
  negativePrompt?: string
  categoryId?: string | null
  tagNames?: string[]
  platformId?: string | null
  model?: string
  notes?: string
  favorite?: boolean
  imageParameters?: Partial<ImageParameters>
  videoParameters?: Partial<VideoParameters>
}

export interface EntryUpdateInput extends EntryCreateInput {
  expectedVersion?: number
}

export type LibrarySort = 'updated-desc' | 'updated-asc' | 'created-desc' | 'title-asc'

export interface LibraryQuery {
  search?: string
  categoryId?: string | null
  uncategorized?: boolean
  tagIds?: string[]
  favorite?: boolean
  kind?: EntryKind
  page?: number
  pageSize?: number
  sort?: LibrarySort
}

export interface PageResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface GalleryState {
  query: LibraryQuery
  density: 'compact' | 'comfortable' | 'large'
  scrollTop: number
}

export interface Settings {
  theme: ThemeMode
  galleryDensity: GalleryState['density']
  defaultKind: EntryKind
  lastPlatformId: string | null
  confirmBeforeDelete: boolean
  translationApiBaseUrl: string
  translationApiKey: string
  translationModel: string
  imageRecognitionModel: string
  translationTargetLanguage: string
  translationModeVersion: number
}

export interface BackupManifest {
  format: 'prompt-assistant-backup'
  version: 1
  appVersion: string
  createdAt: string
}

export interface ImportMediaResult {
  imported: MediaAsset[]
  skipped: Array<{ path: string; reason: string }>
}

export interface DialogFilter {
  name: string
  extensions: string[]
}

export interface PromptAssistantApi {
  entries: {
    list(query?: LibraryQuery): Promise<PageResult<EntrySummary>>
    get(id: string): Promise<Entry | null>
    create(input?: EntryCreateInput): Promise<Entry>
    update(id: string, input: EntryUpdateInput): Promise<Entry>
    duplicate(id: string): Promise<Entry>
    remove(id: string): Promise<void>
    exportText(id: string): Promise<string | null>
    exportZip(id: string): Promise<string | null>
  }
  library: {
    query(query?: LibraryQuery): Promise<PageResult<EntrySummary>>
  }
  gallery: {
    query(query?: LibraryQuery): Promise<PageResult<EntrySummary>>
  }
  media: {
    getPathForFile(file: File): string
    chooseAndImport(entryId: string): Promise<ImportMediaResult>
    importPaths(entryId: string, paths: string[]): Promise<ImportMediaResult>
    reorder(entryId: string, mediaIds: string[]): Promise<MediaAsset[]>
    remove(entryId: string, mediaId: string): Promise<MediaAsset[]>
    setCover(entryId: string, mediaId: string | null): Promise<MediaAsset[]>
    updateMetadata(mediaId: string, input: { width?: number; height?: number; duration?: number }): Promise<MediaAsset>
    saveThumbnail(mediaId: string, bytes: Uint8Array): Promise<MediaAsset>
    copy(mediaId: string): Promise<void>
    startDrag(mediaId: string): void
  }
  translation: {
    translate(entryId: string, text: string, field: PromptTranslationField): Promise<PromptTranslationResult>
    recognizeImage(entryId: string, mediaId: string): Promise<ImagePromptResult>
    listModels(input: { apiBaseUrl: string; apiKey: string }): Promise<ModelCatalog>
  }
  categories: {
    list(): Promise<Category[]>
    create(input: { name: string; color?: string }): Promise<Category>
    update(id: string, input: { name?: string; color?: string }): Promise<Category>
    remove(id: string): Promise<void>
  }
  tags: {
    list(): Promise<Tag[]>
    remove(id: string): Promise<void>
  }
  platforms: {
    list(): Promise<Platform[]>
    create(input: { name: string; url: string; kind?: EntryKind | 'both' }): Promise<Platform>
    update(id: string, input: { name?: string; url?: string; kind?: EntryKind | 'both'; sortOrder?: number }): Promise<Platform>
    remove(id: string): Promise<void>
  }
  settings: {
    get(): Promise<Settings>
    update(input: Partial<Settings>): Promise<Settings>
  }
  backups: {
    create(): Promise<string | null>
    restore(): Promise<boolean>
  }
  dialogs: {
    chooseFiles(filters?: DialogFilter[]): Promise<string[]>
  }
  system: {
    copyText(text: string): Promise<void>
    copyAndOpen(text: string, url: string): Promise<void>
    openExternal(url: string): Promise<void>
    getDataRoot(): Promise<string>
    getAppVersion(): Promise<string>
    minimize(): Promise<void>
    maximize(): Promise<void>
    close(): Promise<void>
  }
}

export const DEFAULT_IMAGE_PARAMETERS: ImageParameters = {
  aspectRatio: '1:1',
  width: null,
  height: null,
  style: '',
  sampler: '',
  steps: null,
  cfgScale: null,
  seed: ''
}

export const DEFAULT_VIDEO_PARAMETERS: VideoParameters = {
  aspectRatio: '16:9',
  duration: null,
  fps: null,
  cameraMotion: '',
  motionStrength: null,
  startFramePrompt: '',
  endFramePrompt: ''
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  galleryDensity: 'comfortable',
  defaultKind: 'image',
  lastPlatformId: null,
  confirmBeforeDelete: true,
  translationApiBaseUrl: 'https://api.openai.com/v1',
  translationApiKey: '',
  translationModel: 'gpt-4.1-mini',
  imageRecognitionModel: 'gpt-4.1-mini',
  translationTargetLanguage: 'auto-zh-en',
  translationModeVersion: 0
}
