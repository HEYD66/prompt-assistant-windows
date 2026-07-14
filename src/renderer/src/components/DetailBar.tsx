import { ArrowLeft, Check, CircleAlert, Heart, LoaderCircle, Save } from 'lucide-react'
import type { Entry } from '../../../shared/models'
import type { SaveStatus } from '../ui-types'
import { IconButton } from './IconButton'

interface DetailBarProps {
  entry: Entry | null
  saveStatus: SaveStatus
  onBack: () => void
  onTitleChange: (title: string) => void
  onRetrySave: () => void
  onToggleFavorite: () => void
}

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }): React.JSX.Element {
  if (status === 'saving') return <span className="save-indicator is-saving"><LoaderCircle className="spin" size={14} />正在保存</span>
  if (status === 'dirty') return <span className="save-indicator"><Save size={14} />等待保存</span>
  if (status === 'error') {
    return (
      <button type="button" className="save-indicator is-error" onClick={onRetry}>
        <CircleAlert size={14} />保存失败，重试
      </button>
    )
  }
  if (status === 'saved') return <span className="save-indicator is-saved"><Check size={14} />已保存</span>
  return <span className="save-indicator"><Check size={14} />已同步</span>
}

export function DetailBar({
  entry,
  saveStatus,
  onBack,
  onTitleChange,
  onRetrySave,
  onToggleFavorite
}: DetailBarProps): React.JSX.Element {
  return (
    <header className="detail-bar" aria-label="素材详情导航">
      <button type="button" className="button button--primary button--compact detail-bar__back" onClick={onBack}>
        <ArrowLeft size={15} />素材库
      </button>
      <div className="detail-bar__identity">
        <span>素材详情</span>
        <span className="detail-bar__separator">/</span>
        <input
          className="detail-title-input"
          value={entry?.title ?? ''}
          disabled={!entry}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder="未命名提示词"
          aria-label="提示词标题"
        />
      </div>
      <div className="detail-bar__status">
        <SaveIndicator status={saveStatus} onRetry={onRetrySave} />
        <IconButton
          label={entry?.favorite ? '取消收藏' : '收藏'}
          active={entry?.favorite}
          disabled={!entry}
          onClick={onToggleFavorite}
        >
          <Heart size={17} fill={entry?.favorite ? 'currentColor' : 'none'} />
        </IconButton>
      </div>
    </header>
  )
}
