import { Copy, Heart, Image, LoaderCircle, MoreHorizontal, SearchX, Trash2, Video } from 'lucide-react'
import type { EntrySummary } from '../../../shared/models'
import { IconButton } from './IconButton'

interface EntryListProps {
  entries: EntrySummary[]
  selectedId: string | null
  total: number
  loading: boolean
  loadingMore: boolean
  hasMore: boolean
  hasFilters: boolean
  onSelect: (id: string) => void
  onToggleFavorite: (entry: EntrySummary) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onLoadMore: () => void
  onClearFilters: () => void
  onNew: () => void
}

function relativeDate(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const today = new Date()
  if (date.toDateString() === today.toDateString()) return '今天'
  const diff = Math.floor((today.getTime() - date.getTime()) / 86_400_000)
  if (diff === 1) return '昨天'
  if (diff > 1 && diff < 7) return `${diff} 天前`
  return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit' }).format(date)
}

export function EntryList({
  entries,
  selectedId,
  total,
  loading,
  loadingMore,
  hasMore,
  hasFilters,
  onSelect,
  onToggleFavorite,
  onDuplicate,
  onDelete,
  onLoadMore,
  onClearFilters,
  onNew
}: EntryListProps): React.JSX.Element {
  return (
    <section className="entry-list-panel" aria-label="提示词列表">
      <div className="panel-heading panel-heading--list">
        <div>
          <span className="panel-kicker">资料库</span>
          <strong>{total} 条提示词</strong>
        </div>
        <span className="list-sort">最近修改</span>
      </div>

      <div
        className="entry-list"
        role="listbox"
        aria-label="提示词条目"
        onScroll={(event) => {
          const element = event.currentTarget
          if (hasMore && !loadingMore && element.scrollHeight - element.scrollTop - element.clientHeight < 120) onLoadMore()
        }}
      >
        {loading ? (
          Array.from({ length: 4 }, (_, index) => <div className="entry-row-skeleton" key={index} />)
        ) : entries.length === 0 ? (
          <div className="list-empty">
            <SearchX size={24} />
            <strong>{hasFilters ? '没有匹配的提示词' : '资料库还是空的'}</strong>
            <p>{hasFilters ? '调整搜索或筛选条件后再试' : '新建提示词，开始整理你的灵感'}</p>
            <button type="button" className="button button--quiet button--compact" onClick={hasFilters ? onClearFilters : onNew}>
              {hasFilters ? '清除筛选' : '新建提示词'}
            </button>
          </div>
        ) : (
          <>
          {entries.map((entry) => {
            const category = entry.category
            const KindIcon = entry.kind === 'image' ? Image : Video
            return (
              <div
                className={`entry-row ${selectedId === entry.id ? 'is-selected' : ''}`}
                key={entry.id}
                role="option"
                aria-selected={selectedId === entry.id}
                tabIndex={selectedId === entry.id ? 0 : -1}
                onClick={() => onSelect(entry.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(entry.id)
                  }
                }}
              >
                <div className={`entry-row__kind entry-row__kind--${entry.kind}`} title={entry.kind === 'image' ? '生图' : '生视频'}>
                  <KindIcon size={16} />
                </div>
                <div className="entry-row__copy">
                  <strong>{entry.title || '未命名提示词'}</strong>
                  <div className="entry-row__meta">
                    <span>{category?.name ?? '未分类'}</span>
                    {entry.tags.slice(0, 2).map((tag) => <span key={tag.id ?? tag.name}>#{tag.name}</span>)}
                  </div>
                </div>
                <span className="entry-row__date">{relativeDate(entry.updatedAt)}</span>
                <IconButton
                  label={entry.favorite ? '取消收藏' : '收藏'}
                  active={entry.favorite}
                  className="entry-row__favorite"
                  onClick={(event) => {
                    event.stopPropagation()
                    onToggleFavorite(entry)
                  }}
                >
                  <Heart size={15} fill={entry.favorite ? 'currentColor' : 'none'} />
                </IconButton>
                <div className="entry-row__menu" onClick={(event) => event.stopPropagation()}>
                  <IconButton label="更多操作"><MoreHorizontal size={16} /></IconButton>
                  <div className="row-menu">
                    <button type="button" onClick={() => onDuplicate(entry.id)}><Copy size={14} />复制副本</button>
                    <button type="button" className="danger-action" onClick={() => onDelete(entry.id)}><Trash2 size={14} />删除</button>
                  </div>
                </div>
              </div>
            )
          })}
          {hasMore && <div className="load-more-indicator" role="status">{loadingMore ? <LoaderCircle className="spin" size={15} /> : null}</div>}
          </>
        )}
      </div>
    </section>
  )
}
