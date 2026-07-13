import { useState } from 'react'
import {
  Check,
  ChevronDown,
  CircleAlert,
  Copy,
  Download,
  ExternalLink,
  Heart,
  Image,
  LoaderCircle,
  Plus,
  RotateCw,
  Save,
  Tag as TagIcon,
  Trash2,
  Video,
  X
} from 'lucide-react'
import type { Category, Entry, Platform, Tag } from '../../../shared/models'
import type { SaveStatus } from '../ui-types'
import { IconButton } from './IconButton'

interface EditorFormProps {
  entry: Entry | null
  categories: Category[]
  platforms: Platform[]
  saveStatus: SaveStatus
  onPatch: (patch: Partial<Entry>) => void
  onRetrySave: () => void
  onToggleFavorite: () => void
  onCopyAndOpen: () => void
  onCopyOnly: () => void
  onDuplicate: () => void
  onExport: () => void
  onDelete: () => void
  onOpenSettings: (tab?: 'general' | 'categories' | 'platforms' | 'backup') => void
  onNew: () => void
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

function FieldLabel({ children, optional }: { children: React.ReactNode; optional?: boolean }): React.JSX.Element {
  return (
    <span className="field-label">
      {children}
      {optional && <small>可选</small>}
    </span>
  )
}

function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  ariaLabel
}: {
  value: number | null
  onChange: (value: number | null) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
  ariaLabel: string
}): React.JSX.Element {
  return (
    <div className="number-field">
      <input
        type="number"
        value={value ?? ''}
        min={min}
        max={max}
        step={step}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
      />
      {suffix && <span>{suffix}</span>}
    </div>
  )
}

