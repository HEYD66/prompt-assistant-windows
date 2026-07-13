import { useEffect, useRef, useState } from 'react'
import {
  Copy,
  Grid2X2,
  Heart,
  Image,
  LayoutGrid,
  Maximize,
  MoreHorizontal,
  Play,
  SearchX,
  Tags,
  Trash2,
  Video
} from 'lucide-react'
import type { EntrySummary, GalleryState, Tag } from '../../../shared/models'
import { IconButton } from './IconButton'

type GalleryDensity = GalleryState['density']

interface GalleryViewProps {
  entries: EntrySummary[]
  total: number
  loading: boolean
  loadingMore: boolean
  hasMore: boolean
  density: GalleryDensity
  tags: Tag[]
  activeTagId: string | null
  hasFilters: boolean
  onDensityChange: (density: GalleryDensity) => void
  onTagChange: (tagId: string | null) => void
  onOpen: (id: string) => void
  onToggleFavorite: (entry: EntrySummary) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onLoadMore: () => void
  onClearFilters: () => void
  onNew: () => void
}

function formatDuration(seconds?: number | null): string {
  if (!seconds) return ''
  return `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
}

export function GalleryView({
  entries,
  total,
  loading,
  loadingMore,
  hasMore,
  density,
  tags,
  activeTagId,
  hasFilters,
  onDensityChange,
  onTagChange,
  onOpen,
  onToggleFavorite,
  onDuplicate,
  onDelete,
  onLoadMore,
  onClearFilters,
  onNew
}: GalleryViewProps): React.JSX.Element {
  const gridRef = useRef<HTMLDivElement>(null)
  const [contextMenu, setContextMenu] = useState<{ id: string; x: number; y: number } | null>(null)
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

  const moveFocus = (event: React.KeyboardEvent, currentIndex: number): void => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const cards = Array.from(gridRef.current?.querySelectorAll<HTMLElement>('[data-gallery-card]') ?? [])
    const current = cards[currentIndex]
    if (!current) return
    const box = current.getBoundingClientRect()
    const target = cards
      .map((element, index) => ({ element, index, box: element.getBoundingClientRect() }))
      .filter(({ index }) => index !== currentIndex)
      .filter(({ box: candidate }) => {
        if (event.key === 'ArrowLeft') return candidate.right <= box.left + 2
        if (event.key === 'ArrowRight') return candidate.left >= box.right - 2
        if (event.key === 'ArrowUp') return candidate.bottom <= box.top + 2
        return candidate.top >= box.bottom - 2
      })
      .sort((a, b) => {
        const acx = a.box.left + a.box.width / 2
        const acy = a.box.top + a.box.height / 2
        const bcx = b.box.left + b.box.width / 2
        const bcy = b.box.top + b.box.height / 2
        const cx = box.left + box.width / 2
        const cy = box.top + box.height / 2
        return Math.hypot(acx - cx, acy - cy) - Math.hypot(bcx - cx, bcy - cy)
      })[0]
    target?.element.focus()
  }

  return (
    <main
      className="gallery-view"
      aria-label="媒体总览"
      onScroll={(event) => {
        const element = event.currentTarget
        if (hasMore && !loadingMore && element.scrollHeight - element.scrollTop - element.clientHeight < 320) onLoadMore()
      }}
    >
      <div className="gallery-tagbar-shell">
        <div className="gallery-tagbar__label"><Tags size={15} /><span>标签</span></div>
        <nav className="gallery-tagbar" role="tablist" aria-label="按标签筛选素材">
          <button type="button" role="tab" aria-selected={activeTagId === null} className={activeTagId === null ? 'is-active' : ''} onClick={() => onTagChange(null)}>全部素材</button>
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
      </div>

      <div className="gallery-header">
        <div>
          <span className="panel-kicker">视觉资料库</span>
          <h1>媒体总览</h1>
          <p>{total} 条提示词</p>
        </div>
        <div className="gallery-density" role="group" aria-label="缩略图密度">
          <IconButton label="紧凑缩略图" active={density === 'compact'} onClick={() => onDensityChange('compact')}><Grid2X2 size={15} /></IconButton>
          <IconButton label="舒适缩略图" active={density === 'comfortable'} onClick={() => onDensityChange('comfortable')}><LayoutGrid size={16} /></IconButton>
          <IconButton label="大缩略图" active={density === 'large'} onClick={() => onDensityChange('large')}><Maximize size={15} /></IconButton>
        </div>
      </div>

      {loading ? (
        <div className={`gallery-grid gallery-grid--${density}`}>
          {Array.from({ length: 10 }, (_, index) => <div className="gallery-card-skeleton" key={index} />)}
        </div>
      ) : entries.length === 0 ? (
        <div className="gallery-empty">
          <div className="gallery-empty__icon"><SearchX size={29} /></div>
          <strong>{hasFilters ? '没有匹配的封面' : '还没有可展示的内容'}</strong>
          <p>{hasFilters ? '调整搜索或筛选条件后再试' : '新建提示词或导入媒体后，会在这里形成你的视觉资料库'}</p>
          <button type="button" className="button button--primary" onClick={hasFilters ? onClearFilters : onNew}>
            {hasFilters ? '清除筛选' : '新建提示词'}
          </button>
        </div>
      ) : (
        <div className={`gallery-grid gallery-grid--${density}`} ref={gridRef}>
          {entries.map((entry, index) => {
            const cover = entry.cover
            const category = entry.category
            return (
              <article
                className="gallery-card"
                key={entry.id}
                tabIndex={0}
                data-gallery-card
                onClick={() => onOpen(entry.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onOpen(entry.id)
                  else moveFocus(event, index)
                }}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setContextMenu({
                    id: entry.id,
                    x: Math.min(event.clientX, window.innerWidth - 160),
                    y: Math.min(event.clientY, window.innerHeight - 110)
                  })
                }}
              >
                <div className={`gallery-card__media gallery-card__media--${entry.kind}`}>
                  {cover ? (
                    cover.thumbnailUrl || cover.kind === 'image' ? (
                      <img src={cover.thumbnailUrl || cover.mediaUrl} alt="" loading="lazy" />
                    ) : (
                      <div className="gallery-placeholder"><Video size={28} /><span>等待生成视频封面</span></div>
                    )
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
                  <IconButton
                    label={entry.favorite ? '取消收藏' : '收藏'}
                    active={entry.favorite}
                    className="gallery-card__favorite"
                    onClick={(event) => {
                      event.stopPropagation()
                      onToggleFavorite(entry)
                    }}
                  >
                    <Heart size={16} fill={entry.favorite ? 'currentColor' : 'none'} />
                  </IconButton>
                </div>
                <div className="gallery-card__body">
                  <strong>{entry.title || '未命名提示词'}</strong>
                  <div className="gallery-card__meta">
                    <span>{category?.name ?? '未分类'}</span>
                    <span>{entry.mediaCount ? `${entry.mediaCount} 项媒体` : '暂无媒体'}</span>
                  </div>
                  {entry.tags.length > 0 && (
                    <div className="gallery-card__tags">
                      {entry.tags.slice(0, density === 'compact' ? 1 : 3).map((tag) => <span key={tag.id ?? tag.name}>#{tag.name}</span>)}
                    </div>
                  )}
                </div>
                <IconButton label="更多操作" className="gallery-card__more"><MoreHorizontal size={16} /></IconButton>
              </article>
            )
          })}
        </div>
      )}

      {hasMore && <div className="gallery-load-more" role="status">{loadingMore ? '正在载入更多内容' : ''}</div>}

      {contextMenu && (
        <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onPointerDown={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => onOpen(contextMenu.id)}><LayoutGrid size={14} />打开编辑</button>
          <button type="button" onClick={() => onDuplicate(contextMenu.id)}><Copy size={14} />复制副本</button>
          <button type="button" className="danger-action" onClick={() => onDelete(contextMenu.id)}><Trash2 size={14} />删除</button>
        </div>
      )}
    </main>
  )
}
