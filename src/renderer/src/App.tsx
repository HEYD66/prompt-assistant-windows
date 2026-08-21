import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Database, RefreshCw } from 'lucide-react'
import {
  DEFAULT_SETTINGS,
  type Category,
  type Entry,
  type EntryCreateInput,
  type EntryKind,
  type EntrySummary,
  type GalleryState,
  type LibraryQuery,
  type Platform,
  type PromptTranslationField,
  type Settings,
  type Tag
} from '../../shared/models'
import { formatCompletePrompt } from '../../shared/prompt-format'
import { gateway } from './api'
import { ConfirmDialog, ImagePromptDialog, SettingsDialog } from './components/Dialogs'
import { CreateEntryDialog } from './components/CreateEntryDialog'
import { DetailBar } from './components/DetailBar'
import { EditorForm } from './components/EditorForm'
import { GalleryView } from './components/GalleryView'
import { MediaStage } from './components/MediaStage'
import { ToastRegion, type ToastItem } from './components/ToastRegion'
import { TopBar } from './components/TopBar'
import type { SaveStatus, WorkspaceView } from './ui-types'

type SettingsTab = 'general' | 'translation' | 'categories' | 'platforms' | 'backup'
type GalleryDensity = GalleryState['density']

interface CreateRequest {
  mode: 'new' | 'import'
  paths: string[]
  initialTitle: string
  initialKind: EntryKind
}

function mediaNameFromPath(path: string): string {
  const fileName = path.split(/[\\/]/).pop() ?? ''
  return fileName.replace(/\.[^.]+$/, '')
}

function mediaKindFromPath(path: string, fallback: EntryKind): EntryKind {
  return /\.(mp4|webm)$/i.test(path) ? 'video' : /\.(jpe?g|png|webp|gif|avif)$/i.test(path) ? 'image' : fallback
}

function describeError(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '操作未完成，请重试'
}

function entryToSummary(entry: Entry): EntrySummary {
  return {
    id: entry.id,
    title: entry.title,
    kind: entry.kind,
    positivePrompt: entry.positivePrompt,
    category: entry.category,
    tags: entry.tags,
    favorite: entry.favorite,
    cover: entry.media.find((media) => media.id === entry.coverMediaId) ?? entry.media[0] ?? null,
    mediaCount: entry.media.length,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt
  }
}

