import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Image,
  Languages,
  LoaderCircle,
  Plus,
  Trash2,
  Video,
  X
} from 'lucide-react'
import type { Category, Entry, Platform, PromptTranslationField, Tag } from '../../../shared/models'
import { IconButton } from './IconButton'

const COLLAPSED_TAG_LIMIT = 2

interface EditorFormProps {
  entry: Entry | null
  categories: Category[]
  platforms: Platform[]
  onPatch: (patch: Partial<Entry>) => void
  onCopyAndOpen: () => void
  onCopyPromptField: (field: 'positivePrompt' | 'negativePrompt') => void
  translationBusy: PromptTranslationField | null
  onTranslate: (field: PromptTranslationField) => void
  onDuplicate: () => void
  onExport: () => void
  onDelete: () => void
  onOpenSettings: (tab?: 'general' | 'translation' | 'categories' | 'platforms' | 'backup') => void
  onNew: () => void
}

function FieldLabel({ children, optional, action }: { children: React.ReactNode; optional?: boolean; action?: React.ReactNode }): React.JSX.Element {
  return (
    <span className="field-label">
      <span>{children}</span>
      <span className="field-label__tools">
        {optional && <small>可选</small>}
        {action}
      </span>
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
  onPatch,
  onCopyAndOpen,
  onCopyPromptField,
  translationBusy,
  onTranslate,
  onDuplicate,
  onExport,
  onDelete,
  onOpenSettings,
  onNew
}: EditorFormProps): React.JSX.Element {
  const [tagInput, setTagInput] = useState('')
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const [tagsExpanded, setTagsExpanded] = useState(false)
  const [parametersCollapsed, setParametersCollapsed] = useState(true)
  const tagEditorRef = useRef<HTMLDivElement>(null)
  const tagInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setTagsExpanded(false)
    setTagInput('')
    setTagInputOpen(false)
    setParametersCollapsed(true)
  }, [entry?.id])

  useEffect(() => {
    if (!tagsExpanded && !tagInputOpen) return
    const close = (event: PointerEvent): void => {
      if (!tagEditorRef.current?.contains(event.target as Node)) {
        setTagsExpanded(false)
        setTagInputOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setTagsExpanded(false)
        setTagInputOpen(false)
      }
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [tagInputOpen, tagsExpanded])

  useEffect(() => {
    if (tagInputOpen) tagInputRef.current?.focus()
  }, [tagInputOpen])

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
    setTagInputOpen(false)
  }

  const removeTag = (tag: Tag): void => {
    onPatch({ tags: entry.tags.filter((candidate) => (candidate.id ?? candidate.name) !== (tag.id ?? tag.name)) })
  }

  const imageParams = entry.imageParameters
  const videoParams = entry.videoParameters
  const selectedPlatform = platforms.find((platform) => platform.id === entry.platformId) ?? null
  const hasCollapsedTags = entry.tags.length > COLLAPSED_TAG_LIMIT
  const visibleTags = hasCollapsedTags ? entry.tags.slice(0, COLLAPSED_TAG_LIMIT) : entry.tags
  const translationButton = (field: PromptTranslationField, label: string, hasText: boolean): React.JSX.Element => (
    <button
      type="button"
      className="translate-field-button"
      aria-label={`翻译${label}`}
      disabled={!hasText || translationBusy !== null}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onTranslate(field)
      }}
    >
      {translationBusy === field ? <LoaderCircle size={12} className="spin" /> : <Languages size={12} />}
      {translationBusy === field ? '翻译中' : '翻译'}
    </button>
  )
  const copyFieldButton = (field: 'positivePrompt' | 'negativePrompt', label: string, hasText: boolean): React.JSX.Element => (
    <button
      type="button"
      className="copy-field-button"
      aria-label={`复制${label}`}
      title={`复制${label}`}
      disabled={!hasText}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onCopyPromptField(field)
      }}
    >
      <Copy size={12} />复制
    </button>
  )

  return (
    <section className="editor-panel" aria-label="素材详情编辑器">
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
            <strong>提示词内容</strong>
            <small>{entry.positivePrompt.length} 字</small>
          </div>
          <div className="field field--textarea field--primary">
            <FieldLabel action={<>{copyFieldButton('positivePrompt', '正向内容', Boolean(entry.positivePrompt.trim()))}{translationButton('positivePrompt', '正向内容', Boolean(entry.positivePrompt.trim()))}</>}>正向提示词</FieldLabel>
            <textarea
              aria-label="正向提示词"
              value={entry.positivePrompt}
              onChange={(event) => onPatch({ positivePrompt: event.target.value })}
              placeholder="描述主体、场景、光线、构图、风格和画面细节…"
              rows={6}
            />
          </div>
          <div className="field field--textarea">
            <FieldLabel optional action={<>{copyFieldButton('negativePrompt', '负向内容', Boolean(entry.negativePrompt.trim()))}{translationButton('negativePrompt', '负向内容', Boolean(entry.negativePrompt.trim()))}</>}>负向提示词</FieldLabel>
            <textarea
              aria-label="负向提示词"
              value={entry.negativePrompt}
              onChange={(event) => onPatch({ negativePrompt: event.target.value })}
              placeholder="不希望出现的元素、瑕疵或风格…"
              rows={3}
            />
          </div>
        </div>

        <div className="form-section">
          <div className="section-heading"><strong>归档与平台</strong></div>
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
              <div className={`tag-editor ${hasCollapsedTags ? 'is-collapsed' : ''}`} ref={tagEditorRef}>
                {visibleTags.map((tag) => (
                  <span className="tag-chip" key={tag.id ?? tag.name}>
                    #{tag.name}
                    <button type="button" onClick={() => removeTag(tag)} aria-label={`移除标签 ${tag.name}`}><X size={12} /></button>
                  </span>
                ))}
                <div className="tag-editor__actions">
                  {hasCollapsedTags && (
                    <button
                      type="button"
                      className="tag-editor__toggle"
                      aria-expanded={tagsExpanded}
                      aria-label={tagsExpanded ? '收起内容标签' : `展开其余 ${entry.tags.length - COLLAPSED_TAG_LIMIT} 个标签`}
                      title={tagsExpanded ? '收起标签' : `展开其余 ${entry.tags.length - COLLAPSED_TAG_LIMIT} 个标签`}
                      onClick={() => {
                        setTagInputOpen(false)
                        setTagsExpanded((value) => !value)
                      }}
                    >
                      {tagsExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                  )}
                  <button
                    type="button"
                    className="tag-editor__add"
                    aria-label="添加标签"
                    title="添加标签"
                    aria-expanded={tagInputOpen}
                    onClick={() => {
                      setTagsExpanded(false)
                      setTagInputOpen((value) => !value)
                    }}
                  >
                    <Plus size={14} />
                  </button>
                </div>
                {tagInputOpen && (
                  <div className="tag-editor__add-popover">
                    <input
                      ref={tagInputRef}
                      value={tagInput}
                      onChange={(event) => setTagInput(event.target.value)}
                      onBlur={() => tagInput.trim() && addTag()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ',') {
                          event.preventDefault()
                          addTag()
                        }
                      }}
                      placeholder="输入标签后按回车"
                      aria-label="标签名称"
                    />
                  </div>
                )}
                {hasCollapsedTags && tagsExpanded && (
                  <div className="tag-editor__popover" role="region" aria-label="全部内容标签">
                    <div className="tag-editor__popover-heading"><span>全部标签</span><small>{entry.tags.length} 个</small></div>
                    <div className="tag-editor__popover-list">
                      {entry.tags.map((tag) => (
                        <span className="tag-chip" key={tag.id ?? tag.name}>
                          #{tag.name}
                          <button type="button" onClick={() => removeTag(tag)} aria-label={`移除标签 ${tag.name}`}><X size={12} /></button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <label className="field">
              <FieldLabel optional>模型</FieldLabel>
              <input value={entry.model} onChange={(event) => onPatch({ model: event.target.value })} placeholder="例如 Seedance 2.0" />
            </label>
          </div>
        </div>

        <div className="form-section">
          <div className="section-heading">
            <strong>{entry.kind === 'image' ? '画面参数' : '视频参数'}</strong>
            <button
              type="button"
              className="section-collapse-button"
              aria-expanded={!parametersCollapsed}
              onClick={() => setParametersCollapsed((value) => !value)}
            >
              {parametersCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              {parametersCollapsed ? '展开' : '收起'}
            </button>
          </div>
          {!parametersCollapsed && (entry.kind === 'image' ? (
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
                <div className="field field--textarea">
                  <FieldLabel optional action={translationButton('startFramePrompt', '首帧内容', Boolean(videoParams.startFramePrompt.trim()))}>首帧说明</FieldLabel>
                  <textarea aria-label="首帧说明" rows={3} value={videoParams.startFramePrompt} onChange={(event) => onPatch({ videoParameters: { ...videoParams, startFramePrompt: event.target.value } })} placeholder="镜头开始时的画面…" />
                </div>
                <div className="field field--textarea">
                  <FieldLabel optional action={translationButton('endFramePrompt', '尾帧内容', Boolean(videoParams.endFramePrompt.trim()))}>尾帧说明</FieldLabel>
                  <textarea aria-label="尾帧说明" rows={3} value={videoParams.endFramePrompt} onChange={(event) => onPatch({ videoParameters: { ...videoParams, endFramePrompt: event.target.value } })} placeholder="镜头结束时的画面…" />
                </div>
              </div>
            </>
          ))}
        </div>

        <div className="form-section form-section--last">
          <div className="section-heading"><strong>备注</strong></div>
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
        <button type="button" className="button button--quiet copy-button" onClick={() => onCopyPromptField('positivePrompt')} disabled={!entry.positivePrompt.trim()}>
          <Copy size={16} />仅复制正向
        </button>
        <button type="button" className="button button--primary launch-button" onClick={onCopyAndOpen} disabled={!entry.positivePrompt.trim()}>
          {selectedPlatform ? <ExternalLink size={17} /> : <Copy size={17} />}
          <span>{selectedPlatform ? `复制并打开 ${selectedPlatform.name}` : '复制完整提示词'}</span>
        </button>
      </div>
    </section>
  )
}
