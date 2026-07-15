import {
  AppWindow,
  ChevronDown,
  Heart,
  ImagePlus,
  Images,
  Maximize2,
  Menu,
  Minus,
  Moon,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Video,
  X
} from 'lucide-react'
import type { Category, EntryKind, ThemeMode } from '../../../shared/models'
import { IconButton } from './IconButton'

interface TopBarProps {
  query: string
  categoryId: string | null
  kind: EntryKind | 'all'
  favoriteOnly: boolean
  libraryActive: boolean
  theme: ThemeMode
  categories: Category[]
  onQueryChange: (query: string) => void
  onCategoryChange: (categoryId: string | null) => void
  onKindChange: (kind: EntryKind | 'all') => void
  onFavoriteChange: (value: boolean) => void
  onOpenLibrary: (kind: EntryKind) => void
  onNew: () => void
  onImport: () => void
  onOpenSettings: () => void
  onThemeCycle: () => void
  onWindowAction: (action: 'minimize' | 'maximize' | 'close') => void
}

export function TopBar({
  query,
  categoryId,
  kind,
  favoriteOnly,
  libraryActive,
  theme,
  categories,
  onQueryChange,
  onCategoryChange,
  onKindChange,
  onFavoriteChange,
  onOpenLibrary,
  onNew,
  onImport,
  onOpenSettings,
  onThemeCycle,
  onWindowAction
}: TopBarProps): React.JSX.Element {
  const hasAdvancedFilter = kind !== 'all' || favoriteOnly

  return (
    <header className="topbar app-drag-region">
      <div className="topbar__brand app-drag-region">
        <div className="brand-mark" aria-hidden="true">
          <Sparkles size={16} strokeWidth={2.2} />
        </div>
        <div className="brand-copy">
          <strong>提示词小助手</strong>
          <span>Prompt Studio</span>
        </div>
      </div>

      <nav className="topbar__library-switch no-drag" aria-label="素材库切换">
        <button
          type="button"
          className={`topbar__library-button ${libraryActive && kind === 'image' ? 'is-active' : ''}`}
          onClick={() => onOpenLibrary('image')}
          aria-current={libraryActive && kind === 'image' ? 'page' : undefined}
          title="图片库"
        >
          <Images size={16} />
          <span>图片库</span>
        </button>
        <button
          type="button"
          className={`topbar__library-button ${libraryActive && kind === 'video' ? 'is-active' : ''}`}
          onClick={() => onOpenLibrary('video')}
          aria-current={libraryActive && kind === 'video' ? 'page' : undefined}
          title="视频库"
        >
          <Video size={16} />
          <span>视频库</span>
        </button>
      </nav>

      <div className="topbar__workspace no-drag">
        <button type="button" className="button button--primary button--compact" aria-label="新建" title="新建素材" onClick={onNew}>
          <Plus size={16} />
          <span>新建</span>
        </button>
        <button type="button" className="button button--quiet button--compact" aria-label="导入" title="导入媒体" onClick={onImport}>
          <ImagePlus size={16} />
          <span>导入</span>
        </button>

      </div>

      <div className="topbar__search no-drag">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索标题、提示词、标签"
          aria-label="搜索资料库"
          data-search-input
        />
        {query && (
          <IconButton label="清空搜索" className="search-clear" onClick={() => onQueryChange('')}>
            <X size={14} />
          </IconButton>
        )}
      </div>

      <div className="topbar__filters no-drag">
        <label className="select-shell select-shell--toolbar">
          <Menu size={15} aria-hidden="true" />
          <select
            value={categoryId ?? ''}
            onChange={(event) => onCategoryChange(event.target.value || null)}
            aria-label="按主分类筛选"
          >
            <option value="">全部</option>
            <option value="__uncategorized__">默认</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </label>

        <div className="toolbar-popover-anchor">
          <IconButton label="类型筛选" active={hasAdvancedFilter} className="filter-button">
            <SlidersHorizontal size={17} />
          </IconButton>
          <div className="filter-menu" role="group" aria-label="类型和收藏筛选">
            <span className="filter-menu__label">内容类型</span>
            <div className="segmented-control segmented-control--wide">
              {(['all', 'image', 'video'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={kind === value ? 'is-active' : ''}
                  onClick={() => onKindChange(value)}
                >
                  {value === 'all' ? '全部' : value === 'image' ? '生图' : '生视频'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`filter-menu__favorite ${favoriteOnly ? 'is-active' : ''}`}
              onClick={() => onFavoriteChange(!favoriteOnly)}
            >
              <Heart size={15} fill={favoriteOnly ? 'currentColor' : 'none'} />
              仅看收藏
            </button>
          </div>
        </div>

        <IconButton label={`切换主题，当前${theme === 'dark' ? '深色' : theme === 'light' ? '浅色' : '跟随系统'}`} onClick={onThemeCycle}>
          {theme === 'dark' ? <Moon size={17} /> : theme === 'light' ? <Sun size={17} /> : <AppWindow size={17} />}
        </IconButton>
        <IconButton label="设置" onClick={onOpenSettings}>
          <Settings size={17} />
        </IconButton>
      </div>

      <div className="window-controls no-drag" aria-label="窗口控制">
        <IconButton label="最小化" onClick={() => onWindowAction('minimize')}>
          <Minus size={16} />
        </IconButton>
        <IconButton label="最大化或还原" onClick={() => onWindowAction('maximize')}>
          <Maximize2 size={14} />
        </IconButton>
        <IconButton label="关闭" variant="danger" onClick={() => onWindowAction('close')}>
          <X size={17} />
        </IconButton>
      </div>
    </header>
  )
}