export default function App(): React.JSX.Element {
  const [entries, setEntries] = useState<EntrySummary[]>([])
  const [totalEntries, setTotalEntries] = useState(0)
  const [page, setPage] = useState(1)
  const [categories, setCategories] = useState<Category[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [platforms, setPlatforms] = useState<Platform[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [view, setView] = useState<WorkspaceView>('gallery')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draftEntry, setDraftEntry] = useState<Entry | null>(null)
  const [activeMediaId, setActiveMediaId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [activeTagId, setActiveTagId] = useState<string | null>(null)
  const [kindFilter, setKindFilter] = useState<EntryKind | 'all'>('image')
  const [favoriteOnly, setFavoriteOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [initializationError, setInitializationError] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const [mediaBusy, setMediaBusy] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general')
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[]>([])
  const [createRequest, setCreateRequest] = useState<CreateRequest | null>(null)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [editSequence, setEditSequence] = useState(0)
  const [translatingField, setTranslatingField] = useState<PromptTranslationField | null>(null)
  const [recognizingMediaId, setRecognizingMediaId] = useState<string | null>(null)
  const [imagePromptPreview, setImagePromptPreview] = useState<{ text: string; cached: boolean } | null>(null)

  const draftRef = useRef<Entry | null>(null)
  const editSequenceRef = useRef(0)
  const galleryScrollRef = useRef(0)
  const toastIdRef = useRef(0)
  const queryRequestRef = useRef(0)
  const selectionRequestRef = useRef(0)
  const initializedRef = useRef(false)
  const dirtyRef = useRef(false)

  const pushToast = useCallback((type: ToastItem['type'], message: string): void => {
    const id = ++toastIdRef.current
    setToasts((current) => [...current, { id, type, message }].slice(-4))
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 3600)
  }, [])

  const refreshTags = useCallback(async (): Promise<void> => {
    const nextTags = await gateway.listTags()
    setTags(nextTags)
    setActiveTagId((current) => current && nextTags.some((tag) => tag.id === current) ? current : null)
  }, [])

  const selectEntry = useCallback(async (id: string): Promise<void> => {
    if (draftRef.current?.id === id) return
    if (dirtyRef.current && draftRef.current) {
      setSaveStatus('saving')
      try {
        const saved = await gateway.updateEntry(draftRef.current)
        setEntries((current) => current.map((item) => item.id === saved.id ? entryToSummary(saved) : item))
        dirtyRef.current = false
      } catch (error) {
        setSaveStatus('error')
        pushToast('error', describeError(error))
        return
      }
    }
    const request = ++selectionRequestRef.current
    setSelectedId(id)
    setDraftEntry(null)
    draftRef.current = null
    setSaveStatus('idle')
    try {
      const entry = await gateway.getEntry(id)
      if (request !== selectionRequestRef.current || !entry) return
      setDraftEntry(entry)
      draftRef.current = entry
      setActiveMediaId(entry.coverMediaId ?? entry.media[0]?.id ?? null)
    } catch (error) {
      if (request === selectionRequestRef.current) pushToast('error', describeError(error))
    }
  }, [pushToast])

  const initialize = useCallback(async (): Promise<void> => {
    setLoading(true)
    setInitializationError(null)
    try {
      const data = await gateway.initialize()
      setEntries(data.page.items)
      setTotalEntries(data.page.total)
      setPage(data.page.page)
      setCategories(data.categories)
      setTags(data.tags)
      setPlatforms(data.platforms)
      const nextSettings = data.settings.translationModeVersion < 1
        ? { ...data.settings, translationTargetLanguage: 'auto-zh-en', translationModeVersion: 1 }
        : data.settings
      setSettings(nextSettings)
      if (nextSettings !== data.settings) void gateway.saveSettings(nextSettings).catch(() => undefined)
      initializedRef.current = true
      setSelectedId(null)
      setDraftEntry(null)
      draftRef.current = null
      setActiveMediaId(null)
    } catch (error) {
      setInitializationError(describeError(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void initialize()
  }, [initialize])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)')
    const applyTheme = (): void => {
      const effective = settings.theme === 'system' ? (mediaQuery.matches ? 'light' : 'dark') : settings.theme
      document.documentElement.dataset.theme = effective
      document.documentElement.style.colorScheme = effective
    }
    applyTheme()
    mediaQuery.addEventListener('change', applyTheme)
    return () => mediaQuery.removeEventListener('change', applyTheme)
  }, [settings.theme])

  const libraryQuery = useMemo<LibraryQuery>(() => ({
    search: query.trim() || undefined,
    categoryId: categoryId && categoryId !== '__uncategorized__' ? categoryId : undefined,
    uncategorized: categoryId === '__uncategorized__' || undefined,
    tagIds: activeTagId ? [activeTagId] : undefined,
    kind: kindFilter === 'all' ? undefined : kindFilter,
    favorite: favoriteOnly || undefined,
    page: 1,
    pageSize: 200,
    sort: 'updated-desc'
  }), [activeTagId, categoryId, favoriteOnly, kindFilter, query])

  useEffect(() => {
    if (!initializedRef.current) return
    const request = ++queryRequestRef.current
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const result = await gateway.listEntries(libraryQuery)
        if (request !== queryRequestRef.current) return
        setEntries(result.items)
        setTotalEntries(result.total)
        setPage(result.page)
      } catch (error) {
        if (request === queryRequestRef.current) pushToast('error', describeError(error))
      } finally {
        if (request === queryRequestRef.current) setLoading(false)
      }
    }, 180)
    return () => window.clearTimeout(timer)
  }, [libraryQuery, pushToast])

  const loadMore = async (): Promise<void> => {
    if (loadingMore || entries.length >= totalEntries) return
    setLoadingMore(true)
    try {
      const nextPage = page + 1
      const result = await gateway.listEntries({ ...libraryQuery, page: nextPage })
      setEntries((current) => [...current, ...result.items.filter((item) => !current.some((existing) => existing.id === item.id))])
      setPage(result.page)
      setTotalEntries(result.total)
    } catch (error) {
      pushToast('error', describeError(error))
    } finally {
      setLoadingMore(false)
    }
  }

  const persistDraft = useCallback(async (entry: Entry, sequence: number): Promise<void> => {
    setSaveStatus('saving')
    try {
      const saved = await gateway.updateEntry(entry)
      setEntries((current) => {
        const summary = entryToSummary(saved)
        const exists = current.some((item) => item.id === saved.id)
        return (exists ? current.map((item) => item.id === saved.id ? summary : item) : [summary, ...current])
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      })
      void refreshTags().catch(() => undefined)
      if (draftRef.current?.id === saved.id && editSequenceRef.current === sequence) {
        draftRef.current = saved
        setDraftEntry(saved)
        setSaveStatus('saved')
        dirtyRef.current = false
      } else if (draftRef.current?.id === saved.id) {
        setSaveStatus('dirty')
        dirtyRef.current = true
      }
    } catch (error) {
      if (draftRef.current?.id === entry.id && editSequenceRef.current === sequence) setSaveStatus('error')
      dirtyRef.current = true
      pushToast('error', describeError(error))
    }
  }, [pushToast, refreshTags])

  useEffect(() => {
    if (saveStatus !== 'dirty' || !draftRef.current) return
    const entry = draftRef.current
    const sequence = editSequence
    const timer = window.setTimeout(() => void persistDraft(entry, sequence), 600)
    return () => window.clearTimeout(timer)
  }, [editSequence, persistDraft, saveStatus])

  const createEntry = useCallback(async (input: EntryCreateInput = {}): Promise<Entry | null> => {
    try {
      const created = await gateway.createEntry({
        kind: input.kind ?? settings.defaultKind,
        title: input.title ?? '',
        ...input
      })
      setEntries((current) => [entryToSummary(created), ...current])
      setTotalEntries((current) => current + 1)
      setKindFilter(created.kind)
      setSelectedId(null)
      setDraftEntry(null)
      draftRef.current = null
      setActiveMediaId(null)
      setSaveStatus('idle')
      dirtyRef.current = false
      galleryScrollRef.current = 0
      setView('gallery')
      void refreshTags().catch(() => undefined)
      window.setTimeout(() => document.querySelector<HTMLElement>('.gallery-view')?.scrollTo({ top: 0 }), 0)
      return created
    } catch (error) {
      pushToast('error', describeError(error))
      return null
    }
  }, [pushToast, refreshTags, settings.defaultKind])

  const openCreateDialog = useCallback((): void => {
    setCreateRequest({
      mode: 'new',
      paths: [],
      initialTitle: '',
      initialKind: settings.defaultKind
    })
  }, [settings.defaultKind])

  const openImportDialog = useCallback(async (): Promise<void> => {
    try {
      const paths = await gateway.chooseMediaPaths()
      if (paths.length === 0) return
      setCreateRequest({
        mode: 'import',
        paths,
        initialTitle: mediaNameFromPath(paths[0] ?? ''),
        initialKind: mediaKindFromPath(paths[0] ?? '', settings.defaultKind)
      })
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }, [pushToast, settings.defaultKind])

  const createCategory = async (name: string): Promise<Category> => {
    const existing = categories.find((category) => category.name.toLocaleLowerCase() === name.toLocaleLowerCase())
    if (existing) return existing
    try {
      const colors = ['#5c9dff', '#5fc6a9', '#efb657', '#f07e75', '#ad8bf4', '#82b4c8']
      const created = await gateway.createCategory(name, colors[categories.length % colors.length])
      setCategories((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')))
      return created
    } catch (error) {
      pushToast('error', describeError(error))
      throw error
    }
  }

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && query) {
        setQuery('')
        return
      }
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault()
        document.querySelector<HTMLInputElement>('[data-search-input]')?.focus()
      } else if (event.key.toLocaleLowerCase() === 'n') {
        event.preventDefault()
        openCreateDialog()
      } else if (event.key.toLocaleLowerCase() === 's' && draftRef.current) {
        event.preventDefault()
        void persistDraft(draftRef.current, editSequenceRef.current)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [openCreateDialog, persistDraft, query])

  const hasFilters = Boolean(query || categoryId || activeTagId || favoriteOnly)

  const clearFilters = (): void => {
    setQuery('')
    setCategoryId(null)
    setActiveTagId(null)
    setKindFilter('all')
    setFavoriteOnly(false)
  }

  const patchDraft = (patch: Partial<Entry>): void => {
    const current = draftRef.current
    if (!current) return
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() }
    const sequence = editSequenceRef.current + 1
    editSequenceRef.current = sequence
    draftRef.current = next
    setDraftEntry(next)
    setEntries((items) => items.map((item) => item.id === next.id ? entryToSummary(next) : item))
    setSaveStatus('dirty')
    dirtyRef.current = true
    setEditSequence(sequence)
  }

  const toggleFavorite = async (entry: EntrySummary | Entry): Promise<void> => {
    if (entry.id === draftRef.current?.id) {
      patchDraft({ favorite: !entry.favorite })
      return
    }
    try {
      const full = await gateway.getEntry(entry.id)
      if (!full) throw new Error('找不到这条提示词')
      const saved = await gateway.updateEntry({ ...full, favorite: !full.favorite })
      setEntries((current) => current.map((item) => item.id === saved.id ? entryToSummary(saved) : item))
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }

  const duplicateEntry = async (id: string): Promise<void> => {
    try {
      const created = await gateway.duplicateEntry(id)
      setEntries((current) => [entryToSummary(created), ...current])
      setTotalEntries((current) => current + 1)
      void refreshTags().catch(() => undefined)
      pushToast('success', '已创建副本')
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }

  const renameEntry = async (id: string, title: string): Promise<void> => {
    const normalized = title.trim()
    if (!normalized) throw new Error('素材名称不能为空')
    try {
      const currentDraft = draftRef.current?.id === id ? draftRef.current : null
      const source = currentDraft ?? await gateway.getEntry(id)
      if (!source) throw new Error('找不到这条素材')
      const saved = await gateway.updateEntry({ ...source, title: normalized })
      setEntries((current) => current.map((entry) => entry.id === id ? entryToSummary(saved) : entry))
      if (currentDraft) {
        const sequence = editSequenceRef.current + 1
        editSequenceRef.current = sequence
        setEditSequence(sequence)
        draftRef.current = saved
        setDraftEntry(saved)
        dirtyRef.current = false
        setSaveStatus('saved')
      }
      pushToast('success', '素材已重命名')
    } catch (error) {
      pushToast('error', describeError(error))
      throw error
    }
  }

  const bulkChangeCategory = async (ids: string[], nextCategoryId: string | null): Promise<void> => {
    try {
      const savedEntries: Entry[] = []
      for (const id of ids) {
        const entry = await gateway.getEntry(id)
        if (entry) savedEntries.push(await gateway.updateEntry({ ...entry, categoryId: nextCategoryId }))
      }
      const savedById = new Map(savedEntries.map((entry) => [entry.id, entry]))
      setEntries((current) => current.map((entry) => {
        const saved = savedById.get(entry.id)
        return saved ? entryToSummary(saved) : entry
      }))
      pushToast('success', `已更新 ${savedEntries.length} 项素材的主分类`)
    } catch (error) {
      pushToast('error', describeError(error))
      throw error
    }
  }

  const bulkAddTag = async (ids: string[], tagName: string): Promise<void> => {
    try {
      const savedEntries: Entry[] = []
      for (const id of ids) {
        const entry = await gateway.getEntry(id)
        if (!entry || entry.tags.some((tag) => tag.name.toLocaleLowerCase() === tagName.toLocaleLowerCase())) continue
        const tag: Tag = { id: `draft-${tagName}`, name: tagName, createdAt: new Date().toISOString() }
        savedEntries.push(await gateway.updateEntry({ ...entry, tags: [...entry.tags, tag] }))
      }
      const savedById = new Map(savedEntries.map((entry) => [entry.id, entry]))
      setEntries((current) => current.map((entry) => {
        const saved = savedById.get(entry.id)
        return saved ? entryToSummary(saved) : entry
      }))
      await refreshTags()
      pushToast('success', savedEntries.length ? `已为 ${savedEntries.length} 项素材添加标签` : '所选素材已包含该标签')
    } catch (error) {
      pushToast('error', describeError(error))
      throw error
    }
  }

  const deleteEntries = async (ids: string[]): Promise<void> => {
    const uniqueIds = [...new Set(ids)]
    try {
      for (const id of uniqueIds) await gateway.deleteEntry(id)
      await refreshTags()
      const deletedIds = new Set(uniqueIds)
      setEntries((current) => current.filter((entry) => !deletedIds.has(entry.id)))
      setTotalEntries((current) => Math.max(0, current - uniqueIds.length))
      if (selectedId && deletedIds.has(selectedId)) {
        setSelectedId(null)
        setDraftEntry(null)
        draftRef.current = null
        setActiveMediaId(null)
        setSaveStatus('idle')
        dirtyRef.current = false
        setView('gallery')
        window.setTimeout(() => document.querySelector<HTMLElement>('.gallery-view')?.scrollTo({ top: galleryScrollRef.current }), 0)
      }
      pushToast('success', uniqueIds.length === 1 ? '素材已删除' : `已删除 ${uniqueIds.length} 项素材`)
    } catch (error) {
      pushToast('error', describeError(error))
    } finally {
      setDeleteTargetIds([])
    }
  }

  const requestDelete = (id: string): void => {
    if (settings.confirmBeforeDelete) setDeleteTargetIds([id])
    else void deleteEntries([id])
  }

  const requestBulkDelete = async (ids: string[]): Promise<void> => {
    if (settings.confirmBeforeDelete) {
      setDeleteTargetIds(ids)
      return
    }
    await deleteEntries(ids)
  }

  const refreshEntry = async (id: string, preferredMediaId?: string): Promise<void> => {
    const updated = await gateway.getEntry(id)
    if (!updated) throw new Error('找不到这条提示词')
    setEntries((current) => current.map((item) => item.id === id ? entryToSummary(updated) : item))
    if (selectedId === id || draftRef.current?.id === id) {
      setDraftEntry(updated)
      draftRef.current = updated
      setActiveMediaId(preferredMediaId ?? updated.coverMediaId ?? updated.media[0]?.id ?? null)
      setSaveStatus('idle')
    }
  }

  const importMedia = async (attachToCurrent: boolean): Promise<void> => {
    if (!attachToCurrent) {
      await openImportDialog()
      return
    }
    setMediaBusy(true)
    try {
      const target = draftRef.current
      if (!target) return
      let importedId: string | undefined
      const result = await gateway.importMedia(target.id)
      importedId = result.imported.at(-1)?.id
      if (result.skipped.length) pushToast('info', `${result.skipped.length} 个文件未导入`)
      await refreshEntry(target.id, importedId)
    } catch (error) {
      pushToast('error', describeError(error))
    } finally {
      setMediaBusy(false)
    }
  }

  const confirmCreate = async (input: EntryCreateInput): Promise<void> => {
    const request = createRequest
    if (!request) return
    const target = await createEntry(input)
    if (!target) return
    if (request.paths.length > 0) {
      setMediaBusy(true)
      try {
        const result = await gateway.importMediaPaths(target.id, request.paths)
        await refreshEntry(target.id, result.imported.at(-1)?.id)
        if (result.skipped.length) pushToast('info', `${result.skipped.length} 个文件未导入`)
      } catch (error) {
        pushToast('error', describeError(error))
      } finally {
        setMediaBusy(false)
      }
    }
    setCreateRequest(null)
    await refreshTags()
  }

  const importDroppedMedia = async (files: File[]): Promise<void> => {
    if (!draftRef.current) return
    setMediaBusy(true)
    try {
      const entryId = draftRef.current.id
      const result = await gateway.importDroppedMedia(entryId, files)
      await refreshEntry(entryId, result.imported.at(-1)?.id)
      if (result.skipped.length) pushToast('info', `${result.skipped.length} 个文件未导入`)
    } catch (error) {
      pushToast('error', describeError(error))
    } finally {
      setMediaBusy(false)
    }
  }

  const setCover = async (mediaId: string): Promise<void> => {
    if (!draftRef.current) return
    try {
      const id = draftRef.current.id
      await gateway.setCover(id, mediaId)
      await refreshEntry(id, mediaId)
      pushToast('success', '封面已更新')
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }

  const removeMedia = async (mediaId: string): Promise<void> => {
    if (!draftRef.current) return
    try {
      const id = draftRef.current.id
      await gateway.removeMedia(id, mediaId)
      await refreshEntry(id)
      pushToast('success', '当前媒体已删除')
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }

  const reorderMedia = async (mediaIds: string[]): Promise<void> => {
    if (!draftRef.current) return
    try {
      const id = draftRef.current.id
      await gateway.reorderMedia(id, mediaIds)
      await refreshEntry(id, activeMediaId ?? undefined)
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }

  const saveThumbnail = async (mediaId: string, bytes: Uint8Array): Promise<void> => {
    try {
      const updatedMedia = await gateway.saveThumbnail(mediaId, bytes)
      setEntries((current) => current.map((summary) => {
        if (summary.cover?.id !== mediaId) return summary
        return {
          ...summary,
          cover: { ...updatedMedia, position: summary.cover.position, isCover: summary.cover.isCover }
        }
      }))
      if (!draftRef.current) return
      const updatedEntry = {
        ...draftRef.current,
        media: draftRef.current.media.map((media) => media.id === mediaId
          ? { ...updatedMedia, position: media.position, isCover: media.isCover }
          : media)
      }
      draftRef.current = updatedEntry
      setDraftEntry(updatedEntry)
      setEntries((current) => current.map((summary) => summary.id === updatedEntry.id ? entryToSummary(updatedEntry) : summary))
    } catch {
      // Thumbnail generation is a cache optimization and must not interrupt editing.
    }
  }

  const updateMediaMetadata = async (
    mediaId: string,
    input: { width?: number; height?: number; duration?: number }
  ): Promise<void> => {
    try {
      const updatedMedia = await gateway.updateMediaMetadata(mediaId, input)
      if (!draftRef.current) return
      const updatedEntry = {
        ...draftRef.current,
        media: draftRef.current.media.map((media) => media.id === mediaId ? updatedMedia : media)
      }
      draftRef.current = updatedEntry
      setDraftEntry(updatedEntry)
      setEntries((current) => current.map((summary) => summary.id === updatedEntry.id ? entryToSummary(updatedEntry) : summary))
    } catch {
      // Metadata improves the gallery but must not interrupt prompt editing.
    }
  }

  const openSettings = (tab: SettingsTab = 'general'): void => {
    setSettingsTab(tab)
    setSettingsOpen(true)
  }

  const translateField = async (field: PromptTranslationField): Promise<void> => {
    const entry = draftRef.current
    if (!entry || translatingField) return
    const source = field === 'positivePrompt'
      ? entry.positivePrompt
      : field === 'negativePrompt'
        ? entry.negativePrompt
        : entry.videoParameters[field]
    if (!source.trim()) return
    if (!settings.translationApiBaseUrl.trim() || !settings.translationModel.trim()) {
      pushToast('info', '请先配置翻译模型接口')
      openSettings('translation')
      return
    }
    setTranslatingField(field)
    try {
      const result = await gateway.translatePrompt(entry.id, source, field)
      const current = draftRef.current
      if (!current || current.id !== entry.id) {
        pushToast('info', '已切换素材，译文未覆盖当前内容')
        return
      }
      const currentSource = field === 'positivePrompt'
        ? current.positivePrompt
        : field === 'negativePrompt'
          ? current.negativePrompt
          : current.videoParameters[field]
      if (currentSource !== source) {
        pushToast('info', '翻译期间原文已修改，译文未覆盖')
        return
      }
      if (field === 'positivePrompt') patchDraft({ positivePrompt: result.text })
      else if (field === 'negativePrompt') patchDraft({ negativePrompt: result.text })
      else patchDraft({ videoParameters: { ...current.videoParameters, [field]: result.text } })
      pushToast('success', result.cached ? '已显示本地缓存译文' : '中英翻译完成')
    } catch (error) {
      pushToast('error', describeError(error))
    } finally {
      setTranslatingField(null)
    }
  }

  const recognizeImage = async (mediaId: string): Promise<void> => {
    const entry = draftRef.current
    if (!entry || recognizingMediaId) return
    if (!settings.translationApiBaseUrl.trim() || !settings.imageRecognitionModel.trim()) {
      pushToast('info', '请先配置识图模型接口')
      openSettings('translation')
      return
    }
    setRecognizingMediaId(mediaId)
    try {
      const result = await gateway.recognizeImage(entry.id, mediaId)
      if (draftRef.current?.id !== entry.id) {
        pushToast('info', '已切换素材，识图结果未应用')
        return
      }
      setImagePromptPreview(result)
      if (result.cached) pushToast('success', '已读取本地识图结果')
    } catch (error) {
      pushToast('error', describeError(error))
    } finally {
      setRecognizingMediaId(null)
    }
  }

  const applyImagePrompt = (mode: 'replace' | 'append'): void => {
    const current = draftRef.current
    const result = imagePromptPreview?.text.trim()
    if (!current || !result) return
    const existing = current.positivePrompt.trim()
    const positivePrompt = mode === 'append' && existing && !existing.includes(result)
      ? `${existing}\n\n${result}`
      : result
    patchDraft({ positivePrompt })
    setImagePromptPreview(null)
    pushToast('success', mode === 'append' && existing ? '识图提示词已追加' : '识图提示词已填入')
  }

  const saveSettings = async (value: { settings: Settings; categories: Category[]; platforms: Platform[] }): Promise<void> => {
    try {
      const [nextSettings, nextCategories, nextPlatforms] = await Promise.all([
        gateway.saveSettings(value.settings),
        gateway.saveCategories(categories, value.categories),
        gateway.savePlatforms(platforms, value.platforms)
      ])
      setSettings(nextSettings)
      setCategories(nextCategories)
      setPlatforms(nextPlatforms)
      pushToast('success', '设置已保存')
    } catch (error) {
      pushToast('error', describeError(error))
      throw error
    }
  }

  const changeView = (next: WorkspaceView): void => {
    if (view === 'gallery') galleryScrollRef.current = document.querySelector<HTMLElement>('.gallery-view')?.scrollTop ?? 0
    setView(next)
    if (next === 'gallery') window.setTimeout(() => document.querySelector<HTMLElement>('.gallery-view')?.scrollTo({ top: galleryScrollRef.current }), 0)
  }

  const changeDensity = (density: GalleryDensity): void => {
    const next = { ...settings, galleryDensity: density }
    setSettings(next)
    void gateway.saveSettings(next).catch((error) => pushToast('error', describeError(error)))
  }

  const cycleTheme = (): void => {
    const theme: Settings['theme'] = settings.theme === 'dark' ? 'light' : settings.theme === 'light' ? 'system' : 'dark'
    const next = { ...settings, theme }
    setSettings(next)
    void gateway.saveSettings(next).catch((error) => pushToast('error', describeError(error)))
  }

  const openGalleryEntry = async (id: string): Promise<void> => {
    await selectEntry(id)
    changeView('editor')
  }

  const copyPromptField = async (field: 'positivePrompt' | 'negativePrompt'): Promise<void> => {
    const value = draftRef.current?.[field].trim()
    if (!value) return
    try {
      await gateway.copyText(value)
      pushToast('success', field === 'positivePrompt' ? '正向提示词已复制' : '负向提示词已复制')
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }

  const copyMedia = async (mediaId: string): Promise<void> => {
    try {
      await gateway.copyMedia(mediaId)
      pushToast('success', '媒体已复制，可直接粘贴')
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }

  const dragMedia = (mediaId: string): void => {
    gateway.startMediaDrag(mediaId)
  }

  const copyAndOpen = async (): Promise<void> => {
    if (!draftRef.current?.positivePrompt.trim()) return
    const platform = platforms.find((item) => item.id === draftRef.current?.platformId) ?? null
    try {
      await gateway.copyAndOpen(formatCompletePrompt(draftRef.current), platform)
      pushToast('success', platform ? `已复制完整提示词并打开 ${platform.name}` : '完整提示词已复制')
    } catch (error) {
      pushToast('error', describeError(error))
    }
  }

  return (
    <div className="app-shell">
      <TopBar
        query={query}
        categoryId={categoryId}
        kind={kindFilter}
        favoriteOnly={favoriteOnly}
        libraryActive={view === 'gallery'}
        theme={settings.theme}
        categories={categories}
        onQueryChange={setQuery}
        onCategoryChange={setCategoryId}
        onKindChange={setKindFilter}
        onFavoriteChange={setFavoriteOnly}
        onOpenLibrary={(kind) => {
          setKindFilter(kind)
          changeView('gallery')
        }}
        onNew={openCreateDialog}
        onImport={() => void openImportDialog()}
        onOpenSettings={() => openSettings()}
        onThemeCycle={cycleTheme}
        onWindowAction={(action) => void gateway.windowAction(action)}
      />

      {initializationError ? (
        <main className="fatal-state">
          <div className="fatal-state__icon"><Database size={28} /></div>
          <h1>无法打开资料库</h1>
          <p>{initializationError}</p>
          <button type="button" className="button button--primary" onClick={() => void initialize()}><RefreshCw size={16} />重新载入</button>
        </main>
      ) : view === 'gallery' ? (
        <GalleryView
          entries={entries}
          total={totalEntries}
          loading={loading}
          loadingMore={loadingMore}
          hasMore={entries.length < totalEntries}
          density={settings.galleryDensity}
          categories={categories}
          tags={tags}
          activeTagId={activeTagId}
          libraryKind={kindFilter}
          hasFilters={hasFilters}
          onDensityChange={changeDensity}
          onTagChange={setActiveTagId}
          onOpen={(id) => void openGalleryEntry(id)}
          onToggleFavorite={(entry) => void toggleFavorite(entry)}
          onCopyMedia={(mediaId) => void copyMedia(mediaId)}
          onDragMedia={dragMedia}
          onThumbnail={saveThumbnail}
          onDuplicate={(id) => void duplicateEntry(id)}
          onRename={renameEntry}
          onDelete={requestDelete}
          onBulkCategoryChange={bulkChangeCategory}
          onBulkTagAdd={bulkAddTag}
          onBulkDelete={requestBulkDelete}
          onLoadMore={() => void loadMore()}
          onClearFilters={clearFilters}
          onNew={openCreateDialog}
        />
      ) : (
        <div className="detail-view">
          <DetailBar
            entry={draftEntry}
            saveStatus={saveStatus}
            onBack={() => changeView('gallery')}
            onTitleChange={(title) => patchDraft({ title })}
            onRetrySave={() => draftRef.current && void persistDraft(draftRef.current, editSequenceRef.current)}
            onToggleFavorite={() => draftRef.current && void toggleFavorite(draftRef.current)}
          />
          <main className="editor-workspace">
            <div className="editor-workspace__left">
              <MediaStage
                entry={draftEntry}
                activeMediaId={activeMediaId}
                busy={mediaBusy}
                onActiveMediaChange={setActiveMediaId}
                onImport={() => void importMedia(true)}
                onDropFiles={(files) => void importDroppedMedia(files)}
                onSetCover={(id) => void setCover(id)}
                onRemove={(id) => void removeMedia(id)}
                onReorder={(ids) => void reorderMedia(ids)}
                onMetadata={(id, metadata) => void updateMediaMetadata(id, metadata)}
                onThumbnail={(id, bytes) => void saveThumbnail(id, bytes)}
                onCopyMedia={(id) => void copyMedia(id)}
                onDragMedia={dragMedia}
                recognizingMediaId={recognizingMediaId}
                onRecognizeImage={(id) => void recognizeImage(id)}
                onRetry={() => selectedId && void refreshEntry(selectedId)}
              />
            </div>
            <EditorForm
              entry={draftEntry}
              categories={categories}
              platforms={platforms}
              onPatch={patchDraft}
              onCopyAndOpen={() => void copyAndOpen()}
              onCopyPromptField={(field) => void copyPromptField(field)}
              translationBusy={translatingField}
              onTranslate={(field) => void translateField(field)}
              onDuplicate={() => selectedId && void duplicateEntry(selectedId)}
              onExport={() => selectedId && void gateway.exportEntry(selectedId).then((path) => path && pushToast('success', '条目已导出')).catch((error) => pushToast('error', describeError(error)))}
              onDelete={() => selectedId && requestDelete(selectedId)}
              onOpenSettings={openSettings}
              onNew={openCreateDialog}
            />
          </main>
        </div>
      )}

      <CreateEntryDialog
        open={createRequest !== null}
        mode={createRequest?.mode ?? 'new'}
        initialTitle={createRequest?.initialTitle ?? ''}
        initialKind={createRequest?.initialKind ?? settings.defaultKind}
        importCount={createRequest?.paths.length ?? 0}
        categories={categories}
        tags={tags}
        onClose={() => setCreateRequest(null)}
        onCreateCategory={createCategory}
        onConfirm={confirmCreate}
      />

      <SettingsDialog
        open={settingsOpen}
        initialTab={settingsTab}
        settings={settings}
        categories={categories}
        platforms={platforms}
        onClose={() => setSettingsOpen(false)}
        onListTranslationModels={(input) => gateway.listTranslationModels(input)}
        onSave={saveSettings}
        onBackup={async () => {
          try { const path = await gateway.createBackup(); if (path) pushToast('success', '完整备份已创建') } catch (error) { pushToast('error', describeError(error)); throw error }
        }}
        onRestore={async () => {
          try {
            const restored = await gateway.restoreBackup()
            if (restored) { pushToast('success', '备份已恢复'); await initialize() }
          } catch (error) { pushToast('error', describeError(error)); throw error }
        }}
      />

      <ConfirmDialog
        open={deleteTargetIds.length > 0}
        title={deleteTargetIds.length > 1 ? `删除选中的 ${deleteTargetIds.length} 项素材？` : '删除这条素材？'}
        description="素材和关联关系将被移除。未被其他素材使用的媒体会一并清理。"
        confirmLabel="删除"
        destructive
        onClose={() => setDeleteTargetIds([])}
        onConfirm={() => void deleteEntries(deleteTargetIds)}
      />
      <ImagePromptDialog
        open={imagePromptPreview !== null}
        text={imagePromptPreview?.text ?? ''}
        cached={imagePromptPreview?.cached ?? false}
        hasExistingPrompt={Boolean(draftEntry?.positivePrompt.trim())}
        onClose={() => setImagePromptPreview(null)}
        onApply={applyImagePrompt}
      />
      <ToastRegion toasts={toasts} onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />
    </div>
  )
}
