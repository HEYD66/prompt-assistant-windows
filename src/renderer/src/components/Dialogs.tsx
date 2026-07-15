import { useEffect, useState } from 'react'
import {
  ArchiveRestore,
  DatabaseBackup,
  FolderCog,
  Eye,
  EyeOff,
  Layers3,
  Languages,
  Link2,
  Moon,
  Plus,
  RefreshCw,
  ScanSearch,
  Settings2,
  Sun,
  Trash2,
  X
} from 'lucide-react'
import type { Category, ModelCatalog, Platform, Settings } from '../../../shared/models'
import { IconButton } from './IconButton'

type SettingsTab = 'general' | 'translation' | 'categories' | 'platforms' | 'backup'

interface SettingsDialogProps {
  open: boolean
  initialTab: SettingsTab
  settings: Settings
  categories: Category[]
  platforms: Platform[]
  onClose: () => void
  onSave: (value: { settings: Settings; categories: Category[]; platforms: Platform[] }) => Promise<void>
  onListTranslationModels: (input: { apiBaseUrl: string; apiKey: string }) => Promise<ModelCatalog>
  onBackup: () => Promise<void>
  onRestore: () => Promise<void>
}

const CATEGORY_COLORS = ['#5c9dff', '#5fc6a9', '#efb657', '#f07e75', '#ad8bf4', '#82b4c8']

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

