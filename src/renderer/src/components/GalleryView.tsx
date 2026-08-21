import { useEffect, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Grid2X2,
  Heart,
  Image,
  LayoutGrid,
  Maximize,
  MoreHorizontal,
  Pencil,
  Play,
  SearchX,
  Tags,
  Trash2,
  Video
} from 'lucide-react'
import type { Category, EntryKind, EntrySummary, GalleryState, MediaAsset, Tag } from '../../../shared/models'
import { IconButton } from './IconButton'

type GalleryDensity = GalleryState['density']

const GALLERY_LAYOUT: Record<GalleryDensity, { minimumWidth: number; gap: number; mediaRatio: number; bodyHeight: number }> = {
  compact: { minimumWidth: 160, gap: 10, mediaRatio: 1, bodyHeight: 66 },
  comfortable: { minimumWidth: 220, gap: 14, mediaRatio: 4 / 3, bodyHeight: 83 },
  large: { minimumWidth: 300, gap: 18, mediaRatio: 16 / 10, bodyHeight: 83 }
}

interface GalleryViewProps {
  entries: EntrySummary[]
  total: number
  loading: boolean
  loadingMore: boolean
  hasMore: boolean
  density: GalleryDensity
  categories: Category[]
  tags: Tag[]
  activeTagId: string | null
  libraryKind: EntryKind | 'all'
  hasFilters: boolean
  onDensityChange: (density: GalleryDensity) => void
  onTagChange: (tagId: string | null) => void
  onOpen: (id: string) => void
  onToggleFavorite: (entry: EntrySummary) => void
  onCopyMedia: (mediaId: string) => void
  onDragMedia: (mediaId: string) => void
  onThumbnail: (mediaId: string, bytes: Uint8Array) => Promise<void>
  onDuplicate: (id: string) => void
  onRename: (id: string, title: string) => Promise<void>
  onDelete: (id: string) => void
  onBulkCategoryChange: (ids: string[], categoryId: string | null) => Promise<void>
  onBulkTagAdd: (ids: string[], tagName: string) => Promise<void>
  onBulkDelete: (ids: string[]) => Promise<void>
  onLoadMore: () => void
  onClearFilters: () => void
  onNew: () => void
}

