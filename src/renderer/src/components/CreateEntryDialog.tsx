import { useEffect, useMemo, useState } from 'react'
import { Check, Image, Plus, Tag as TagIcon, Upload, Video, X } from 'lucide-react'
import type { Category, EntryCreateInput, EntryKind, Tag } from '../../../shared/models'
import { IconButton } from './IconButton'

interface CreateEntryDialogProps {
  open: boolean
  mode: 'new' | 'import'
  initialTitle: string
  initialKind: EntryKind
  importCount: number
  categories: Category[]
  tags: Tag[]
  onClose: () => void
  onCreateCategory: (name: string) => Promise<Category>
  onConfirm: (input: EntryCreateInput) => Promise<void>
}

function normalizeTagName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').slice(0, 60)
}

export function CreateEntryDialog({
  open,
  mode,
  initialTitle,
  initialKind,
  importCount,
  categories,
  tags,
  onClose,
  onCreateCategory,
  onConfirm
}: CreateEntryDialogProps): React.JSX.Element | null {
  const [title, setTitle] = useState(initialTitle)
  const [kind, setKind] = useState<EntryKind>(initialKind)
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [newTag, setNewTag] = useState('')
  const [showCategoryInput, setShowCategoryInput] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [categoryWorking, setCategoryWorking] = useState(false)
  const [categoryError, setCategoryError] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle(initialTitle)
    setKind(initialKind)
    setCategoryId(null)
    setSelectedTags([])
    setNewTag('')
    setShowCategoryInput(false)
    setNewCategory('')
    setCategoryWorking(false)
    setCategoryError('')
    setWorking(false)
  }, [initialKind, initialTitle, mode, open])

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !working) onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose, open, working])

  const tagNames = useMemo(() => {
    const names = new Map<string, string>()
    for (const tag of tags) names.set(tag.name.toLocaleLowerCase(), tag.name)
    for (const tag of selectedTags) names.set(tag.toLocaleLowerCase(), tag)
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [selectedTags, tags])

  if (!open) return null

  const toggleTag = (name: string): void => {
    const key = name.toLocaleLowerCase()
    setSelectedTags((current) => current.some((item) => item.toLocaleLowerCase() === key)
      ? current.filter((item) => item.toLocaleLowerCase() !== key)
      : [...current, name])
  }

  const addNewTag = (): void => {
    const name = normalizeTagName(newTag)
    if (!name) return
    setSelectedTags((current) => current.some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase())
      ? current
      : [...current, name])
    setNewTag('')
  }

  const addNewCategory = async (): Promise<void> => {
    const name = newCategory.trim().replace(/\s+/g, ' ').slice(0, 100)
    if (!name || categoryWorking) return
    const existing = categories.find((category) => category.name.toLocaleLowerCase() === name.toLocaleLowerCase())
    if (existing) {
      setCategoryId(existing.id)
      setNewCategory('')
      setShowCategoryInput(false)
      setCategoryError('')
      return
    }
    setCategoryWorking(true)
    setCategoryError('')
    try {
      const created = await onCreateCategory(name)
      setCategoryId(created.id)
      setNewCategory('')
      setShowCategoryInput(false)
    } catch (error) {
      setCategoryError(error instanceof Error && error.message ? error.message : '分类创建失败，请重试')
    } finally {
      setCategoryWorking(false)
    }
  }

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setWorking(true)
    try {
      await onConfirm({
        title: title.trim(),
        kind,
        categoryId,
        tagNames: selectedTags
      })
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !working && onClose()}>
      <form className="dialog create-entry-dialog" role="dialog" aria-modal="true" aria-labelledby="create-entry-title" onSubmit={(event) => void submit(event)}>
        <header className="dialog__header">
          <div>
            <span className="panel-kicker">{mode === 'import' ? '导入并归档' : '新建资料'}</span>
            <h2 id="create-entry-title">{mode === 'import' ? '创建导入素材' : '创建素材'}</h2>
          </div>
          <IconButton label="关闭创建窗口" disabled={working} onClick={onClose}><X size={18} /></IconButton>
        </header>

        <div className="create-entry-dialog__body">
          {mode === 'import' && (
            <div className="create-import-summary">
              <Upload size={17} />
              <span>已选择 {importCount} 个媒体文件，创建后会复制到便携资料目录。</span>
            </div>
          )}

          <label className="field">
            <span className="field-label">素材名称</span>
            <input
              autoFocus
              value={title}
              maxLength={500}
              placeholder="例如：雨夜霓虹街景"
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>

          <div className="create-entry-grid">
            <div className="field">
              <span className="field-label">素材类型</span>
              <div className="segmented-control segmented-control--create" role="group" aria-label="素材类型">
                <button type="button" className={kind === 'image' ? 'is-active' : ''} onClick={() => setKind('image')}><Image size={15} />生图</button>
                <button type="button" className={kind === 'video' ? 'is-active' : ''} onClick={() => setKind('video')}><Video size={15} />生视频</button>
              </div>
            </div>
            <div className="field create-category-field">
              <div className="field-label">
                <span>主分类 <small>单选</small></span>
                <button type="button" className="create-category-toggle" onClick={() => { setShowCategoryInput((value) => !value); setCategoryError('') }}>
                  <Plus size={12} />新建主分类
                </button>
              </div>
              <select aria-label="素材主分类" value={categoryId ?? ''} onChange={(event) => setCategoryId(event.target.value || null)}>
                <option value="">未设置主分类</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
              {showCategoryInput && (
                <div className="create-category-input">
                  <input
                    autoFocus
                    value={newCategory}
                    maxLength={100}
                    aria-label="新主分类名称"
                    placeholder="输入主分类名称"
                    onChange={(event) => setNewCategory(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void addNewCategory()
                      }
                    }}
                  />
                  <button type="button" className="button button--quiet button--compact" disabled={!newCategory.trim() || categoryWorking} onClick={() => void addNewCategory()}>
                    {categoryWorking ? '创建中' : '添加'}
                  </button>
                </div>
              )}
              {categoryError && <span className="field-error">{categoryError}</span>}
            </div>
          </div>

          <div className="field create-tag-field">
            <div className="field-label">
              <span>内容标签</span>
              <small>多选</small>
            </div>
            <div className="create-tag-list" role="group" aria-label="素材标签">
              {tagNames.length === 0 ? (
                <span className="create-tag-list__empty">还没有标签，可在下方直接创建</span>
              ) : tagNames.map((name) => {
                const active = selectedTags.some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase())
                return (
                  <button key={name} type="button" className={active ? 'is-active' : ''} aria-pressed={active} onClick={() => toggleTag(name)}>
                    {active ? <Check size={13} /> : <TagIcon size={13} />}
                    {name}
                  </button>
                )
              })}
            </div>
            <div className="create-tag-input">
              <TagIcon size={15} />
              <input
                value={newTag}
                maxLength={60}
                aria-label="新标签名称"
                placeholder="输入新标签，例如：人物、夜景、运镜"
                onChange={(event) => setNewTag(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    addNewTag()
                  }
                }}
              />
              <button type="button" className="button button--quiet button--compact" disabled={!newTag.trim()} onClick={addNewTag}><Plus size={14} />添加</button>
            </div>
          </div>
        </div>

        <footer className="dialog__footer">
          <button type="button" className="button button--quiet" disabled={working} onClick={onClose}>取消</button>
          <button type="submit" className="button button--primary" disabled={working}>
            {mode === 'import' ? <Upload size={16} /> : <Plus size={16} />}
            {working ? '正在创建' : mode === 'import' ? '创建并导入' : '创建素材'}
          </button>
        </footer>
      </form>
    </div>
  )
}