export function SettingsDialog({
  open,
  initialTab,
  settings,
  categories,
  platforms,
  onClose,
  onSave,
  onListTranslationModels,
  onBackup,
  onRestore
}: SettingsDialogProps): React.JSX.Element | null {
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  const [draftSettings, setDraftSettings] = useState(settings)
  const [draftCategories, setDraftCategories] = useState(categories)
  const [draftPlatforms, setDraftPlatforms] = useState(platforms)
  const [saving, setSaving] = useState(false)
  const [working, setWorking] = useState<'backup' | 'restore' | null>(null)
  const [showApiKey, setShowApiKey] = useState(false)
  const [modelCatalog, setModelCatalog] = useState<ModelCatalog>({ all: [], text: [], vision: [] })
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    setDraftSettings(settings)
    setDraftCategories(categories)
    setDraftPlatforms(platforms)
    setShowApiKey(false)
    setModelCatalog({ all: [], text: [], vision: [] })
    setModelsError(null)
  }, [categories, initialTab, open, platforms, settings])

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose, open])

  useEffect(() => {
    if (!open || tab !== 'translation') return
    const apiBaseUrl = draftSettings.translationApiBaseUrl.trim()
    const apiKey = draftSettings.translationApiKey.trim()
    if (!apiBaseUrl || !apiKey) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      setModelsLoading(true)
      setModelsError(null)
      void onListTranslationModels({ apiBaseUrl, apiKey })
        .then((models) => {
          if (cancelled) return
          setModelCatalog(models)
          setDraftSettings((current) => ({
            ...current,
            translationModel: models.text.includes(current.translationModel) ? current.translationModel : models.text[0] || current.translationModel,
            imageRecognitionModel: models.vision.includes(current.imageRecognitionModel) ? current.imageRecognitionModel : models.vision[0] || current.imageRecognitionModel
          }))
        })
        .catch((error: unknown) => {
          if (!cancelled) setModelsError(error instanceof Error ? error.message : '获取模型失败')
        })
        .finally(() => {
          if (!cancelled) setModelsLoading(false)
        })
    }, 650)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [draftSettings.translationApiBaseUrl, draftSettings.translationApiKey, onListTranslationModels, open, tab])

  if (!open) return null

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      await onSave({ settings: draftSettings, categories: draftCategories, platforms: draftPlatforms })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const runBackupAction = async (action: 'backup' | 'restore'): Promise<void> => {
    setWorking(action)
    try {
      if (action === 'backup') await onBackup()
      else await onRestore()
    } finally {
      setWorking(null)
    }
  }

  const loadTranslationModels = async (): Promise<void> => {
    setModelsLoading(true)
    setModelsError(null)
    try {
      const models = await onListTranslationModels({
        apiBaseUrl: draftSettings.translationApiBaseUrl,
        apiKey: draftSettings.translationApiKey
      })
      setModelCatalog(models)
      setDraftSettings((current) => ({
        ...current,
        translationModel: models.text.includes(current.translationModel) ? current.translationModel : models.text[0] || current.translationModel,
        imageRecognitionModel: models.vision.includes(current.imageRecognitionModel) ? current.imageRecognitionModel : models.vision[0] || current.imageRecognitionModel
      }))
    } catch (error) {
      setModelsError(error instanceof Error ? error.message : '获取模型失败')
    } finally {
      setModelsLoading(false)
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header className="dialog__header">
          <div><span className="panel-kicker">应用设置</span><h2 id="settings-title">设置</h2></div>
          <IconButton label="关闭设置" onClick={onClose}><X size={18} /></IconButton>
        </header>
        <div className="settings-layout">
          <nav className="settings-nav" aria-label="设置分类">
            <button type="button" className={tab === 'general' ? 'is-active' : ''} onClick={() => setTab('general')}><Settings2 size={16} />常规</button>
            <button type="button" className={tab === 'translation' ? 'is-active' : ''} onClick={() => setTab('translation')}><Languages size={16} />模型接口</button>
            <button type="button" className={tab === 'categories' ? 'is-active' : ''} onClick={() => setTab('categories')}><Layers3 size={16} />主分类</button>
            <button type="button" className={tab === 'platforms' ? 'is-active' : ''} onClick={() => setTab('platforms')}><Link2 size={16} />平台</button>
            <button type="button" className={tab === 'backup' ? 'is-active' : ''} onClick={() => setTab('backup')}><FolderCog size={16} />备份</button>
          </nav>

          <div className="settings-content">
            {tab === 'general' && (
              <div className="settings-section">
                <div className="settings-section__heading"><h3>外观与启动</h3><p>调整工作区的默认显示方式。</p></div>
                <div className="setting-row setting-row--stacked">
                  <div><strong>主题</strong><span>深色为默认外观，也可以跟随 Windows。</span></div>
                  <div className="segmented-control segmented-control--settings">
                    <button type="button" className={draftSettings.theme === 'dark' ? 'is-active' : ''} onClick={() => setDraftSettings({ ...draftSettings, theme: 'dark' })}><Moon size={15} />深色</button>
                    <button type="button" className={draftSettings.theme === 'light' ? 'is-active' : ''} onClick={() => setDraftSettings({ ...draftSettings, theme: 'light' })}><Sun size={15} />浅色</button>
                    <button type="button" className={draftSettings.theme === 'system' ? 'is-active' : ''} onClick={() => setDraftSettings({ ...draftSettings, theme: 'system' })}><Settings2 size={15} />跟随系统</button>
                  </div>
                </div>
                <div className="setting-row">
                  <div><strong>新建默认类型</strong><span>新建提示词时预先选择的内容类型。</span></div>
                  <select value={draftSettings.defaultKind} onChange={(event) => setDraftSettings({ ...draftSettings, defaultKind: event.target.value as 'image' | 'video' })}>
                    <option value="image">生图提示词</option><option value="video">生视频提示词</option>
                  </select>
                </div>
                <label className="setting-row">
                  <div><strong>删除前确认</strong><span>移除提示词前显示一次确认窗口。</span></div>
                  <input type="checkbox" className="switch" checked={draftSettings.confirmBeforeDelete} onChange={(event) => setDraftSettings({ ...draftSettings, confirmBeforeDelete: event.target.checked })} />
                </label>
              </div>
            )}

            {tab === 'categories' && (
              <div className="settings-section">
                <div className="settings-section__heading settings-section__heading--action">
                    <div><h3>主分类</h3><p>每条素材只能选择一个主分类，内容标签可以多选。</p></div>
                  <button type="button" className="button button--quiet button--compact" onClick={() => { const now = new Date().toISOString(); setDraftCategories([...draftCategories, { id: newId('category'), name: '新分类', color: CATEGORY_COLORS[draftCategories.length % CATEGORY_COLORS.length], createdAt: now, updatedAt: now }]) }}><Plus size={15} />添加</button>
                </div>
                <div className="editable-list">
                    {draftCategories.length === 0 && <div className="editable-list__empty">还没有自定义主分类</div>}
                  {draftCategories.map((category, index) => (
                    <div className="editable-row" key={category.id}>
                      <span className="category-color" style={{ backgroundColor: category.color ?? CATEGORY_COLORS[index % CATEGORY_COLORS.length] }} />
                      <input value={category.name} aria-label="分类名称" onChange={(event) => setDraftCategories(draftCategories.map((item) => item.id === category.id ? { ...item, name: event.target.value } : item))} />
                      <div className="color-swatches" aria-label="分类颜色">
                        {CATEGORY_COLORS.map((color) => <button type="button" key={color} className={category.color === color ? 'is-active' : ''} style={{ backgroundColor: color }} onClick={() => setDraftCategories(draftCategories.map((item) => item.id === category.id ? { ...item, color } : item))} aria-label={`使用颜色 ${color}`} />)}
                      </div>
                      <IconButton label="删除分类" variant="danger" onClick={() => setDraftCategories(draftCategories.filter((item) => item.id !== category.id))}><Trash2 size={16} /></IconButton>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'translation' && (
              <div className="settings-section">
                <div className="settings-section__heading">
                  <h3>翻译与识图模型</h3>
                  <p>支持 OpenAI Chat Completions 兼容接口，文本翻译和图片识别分别选择模型。</p>
                </div>
                <div className="translation-settings-grid">
                  <label className="settings-field settings-field--wide">
                    <span>接口地址</span>
                    <input
                      type="url"
                      value={draftSettings.translationApiBaseUrl}
                      aria-label="翻译接口地址"
                      placeholder="https://api.openai.com/v1"
                      onChange={(event) => setDraftSettings({ ...draftSettings, translationApiBaseUrl: event.target.value })}
                    />
                    <small>可填写服务根地址，或完整的 /chat/completions 地址。</small>
                  </label>
                  <label className="settings-field settings-field--wide">
                    <span>API Key</span>
                    <div className="secret-input">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={draftSettings.translationApiKey}
                        aria-label="翻译 API Key"
                        autoComplete="off"
                        placeholder="sk-..."
                        onChange={(event) => setDraftSettings({ ...draftSettings, translationApiKey: event.target.value })}
                      />
                      <IconButton label={showApiKey ? '隐藏 API Key' : '显示 API Key'} onClick={() => setShowApiKey((value) => !value)}>
                        {showApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                      </IconButton>
                    </div>
                    <small>密钥保存在本地资料库中，并会包含在完整备份内。</small>
                  </label>
                  <div className="settings-field">
                    <span>翻译模型（文本）</span>
                    <div className="model-input-row">
                      <select
                        value={draftSettings.translationModel}
                        aria-label="翻译模型名称"
                        onChange={(event) => setDraftSettings({ ...draftSettings, translationModel: event.target.value })}
                      >
                        {draftSettings.translationModel && !modelCatalog.text.includes(draftSettings.translationModel) && <option value={draftSettings.translationModel}>{draftSettings.translationModel}（当前）</option>}
                        {!modelCatalog.text.length && !draftSettings.translationModel && <option value="">暂无文本模型</option>}
                        {modelCatalog.text.map((model) => <option value={model} key={model}>{model}</option>)}
                      </select>
                      <IconButton label="重新获取模型" disabled={modelsLoading || !draftSettings.translationApiBaseUrl.trim()} onClick={() => void loadTranslationModels()}>
                        <RefreshCw size={15} className={modelsLoading ? 'spin' : ''} />
                      </IconButton>
                    </div>
                    <small className={modelsError ? 'model-status model-status--error' : 'model-status'}>
                      {modelsLoading ? '正在从服务端获取模型…' : modelsError ?? (modelCatalog.all.length ? `共 ${modelCatalog.all.length} 个，文本可用 ${modelCatalog.text.length} 个` : '填写接口与密钥后自动获取模型。')}
                    </small>
                  </div>
                  <label className="settings-field">
                    <span>识图模型（图片）</span>
                    <select
                      value={draftSettings.imageRecognitionModel}
                      aria-label="识图模型名称"
                      onChange={(event) => setDraftSettings({ ...draftSettings, imageRecognitionModel: event.target.value })}
                    >
                      {draftSettings.imageRecognitionModel && !modelCatalog.vision.includes(draftSettings.imageRecognitionModel) && <option value={draftSettings.imageRecognitionModel}>{draftSettings.imageRecognitionModel}（当前）</option>}
                      {!modelCatalog.vision.length && !draftSettings.imageRecognitionModel && <option value="">暂无识图模型</option>}
                      {modelCatalog.vision.map((model) => <option value={model} key={model}>{model}</option>)}
                    </select>
                    <small>{modelCatalog.all.length ? `识别到 ${modelCatalog.vision.length} 个支持图片输入的模型` : '获取模型后仅展示支持图片输入的模型。'}</small>
                  </label>
                  <label className="settings-field">
                    <span>翻译方式</span>
                    <select
                      value={draftSettings.translationTargetLanguage}
                      aria-label="翻译目标语言"
                      onChange={(event) => setDraftSettings({ ...draftSettings, translationTargetLanguage: event.target.value })}
                    >
                      <option value="auto-zh-en">自动中英互译</option>
                      <option value="English">英语</option>
                      <option value="Simplified Chinese">简体中文</option>
                      <option value="Japanese">日语</option>
                      <option value="Korean">韩语</option>
                    </select>
                  </label>
                </div>
                <div className="translation-privacy-note">
                  <Languages size={17} />
                  <span>译文和识图结果会缓存在本地；原文或图片、模型未变化时，再次使用不会请求服务端。</span>
                </div>
              </div>
            )}

            {tab === 'platforms' && (
              <div className="settings-section">
                <div className="settings-section__heading settings-section__heading--action">
                  <div><h3>AI 平台</h3><p>主操作会复制提示词并打开所选网址。</p></div>
                  <button type="button" className="button button--quiet button--compact" onClick={() => { const now = new Date().toISOString(); setDraftPlatforms([...draftPlatforms, { id: newId('platform'), name: '新平台', url: 'https://', kind: 'both', sortOrder: draftPlatforms.length, builtin: false, createdAt: now, updatedAt: now }]) }}><Plus size={15} />添加</button>
                </div>
                <div className="editable-list editable-list--platforms">
                  {draftPlatforms.length === 0 && <div className="editable-list__empty">还没有配置平台</div>}
                  {draftPlatforms.map((platform) => (
                    <div className="platform-row" key={platform.id}>
                      <div className="platform-row__fields">
                        <input value={platform.name} aria-label="平台名称" placeholder="平台名称" onChange={(event) => setDraftPlatforms(draftPlatforms.map((item) => item.id === platform.id ? { ...item, name: event.target.value } : item))} />
                        <input value={platform.url} aria-label="平台网址" type="url" placeholder="https://" onChange={(event) => setDraftPlatforms(draftPlatforms.map((item) => item.id === platform.id ? { ...item, url: event.target.value } : item))} />
                        <select value={platform.kind ?? 'both'} aria-label="平台类型" onChange={(event) => setDraftPlatforms(draftPlatforms.map((item) => item.id === platform.id ? { ...item, kind: event.target.value as Platform['kind'] } : item))}><option value="both">生图与视频</option><option value="image">仅生图</option><option value="video">仅视频</option></select>
                      </div>
                      <IconButton label="删除平台" variant="danger" onClick={() => setDraftPlatforms(draftPlatforms.filter((item) => item.id !== platform.id))}><Trash2 size={16} /></IconButton>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'backup' && (
              <div className="settings-section">
                <div className="settings-section__heading"><h3>便携数据</h3><p>备份包含资料库和原始媒体，不包含可重新生成的缩略图。</p></div>
                <div className="storage-path"><DatabaseBackup size={21} /><div><strong>提示词小助手数据</strong><span>数据目录位于 EXE 同级，可与应用一起移动。</span></div></div>
                <div className="backup-actions">
                  <button type="button" className="button button--primary" disabled={working !== null} onClick={() => void runBackupAction('backup')}><DatabaseBackup size={16} />{working === 'backup' ? '正在备份' : '创建完整备份'}</button>
                  <button type="button" className="button button--quiet" disabled={working !== null} onClick={() => void runBackupAction('restore')}><ArchiveRestore size={16} />{working === 'restore' ? '正在恢复' : '从备份恢复'}</button>
                </div>
              </div>
            )}
          </div>
        </div>
        <footer className="dialog__footer">
          <button type="button" className="button button--quiet" onClick={onClose}>取消</button>
          <button type="button" className="button button--primary" onClick={() => void save()} disabled={saving}>{saving ? '正在保存' : '保存设置'}</button>
        </footer>
      </section>
    </div>
  )
}

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  destructive?: boolean
  onConfirm: () => void
  onClose: () => void
}

export function ConfirmDialog({ open, title, description, confirmLabel = '确定', destructive = false, onConfirm, onClose }: ConfirmDialogProps): React.JSX.Element | null {
  if (!open) return null
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="dialog confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description">
        <header className="dialog__header"><div><span className="panel-kicker">请确认</span><h2 id="confirm-title">{title}</h2></div><IconButton label="关闭" onClick={onClose}><X size={18} /></IconButton></header>
        <p id="confirm-description">{description}</p>
        <footer className="dialog__footer"><button type="button" className="button button--quiet" onClick={onClose}>取消</button><button type="button" className={`button ${destructive ? 'button--danger' : 'button--primary'}`} onClick={onConfirm}>{confirmLabel}</button></footer>
      </section>
    </div>
  )
}

interface ImagePromptDialogProps {
  open: boolean
  text: string
  cached: boolean
  hasExistingPrompt: boolean
  onClose: () => void
  onApply: (mode: 'replace' | 'append') => void
}

export function ImagePromptDialog({ open, text, cached, hasExistingPrompt, onClose, onApply }: ImagePromptDialogProps): React.JSX.Element | null {
  if (!open) return null
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="dialog image-prompt-dialog" role="dialog" aria-modal="true" aria-labelledby="image-prompt-title">
        <header className="dialog__header">
          <div><span className="panel-kicker">{cached ? '本地缓存' : '识图完成'}</span><h2 id="image-prompt-title">图像反推提示词</h2></div>
          <IconButton label="关闭识图结果" onClick={onClose}><X size={18} /></IconButton>
        </header>
        <div className="image-prompt-dialog__body">
          <div className="image-prompt-dialog__label"><ScanSearch size={16} /><span>识别结果</span></div>
          <textarea value={text} readOnly rows={10} aria-label="图像反推结果" />
          <small>{cached ? '图片和模型未变化，本次未请求服务端。' : '结果已缓存在本地，下次可直接读取。'}</small>
        </div>
        <footer className="dialog__footer">
          <button type="button" className="button button--quiet" onClick={onClose}>取消</button>
          {hasExistingPrompt && <button type="button" className="button button--quiet" onClick={() => onApply('append')}>追加到正向提示词</button>}
          <button type="button" className="button button--primary" onClick={() => onApply('replace')}>{hasExistingPrompt ? '覆盖正向提示词' : '填入正向提示词'}</button>
        </footer>
      </section>
    </div>
  )
}