export function EditorForm({
  entry,
  categories,
  platforms,
  saveStatus,
  onPatch,
  onRetrySave,
  onToggleFavorite,
  onCopyAndOpen,
  onCopyOnly,
  onDuplicate,
  onExport,
  onDelete,
  onOpenSettings,
  onNew
}: EditorFormProps): React.JSX.Element {
  const [tagInput, setTagInput] = useState('')

  if (!entry) {
    return (
      <section className="editor-panel editor-panel--empty">
        <div className="editor-empty">
          <div className="editor-empty__monogram">Aa</div>
          <strong>选择或新建一条提示词</strong>
          <p>内容描述、生成参数和平台设置会显示在这里</p>
          <button type="button" className="button button--primary" onClick={onNew}>
            <Plus size={16} />新建提示词
          </button>
        </div>
      </section>
    )
  }

  const addTag = (): void => {
    const name = tagInput.trim().replace(/^#/, '')
    if (!name || entry.tags.some((tag) => tag.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setTagInput('')
      return
    }
    onPatch({ tags: [...entry.tags, { id: `draft-${name}`, name, createdAt: new Date().toISOString() }] })
    setTagInput('')
  }

  const removeTag = (tag: Tag): void => {
    onPatch({ tags: entry.tags.filter((candidate) => (candidate.id ?? candidate.name) !== (tag.id ?? tag.name)) })
  }

  const imageParams = entry.imageParameters
  const videoParams = entry.videoParameters
  const selectedPlatform = platforms.find((platform) => platform.id === entry.platformId) ?? null

  return (
    <section className="editor-panel" aria-label="素材详情编辑器">
      <div className="editor-header">
        <div className="editor-header__main">
          <span className="panel-kicker">素材详情</span>
          <input
            className="title-input"
            value={entry.title}
            onChange={(event) => onPatch({ title: event.target.value })}
            placeholder="未命名提示词"
            aria-label="提示词标题"
          />
        </div>
        <div className="editor-header__status">
          <SaveIndicator status={saveStatus} onRetry={onRetrySave} />
          <IconButton label={entry.favorite ? '取消收藏' : '收藏'} active={entry.favorite} onClick={onToggleFavorite}>
            <Heart size={18} fill={entry.favorite ? 'currentColor' : 'none'} />
          </IconButton>
        </div>
      </div>

      <div className="editor-scroll">
        <div className="kind-switch-row">
          <div className="segmented-control segmented-control--kind" aria-label="提示词类型">
            <button
              type="button"
              className={entry.kind === 'image' ? 'is-active' : ''}
              onClick={() => onPatch({ kind: 'image' })}
              aria-pressed={entry.kind === 'image'}
            >
              <Image size={16} />生图
            </button>
            <button
              type="button"
              className={entry.kind === 'video' ? 'is-active' : ''}
              onClick={() => onPatch({ kind: 'video' })}
              aria-pressed={entry.kind === 'video'}
            >
              <Video size={16} />生视频
            </button>
          </div>
          <span className="entry-id">ID · {entry.id.slice(0, 8).toUpperCase()}</span>
        </div>

        <div className="form-section form-section--prompt">
          <div className="section-heading">
            <div><span>01</span><strong>提示词内容</strong></div>
            <small>{entry.positivePrompt.length} 字</small>
          </div>
          <label className="field field--textarea field--primary">
            <FieldLabel>正向提示词</FieldLabel>
            <textarea
              value={entry.positivePrompt}
              onChange={(event) => onPatch({ positivePrompt: event.target.value })}
              placeholder="描述主体、场景、光线、构图、风格和画面细节…"
              rows={6}
            />
          </label>
          <label className="field field--textarea">
            <FieldLabel optional>负向提示词</FieldLabel>
            <textarea
              value={entry.negativePrompt}
              onChange={(event) => onPatch({ negativePrompt: event.target.value })}
              placeholder="不希望出现的元素、瑕疵或风格…"
              rows={3}
            />
          </label>
        </div>

        <div className="form-section">
          <div className="section-heading"><div><span>02</span><strong>归档与平台</strong></div></div>
          <div className="form-grid form-grid--2">
            <label className="field">
              <FieldLabel>主分类（单选）</FieldLabel>
              <div className="select-shell">
                <select value={entry.categoryId ?? ''} onChange={(event) => onPatch({ categoryId: event.target.value || null })}>
                  <option value="">未设置主分类</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
                <ChevronDown size={14} />
              </div>
              <button type="button" className="inline-manage" onClick={() => onOpenSettings('categories')}>管理主分类</button>
            </label>
            <label className="field">
              <FieldLabel>目标平台</FieldLabel>
              <div className="select-shell">
                <select value={entry.platformId ?? ''} onChange={(event) => onPatch({ platformId: event.target.value || null })}>
                  <option value="">未选择</option>
                  {platforms.filter((platform) => !platform.kind || platform.kind === 'both' || platform.kind === entry.kind).map((platform) => (
                    <option key={platform.id} value={platform.id}>{platform.name}</option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </div>
              <button type="button" className="inline-manage" onClick={() => onOpenSettings('platforms')}>管理平台</button>
            </label>
          </div>
          <div className="form-grid form-grid--2">
            <div className="field">
              <FieldLabel optional>内容标签（多选）</FieldLabel>
              <div className="tag-editor">
                {entry.tags.map((tag) => (
                  <span className="tag-chip" key={tag.id ?? tag.name}>
                    #{tag.name}
                    <button type="button" onClick={() => removeTag(tag)} aria-label={`移除标签 ${tag.name}`}><X size={12} /></button>
                  </span>
                ))}
                <div className="tag-editor__input">
                  <TagIcon size={14} />
                  <input
                    value={tagInput}
                    onChange={(event) => setTagInput(event.target.value)}
                    onBlur={addTag}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ',') {
                        event.preventDefault()
                        addTag()
                      }
                    }}
                    placeholder={entry.tags.length ? '添加' : '输入标签'}
                    aria-label="添加标签"
                  />
                </div>
              </div>
            </div>
            <label className="field">
              <FieldLabel optional>模型</FieldLabel>
              <input value={entry.model} onChange={(event) => onPatch({ model: event.target.value })} placeholder="例如 Seedance 2.0" />
            </label>
          </div>
        </div>

        <div className="form-section">
          <div className="section-heading"><div><span>03</span><strong>{entry.kind === 'image' ? '画面参数' : '视频参数'}</strong></div></div>
          {entry.kind === 'image' ? (
            <>
              <div className="form-grid form-grid--3">
                <label className="field">
                  <FieldLabel>画面比例</FieldLabel>
                  <div className="select-shell">
                    <select value={imageParams.aspectRatio} onChange={(event) => onPatch({ imageParameters: { ...imageParams, aspectRatio: event.target.value } })}>
                      {['1:1', '3:4', '4:3', '9:16', '16:9', '21:9'].map((ratio) => <option key={ratio}>{ratio}</option>)}
                    </select><ChevronDown size={14} />
                  </div>
                </label>
                <label className="field"><FieldLabel optional>宽度</FieldLabel><NumberField value={imageParams.width} onChange={(width) => onPatch({ imageParameters: { ...imageParams, width } })} min={64} max={8192} step={64} suffix="px" ariaLabel="图像宽度" /></label>
                <label className="field"><FieldLabel optional>高度</FieldLabel><NumberField value={imageParams.height} onChange={(height) => onPatch({ imageParameters: { ...imageParams, height } })} min={64} max={8192} step={64} suffix="px" ariaLabel="图像高度" /></label>
              </div>
              <div className="form-grid form-grid--2">
                <label className="field"><FieldLabel optional>风格</FieldLabel><input value={imageParams.style} onChange={(event) => onPatch({ imageParameters: { ...imageParams, style: event.target.value } })} placeholder="电影感、写实、插画…" /></label>
                <label className="field"><FieldLabel optional>采样器</FieldLabel><input value={imageParams.sampler} onChange={(event) => onPatch({ imageParameters: { ...imageParams, sampler: event.target.value } })} placeholder="DPM++ 2M Karras" /></label>
              </div>
              <div className="form-grid form-grid--3">
                <label className="field"><FieldLabel optional>步数</FieldLabel><NumberField value={imageParams.steps} onChange={(steps) => onPatch({ imageParameters: { ...imageParams, steps } })} min={1} max={200} ariaLabel="采样步数" /></label>
                <label className="field"><FieldLabel optional>CFG</FieldLabel><NumberField value={imageParams.cfgScale} onChange={(cfgScale) => onPatch({ imageParameters: { ...imageParams, cfgScale } })} min={0} max={30} step={0.5} ariaLabel="CFG" /></label>
                <label className="field"><FieldLabel optional>种子</FieldLabel><input value={imageParams.seed} onChange={(event) => onPatch({ imageParameters: { ...imageParams, seed: event.target.value } })} placeholder="随机" /></label>
              </div>
            </>
          ) : (
            <>
              <div className="form-grid form-grid--3">
                <label className="field">
                  <FieldLabel>画面比例</FieldLabel>
                  <div className="select-shell"><select value={videoParams.aspectRatio} onChange={(event) => onPatch({ videoParameters: { ...videoParams, aspectRatio: event.target.value } })}>{['16:9', '9:16', '1:1', '4:3', '21:9'].map((ratio) => <option key={ratio}>{ratio}</option>)}</select><ChevronDown size={14} /></div>
                </label>
                <label className="field"><FieldLabel>时长</FieldLabel><NumberField value={videoParams.duration} onChange={(duration) => onPatch({ videoParameters: { ...videoParams, duration } })} min={1} max={120} suffix="秒" ariaLabel="视频时长" /></label>
                <label className="field"><FieldLabel optional>帧率</FieldLabel><NumberField value={videoParams.fps} onChange={(fps) => onPatch({ videoParameters: { ...videoParams, fps } })} min={1} max={120} suffix="fps" ariaLabel="帧率" /></label>
              </div>
              <div className="form-grid form-grid--2">
                <label className="field"><FieldLabel optional>镜头运动</FieldLabel><input value={videoParams.cameraMotion} onChange={(event) => onPatch({ videoParameters: { ...videoParams, cameraMotion: event.target.value } })} placeholder="缓慢推进、环绕、手持跟拍…" /></label>
                <label className="field">
                  <FieldLabel optional>运动强度</FieldLabel>
                  <div className="range-field"><input type="range" min="0" max="100" value={videoParams.motionStrength ?? 50} onChange={(event) => onPatch({ videoParameters: { ...videoParams, motionStrength: Number(event.target.value) } })} /><output>{videoParams.motionStrength ?? 50}</output></div>
                </label>
              </div>
              <div className="form-grid form-grid--2">
                <label className="field field--textarea"><FieldLabel optional>首帧说明</FieldLabel><textarea rows={3} value={videoParams.startFramePrompt} onChange={(event) => onPatch({ videoParameters: { ...videoParams, startFramePrompt: event.target.value } })} placeholder="镜头开始时的画面…" /></label>
                <label className="field field--textarea"><FieldLabel optional>尾帧说明</FieldLabel><textarea rows={3} value={videoParams.endFramePrompt} onChange={(event) => onPatch({ videoParameters: { ...videoParams, endFramePrompt: event.target.value } })} placeholder="镜头结束时的画面…" /></label>
              </div>
            </>
          )}
        </div>

        <div className="form-section form-section--last">
          <div className="section-heading"><div><span>04</span><strong>备注</strong></div></div>
          <label className="field field--textarea">
            <FieldLabel optional>创作记录</FieldLabel>
            <textarea value={entry.notes} onChange={(event) => onPatch({ notes: event.target.value })} placeholder="记录效果、版本差异或需要再次尝试的方向…" rows={4} />
          </label>
        </div>
      </div>

      <div className="editor-actions">
        <div className="editor-actions__secondary">
          <IconButton label="复制副本" onClick={onDuplicate}><Copy size={17} /></IconButton>
          <IconButton label="导出条目" onClick={onExport}><Download size={17} /></IconButton>
          <IconButton label="删除条目" variant="danger" onClick={onDelete}><Trash2 size={17} /></IconButton>
        </div>
        <button type="button" className="button button--quiet copy-button" onClick={onCopyOnly} disabled={!entry.positivePrompt.trim()}>
          <Copy size={16} />复制完整提示词
        </button>
        <button type="button" className="button button--primary launch-button" onClick={onCopyAndOpen} disabled={!entry.positivePrompt.trim()}>
          {selectedPlatform ? <ExternalLink size={17} /> : <Copy size={17} />}
          <span>{selectedPlatform ? `复制完整提示词并打开 ${selectedPlatform.name}` : '复制完整提示词'}</span>
        </button>
      </div>
    </section>
  )
}