function formatDuration(seconds?: number | null): string {
  if (!seconds) return ''
  return `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
}

async function captureThumbnail(
  media: MediaAsset,
  source: HTMLImageElement | HTMLVideoElement,
  onThumbnail: (mediaId: string, bytes: Uint8Array) => Promise<void>
): Promise<void> {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight
  if (!width || !height) return
  const scale = Math.min(1, 640 / width, 420 / height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d')
  if (!context) return
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82))
  if (blob) await onThumbnail(media.id, new Uint8Array(await blob.arrayBuffer()))
}

function GalleryCover({
  media,
  onThumbnail
}: {
  media: MediaAsset
  onThumbnail: (mediaId: string, bytes: Uint8Array) => Promise<void>
}): React.JSX.Element {
  const attempted = useRef(false)
  const generate = (source: HTMLImageElement | HTMLVideoElement): void => {
    if (media.thumbnailUrl || attempted.current) return
    attempted.current = true
    void captureThumbnail(media, source, onThumbnail).catch(() => {
      attempted.current = false
    })
  }

  if (media.thumbnailUrl) return <img src={media.thumbnailUrl} alt="" loading="lazy" decoding="async" />
  if (media.kind === 'image') {
    return <img src={media.mediaUrl} alt="" loading="lazy" decoding="async" onLoad={(event) => generate(event.currentTarget)} />
  }
  return (
    <video
      src={media.mediaUrl}
      muted
      playsInline
      preload="metadata"
      onLoadedMetadata={(event) => {
        const video = event.currentTarget
        if (video.duration > 0) video.currentTime = Math.min(0.15, video.duration / 2)
      }}
      onLoadedData={(event) => {
        if (!event.currentTarget.duration) generate(event.currentTarget)
      }}
      onSeeked={(event) => generate(event.currentTarget)}
    />
  )
}

export function GalleryView({
  entries,
  total,
  loading,
  loadingMore,
  hasMore,
  density,
  categories,
  tags,
  activeTagId,
  libraryKind,
  hasFilters,
  onDensityChange,
  onTagChange,
  onOpen,
  onToggleFavorite,
  onCopyMedia,
  onDragMedia,
  onThumbnail,
  onDuplicate,
  onRename,
  onDelete,
  onBulkCategoryChange,
  onBulkTagAdd,
  onBulkDelete,
  onLoadMore,
  onClearFilters,
  onNew
}: GalleryViewProps): React.JSX.Element {
  const galleryRef = useRef<HTMLElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const tagbarRef = useRef<HTMLElement>(null)
  const [canScrollTagsLeft, setCanScrollTagsLeft] = useState(false)
  const [canScrollTagsRight, setCanScrollTagsRight] = useState(false)
  const [contextMenu, setContextMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null)
  const [bulkWorking, setBulkWorking] = useState(false)
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const [galleryWidth, setGalleryWidth] = useState(1000)
  const renameCancelledRef = useRef(false)
  const layout = GALLERY_LAYOUT[density]
  const columnCount = Math.max(1, Math.floor((galleryWidth + layout.gap) / (layout.minimumWidth + layout.gap)))
  const rowCount = Math.ceil(entries.length / columnCount)
  const cardWidth = (galleryWidth - layout.gap * (columnCount - 1)) / columnCount
  const estimatedRowHeight = cardWidth / layout.mediaRatio + layout.bodyHeight + layout.gap + 2
  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => galleryRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan: 3
  })

  useEffect(() => {
    const gallery = galleryRef.current
    if (!gallery) return
    const updateWidth = (): void => {
      const style = window.getComputedStyle(gallery)
      const horizontalPadding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
      setGalleryWidth(Math.max(1, gallery.clientWidth - horizontalPadding))
    }
    updateWidth()
    const observer = new ResizeObserver(updateWidth)
    observer.observe(gallery)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    rowVirtualizer.measure()
  }, [columnCount, density, entries.length, rowVirtualizer])

  const updateTagScrollState = (): void => {
    const tagbar = tagbarRef.current
    if (!tagbar) return
    setCanScrollTagsLeft(tagbar.scrollLeft > 1)
    setCanScrollTagsRight(tagbar.scrollLeft + tagbar.clientWidth < tagbar.scrollWidth - 1)
  }

  useEffect(() => {
    const tagbar = tagbarRef.current
    if (!tagbar || selectionMode) return
    const frame = window.requestAnimationFrame(updateTagScrollState)
    const observer = new ResizeObserver(updateTagScrollState)
    observer.observe(tagbar)
    window.addEventListener('resize', updateTagScrollState)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', updateTagScrollState)
    }
  }, [libraryKind, selectionMode, tags])

  useEffect(() => {
    const tagbar = tagbarRef.current
    if (!tagbar || selectionMode) return
    const selectedTab = tagbar.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    selectedTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const frame = window.requestAnimationFrame(updateTagScrollState)
    return () => window.cancelAnimationFrame(frame)
  }, [activeTagId, selectionMode])

  const scrollTags = (direction: -1 | 1): void => {
    const tagbar = tagbarRef.current
    if (!tagbar) return
    tagbar.scrollBy({ left: direction * Math.max(180, tagbar.clientWidth * 0.6), behavior: 'smooth' })
  }
  useEffect(() => {
    if (!contextMenu) return
    const dismiss = (): void => setContextMenu(null)
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('blur', dismiss)
    return () => {
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('blur', dismiss)
    }
  }, [contextMenu])

  useEffect(() => {
    const visibleIds = new Set(entries.map((entry) => entry.id))
    setSelectedIds((current) => new Set([...current].filter((id) => visibleIds.has(id))))
  }, [entries])

  useEffect(() => {
    if (!selectionMode) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.matches('input, textarea, select')) return
      if (event.key === 'Escape') {
        setSelectionMode(false)
        setSelectedIds(new Set())
        setLastSelectedIndex(null)
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'a') {
        event.preventDefault()
        setSelectedIds(new Set(entries.map((entry) => entry.id)))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [entries, selectionMode])

  const exitSelection = (): void => {
    setSelectionMode(false)
    setSelectedIds(new Set())
    setLastSelectedIndex(null)
  }

  const toggleSelection = (id: string, index: number, range: boolean): void => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (range && lastSelectedIndex !== null) {
        const start = Math.min(lastSelectedIndex, index)
        const end = Math.max(lastSelectedIndex, index)
        for (let candidate = start; candidate <= end; candidate++) next.add(entries[candidate].id)
      } else if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    setLastSelectedIndex(index)
  }

  const runBulkAction = async (action: (ids: string[]) => Promise<void>): Promise<void> => {
    if (selectedIds.size === 0 || bulkWorking) return
    setBulkWorking(true)
    try {
      await action([...selectedIds])
    } catch {
      // The app-level handler reports the actionable error in a toast.
    } finally {
      setBulkWorking(false)
    }
  }

  const commitRename = async (): Promise<void> => {
    if (!renaming || renameCancelledRef.current) {
      renameCancelledRef.current = false
      return
    }
    const entry = entries.find((candidate) => candidate.id === renaming.id)
    const title = renaming.value.trim()
    if (!title || title === entry?.title) {
      setRenaming(null)
      return
    }
    try {
      await onRename(renaming.id, title)
      setRenaming(null)
    } catch {
      // The app-level handler reports the error and keeps the input available.
    }
  }

  const moveFocus = (event: React.KeyboardEvent, currentIndex: number): void => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const offset = event.key === 'ArrowLeft' ? -1
      : event.key === 'ArrowRight' ? 1
        : event.key === 'ArrowUp' ? -columnCount
          : columnCount
    const targetIndex = Math.min(entries.length - 1, Math.max(0, currentIndex + offset))
    if (targetIndex === currentIndex) return
    rowVirtualizer.scrollToIndex(Math.floor(targetIndex / columnCount), { align: 'auto' })
    window.requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLElement>(`[data-entry-index="${targetIndex}"]`)?.focus()
    })
  }

  return (
    <main
      className="gallery-view"
      ref={galleryRef}
      aria-label="媒体总览"
      onScroll={(event) => {
        const element = event.currentTarget
        if (hasMore && !loadingMore && element.scrollHeight - element.scrollTop - element.clientHeight < 320) onLoadMore()
      }}
    >
      <div className="gallery-toolbar">
        <div className="gallery-toolbar__summary">
          <strong>{total}</strong>
          <span>项素材</span>
        </div>
        {selectionMode ? (
          <div className="gallery-bulkbar" aria-label="批量操作">
            <strong>已选择 {selectedIds.size} 项</strong>
            <button type="button" className="button button--quiet button--compact" onClick={() => setSelectedIds(new Set(entries.map((entry) => entry.id)))}>全选</button>
            <select
              aria-label="批量修改主分类"
              value=""
              disabled={bulkWorking || selectedIds.size === 0}
              onChange={(event) => {
                const value = event.target.value
                if (value) void runBulkAction((ids) => onBulkCategoryChange(ids, value === '__none__' ? null : value))
              }}
            >
              <option value="">修改主分类…</option>
              <option value="__none__">清除主分类</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <select
              aria-label="批量添加内容标签"
              value=""
              disabled={bulkWorking || selectedIds.size === 0 || tags.length === 0}
              onChange={(event) => {
                if (event.target.value) void runBulkAction((ids) => onBulkTagAdd(ids, event.target.value))
              }}
            >
              <option value="">添加内容标签…</option>
              {tags.map((tag) => <option key={tag.id} value={tag.name}>{tag.name}</option>)}
            </select>
            <button
              type="button"
              className="button button--compact gallery-bulkbar__delete"
              disabled={bulkWorking || selectedIds.size === 0}
              onClick={() => void runBulkAction(onBulkDelete)}
            >
              <Trash2 size={14} />删除
            </button>
            <IconButton label="退出选择" onClick={exitSelection}><span className="gallery-bulkbar__close">×</span></IconButton>
          </div>
        ) : (
          <>
            <div className="gallery-tagbar__label"><Tags size={15} /><span>内容标签</span></div>
            <div className="gallery-tagbar-shell">
              <IconButton
                className={`gallery-tagbar__scroll ${canScrollTagsLeft ? 'is-visible' : ''}`}
                label="向左查看更多标签"
                disabled={!canScrollTagsLeft}
                onClick={() => scrollTags(-1)}
              >
                <ChevronLeft size={15} />
              </IconButton>
              <nav
                className="gallery-tagbar"
                ref={tagbarRef}
                role="tablist"
                aria-label="按标签筛选素材"
                onScroll={updateTagScrollState}
                onWheel={(event) => {
                  const tagbar = event.currentTarget
                  if (tagbar.scrollWidth <= tagbar.clientWidth || event.deltaY === 0) return
                  event.preventDefault()
                  tagbar.scrollLeft += event.deltaY
                }}
              >
                <button type="button" role="tab" aria-selected={activeTagId === null} className={activeTagId === null ? 'is-active' : ''} onClick={() => onTagChange(null)}>
                  {libraryKind === 'image' ? '全部图片' : libraryKind === 'video' ? '全部视频' : '全部素材'}
                </button>
                {tags.map((tag) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTagId === tag.id}
                    className={activeTagId === tag.id ? 'is-active' : ''}
                    key={tag.id}
                    title={tag.name}
                    onClick={() => onTagChange(tag.id)}
                  >
                    #{tag.name}
                  </button>
                ))}
                {tags.length === 0 && <span className="gallery-tagbar__empty">创建素材时添加标签后会显示在这里</span>}
              </nav>
              <IconButton
                className={`gallery-tagbar__scroll ${canScrollTagsRight ? 'is-visible' : ''}`}
                label="向右查看更多标签"
                disabled={!canScrollTagsRight}
                onClick={() => scrollTags(1)}
              >
                <ChevronRight size={15} />
              </IconButton>
            </div>
            <button type="button" className="button button--quiet button--compact gallery-select-mode" onClick={() => setSelectionMode(true)}>
              <Check size={14} /><span>选择</span>
            </button>
            <div className="gallery-density" role="group" aria-label="缩略图密度">
              <IconButton label="紧凑缩略图" active={density === 'compact'} onClick={() => onDensityChange('compact')}><Grid2X2 size={15} /></IconButton>
              <IconButton label="舒适缩略图" active={density === 'comfortable'} onClick={() => onDensityChange('comfortable')}><LayoutGrid size={16} /></IconButton>
              <IconButton label="大缩略图" active={density === 'large'} onClick={() => onDensityChange('large')}><Maximize size={15} /></IconButton>
            </div>
          </>
        )}
      </div>

      {loading ? (
        <div className={`gallery-grid gallery-grid--${density}`}>
          {Array.from({ length: 10 }, (_, index) => <div className="gallery-card-skeleton" key={index} />)}
        </div>
      ) : entries.length === 0 ? (
        <div className="gallery-empty">
          <div className="gallery-empty__icon"><SearchX size={29} /></div>
          <strong>{hasFilters ? '没有匹配的封面' : libraryKind === 'image' ? '图片库还没有内容' : libraryKind === 'video' ? '视频库还没有内容' : '还没有可展示的内容'}</strong>
          <p>{hasFilters ? '调整搜索或筛选条件后再试' : '新建提示词或导入媒体后，会在这里形成你的视觉资料库'}</p>
          <button type="button" className="button button--primary" onClick={hasFilters ? onClearFilters : onNew}>
            {hasFilters ? '清除筛选' : '新建提示词'}
          </button>
        </div>
      ) : (
        <div
          className={`gallery-grid gallery-grid--${density} gallery-grid--virtual`}
          ref={gridRef}
          style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
        >
          {rowVirtualizer.getVirtualItems().map((virtualRow) => (
            <div
              className="gallery-virtual-row"
              data-index={virtualRow.index}
              key={virtualRow.key}
              ref={rowVirtualizer.measureElement}
              style={{
                gap: `${layout.gap}px`,
                gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
                paddingBottom: `${layout.gap}px`,
                transform: `translateY(${virtualRow.start}px)`
              }}
            >
          {entries.slice(virtualRow.index * columnCount, (virtualRow.index + 1) * columnCount).map((entry, rowOffset) => {
            const index = virtualRow.index * columnCount + rowOffset
            const cover = entry.cover
            const category = entry.category
            const selected = selectedIds.has(entry.id)
            return (
              <article
                className={`gallery-card ${selectionMode ? 'is-selecting' : ''} ${selected ? 'is-selected' : ''}`}
                key={entry.id}
                tabIndex={0}
                data-gallery-card
                data-entry-index={index}
                aria-selected={selectionMode ? selected : undefined}
                onClick={(event) => {
                  if (selectionMode || event.ctrlKey || event.metaKey) {
                    if (!selectionMode) setSelectionMode(true)
                    toggleSelection(entry.id, index, event.shiftKey)
                  } else onOpen(entry.id)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || (selectionMode && event.key === ' ')) {
                    event.preventDefault()
                    if (selectionMode) toggleSelection(entry.id, index, event.shiftKey)
                    else onOpen(entry.id)
                  }
                  else moveFocus(event, index)
                }}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setContextMenu({
                    id: entry.id,
                    x: Math.min(event.clientX, window.innerWidth - 160),
                    y: Math.min(event.clientY, window.innerHeight - 140)
                  })
                }}
              >
                {selectionMode && (
                  <button
                    type="button"
                    className={`gallery-card__selector ${selected ? 'is-selected' : ''}`}
                    aria-label={selected ? `取消选择 ${entry.title}` : `选择 ${entry.title}`}
                    aria-pressed={selected}
                    onClick={(event) => {
                      event.stopPropagation()
                      toggleSelection(entry.id, index, event.shiftKey)
                    }}
                  >
                    {selected && <Check size={14} strokeWidth={2.6} />}
                  </button>
                )}
                <div
                  className={`gallery-card__media gallery-card__media--${entry.kind} ${cover ? 'is-draggable' : ''}`}
                  draggable={Boolean(cover) && !selectionMode}
                  title={cover && !selectionMode ? '拖动可将原始媒体放到其他位置' : undefined}
                  onDragStart={(event) => {
                    if (!cover || selectionMode) {
                      event.preventDefault()
                      return
                    }
                    event.preventDefault()
                    onDragMedia(cover.id)
                  }}
                >
                  {cover ? (
                    <GalleryCover media={cover} onThumbnail={onThumbnail} />
                  ) : (
                    <div className="gallery-placeholder">
                      {entry.kind === 'image' ? <Image size={28} /> : <Video size={28} />}
                      <span>{entry.kind === 'image' ? '生图提示词' : '生视频提示词'}</span>
                    </div>
                  )}
                  <span className={`kind-badge kind-badge--${entry.kind}`}>
                    {entry.kind === 'image' ? <Image size={12} /> : <Video size={12} />}
                    {entry.kind === 'image' ? '生图' : '视频'}
                  </span>
                  {cover?.kind === 'video' && (
                    <span className="video-badge"><Play size={11} fill="currentColor" />{formatDuration(cover.duration)}</span>
                  )}
                  {!selectionMode && <IconButton
                    label={entry.favorite ? '取消收藏' : '收藏'}
                    active={entry.favorite}
                    className="gallery-card__favorite"
                    onClick={(event) => {
                      event.stopPropagation()
                      onToggleFavorite(entry)
                    }}
                  >
                    <Heart size={16} fill={entry.favorite ? 'currentColor' : 'none'} />
                  </IconButton>}
                  {cover && !selectionMode && (
                    <IconButton
                      label={`复制 ${entry.title || '未命名素材'} 的媒体`}
                      className="gallery-card__copy"
                      onClick={(event) => {
                        event.stopPropagation()
                        onCopyMedia(cover.id)
                      }}
                    >
                      <Copy size={15} />
                    </IconButton>
                  )}
                </div>
                <div className="gallery-card__body">
                  {renaming?.id === entry.id ? (
                    <input
                      className="gallery-card__rename-input"
                      value={renaming.value}
                      aria-label={`重命名 ${entry.title || '未命名素材'}`}
                      autoFocus
                      onFocus={(event) => event.currentTarget.select()}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => setRenaming({ id: entry.id, value: event.target.value })}
                      onBlur={() => void commitRename()}
                      onKeyDown={(event) => {
                        event.stopPropagation()
                        if (event.key === 'Enter') event.currentTarget.blur()
                        if (event.key === 'Escape') {
                          renameCancelledRef.current = true
                          setRenaming(null)
                        }
                      }}
                    />
                  ) : <strong>{entry.title || '未命名提示词'}</strong>}
                  <div className="gallery-card__meta">
                    <span>{category?.name ?? '未设置主分类'}</span>
                    <span>{entry.mediaCount ? `${entry.mediaCount} 项媒体` : '暂无媒体'}</span>
                  </div>
                  {entry.tags.length > 0 && (
                    <div className="gallery-card__tags">
                      {entry.tags.slice(0, density === 'compact' ? 1 : 3).map((tag) => <span key={tag.id ?? tag.name}>#{tag.name}</span>)}
                    </div>
                  )}
                </div>
                {!selectionMode && <IconButton
                  label="更多操作"
                  className="gallery-card__more"
                  onClick={(event) => {
                    event.stopPropagation()
                    const bounds = event.currentTarget.getBoundingClientRect()
                    setContextMenu({
                      id: entry.id,
                      x: Math.max(8, Math.min(bounds.right - 148, window.innerWidth - 156)),
                    y: Math.max(8, Math.min(bounds.bottom + 4, window.innerHeight - 150))
                    })
                  }}
                >
                  <MoreHorizontal size={16} />
                </IconButton>}
              </article>
            )
          })}
            </div>
          ))}
        </div>
      )}

      {hasMore && <div className="gallery-load-more" role="status">{loadingMore ? '正在载入更多内容' : ''}</div>}

      {contextMenu && (
        <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onPointerDown={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => { const id = contextMenu.id; setContextMenu(null); onOpen(id) }}><LayoutGrid size={14} />打开详情</button>
          <button type="button" onClick={() => {
            const entry = entries.find((candidate) => candidate.id === contextMenu.id)
            setContextMenu(null)
            if (entry) {
              renameCancelledRef.current = false
              setRenaming({ id: entry.id, value: entry.title })
            }
          }}><Pencil size={14} />重命名</button>
          <button type="button" onClick={() => { const id = contextMenu.id; setContextMenu(null); onDuplicate(id) }}><Copy size={14} />复制副本</button>
          <button type="button" className="danger-action" onClick={() => { const id = contextMenu.id; setContextMenu(null); onDelete(id) }}><Trash2 size={14} />删除</button>
        </div>
      )}
    </main>
  )
}
