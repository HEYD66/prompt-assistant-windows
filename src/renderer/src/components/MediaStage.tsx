import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Copy,
  Expand,
  FileQuestion,
  Image as ImageIcon,
  ImagePlus,
  LoaderCircle,
  MoreHorizontal,
  Play,
  RefreshCw,
  ScanSearch,
  Star,
  Trash2,
  Video,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import type { Entry, MediaAsset } from '../../../shared/models'
import { IconButton } from './IconButton'

interface MediaStageProps {
  entry: Entry | null
  activeMediaId: string | null
  busy?: boolean
  onActiveMediaChange: (id: string) => void
  onImport: () => void
  onDropFiles: (files: File[]) => void
  onSetCover: (mediaId: string) => void
  onRemove: (mediaId: string) => void
  onReorder: (mediaIds: string[]) => void
  onMetadata: (mediaId: string, input: { width?: number; height?: number; duration?: number }) => void
  onThumbnail: (mediaId: string, bytes: Uint8Array) => void
  onCopyMedia: (mediaId: string) => void
  onDragMedia: (mediaId: string) => void
  recognizingMediaId?: string | null
  onRecognizeImage: (mediaId: string) => void
  onRetry?: () => void
}

function formatDuration(seconds?: number | null): string {
  if (!seconds || !Number.isFinite(seconds)) return ''
  const minutes = Math.floor(seconds / 60)
  const rest = Math.floor(seconds % 60)
  return `${minutes}:${rest.toString().padStart(2, '0')}`
}

export function MediaStage({
  entry,
  activeMediaId,
  busy = false,
  onActiveMediaChange,
  onImport,
  onDropFiles,
  onSetCover,
  onRemove,
  onReorder,
  onMetadata,
  onThumbnail,
  onCopyMedia,
  onDragMedia,
  recognizingMediaId = null,
  onRecognizeImage,
  onRetry
}: MediaStageProps): React.JSX.Element {
  const stageRef = useRef<HTMLDivElement>(null)
  const imageScrollRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef(1)
  const pendingZoomScrollRef = useRef<{ left: number; top: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const [draggedMediaId, setDraggedMediaId] = useState<string | null>(null)
  const thumbnailAttempts = useRef(new Set<string>())

  const activeMedia = useMemo(
    () => entry?.media.find((media) => media.id === activeMediaId) ?? entry?.media[0] ?? null,
    [activeMediaId, entry]
  )

  useEffect(() => {
    zoomRef.current = 1
    setZoom(1)
    setImageFailed(false)
    imageScrollRef.current?.scrollTo({ left: 0, top: 0 })
  }, [activeMedia?.id])

  useLayoutEffect(() => {
    const container = imageScrollRef.current
    const pending = pendingZoomScrollRef.current
    if (!container || !pending) return
    container.scrollLeft = Math.max(0, pending.left)
    container.scrollTop = Math.max(0, pending.top)
    pendingZoomScrollRef.current = null
  }, [zoom])

  const changeZoom = (nextValue: number, clientX?: number, clientY?: number): void => {
    const container = imageScrollRef.current
    const previous = zoomRef.current
    const next = Math.min(3, Math.max(0.5, Number(nextValue.toFixed(2))))
    if (next === previous) return

    let targetLeft = 0
    let targetTop = 0
    if (container) {
      const bounds = container.getBoundingClientRect()
      const pointerX = clientX === undefined ? bounds.width / 2 : clientX - bounds.left
      const pointerY = clientY === undefined ? bounds.height / 2 : clientY - bounds.top
      const layoutRatio = Math.max(1, next) / Math.max(1, previous)
      targetLeft = (container.scrollLeft + pointerX) * layoutRatio - pointerX
      targetTop = (container.scrollTop + pointerY) * layoutRatio - pointerY
    }

    zoomRef.current = next
    pendingZoomScrollRef.current = { left: targetLeft, top: targetTop }
    setZoom(next)
  }

  const openFullscreen = async (): Promise<void> => {
    if (!stageRef.current) return
    if (document.fullscreenElement) await document.exitFullscreen()
    else await stageRef.current.requestFullscreen()
  }

  const handleDrop = (event: React.DragEvent): void => {
    event.preventDefault()
    setIsDraggingOver(false)
    const files = Array.from(event.dataTransfer.files).filter(
      (file) => file.type.startsWith('image/') || file.type.startsWith('video/')
    )
    if (files.length > 0) onDropFiles(files)
  }

  const captureThumbnail = async (media: MediaAsset, source: HTMLImageElement | HTMLVideoElement): Promise<void> => {
    if (media.thumbnailUrl || thumbnailAttempts.current.has(media.id)) return
    thumbnailAttempts.current.add(media.id)
    const width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth
    const height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight
    if (!width || !height) return
    const scale = Math.min(1, 640 / width, 420 / height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) return
    try {
      context.drawImage(source, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82))
      if (blob) onThumbnail(media.id, new Uint8Array(await blob.arrayBuffer()))
    } catch {
      thumbnailAttempts.current.delete(media.id)
    }
  }

  const reorderAt = (targetId: string): void => {
    if (!entry || !draggedMediaId || draggedMediaId === targetId) return
    const ids = entry.media.map((media) => media.id)
    const sourceIndex = ids.indexOf(draggedMediaId)
    const targetIndex = ids.indexOf(targetId)
    if (sourceIndex < 0 || targetIndex < 0) return
    ids.splice(targetIndex, 0, ids.splice(sourceIndex, 1)[0])
    onReorder(ids)
    setDraggedMediaId(null)
  }

  return (
    <section
      className={`media-workbench ${isDraggingOver ? 'is-dragging-over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        setIsDraggingOver(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDraggingOver(false)
      }}
      onDrop={handleDrop}
      aria-label="媒体预览"
    >
      <div className="panel-heading panel-heading--stage">
        <div>
          <span className="panel-kicker">参考画面</span>
          <strong>{activeMedia ? activeMedia.originalName : '媒体预览'}</strong>
        </div>
        <div className="panel-heading__actions">
          {activeMedia?.kind === 'image' && (
            <>
              <button
                type="button"
                className="button button--quiet button--compact recognize-image-button"
                aria-label="从当前图片反推提示词"
                title="从当前图片反推提示词"
                disabled={recognizingMediaId !== null}
                onClick={() => onRecognizeImage(activeMedia.id)}
              >
                {recognizingMediaId === activeMedia.id ? <LoaderCircle size={15} className="spin" /> : <ScanSearch size={15} />}
                {recognizingMediaId === activeMedia.id ? '识别中' : '反推提示词'}
              </button>
              <IconButton label="缩小" disabled={zoom <= 0.5} onClick={() => changeZoom(zoomRef.current - 0.25)}>
                <ZoomOut size={16} />
              </IconButton>
              <span className="zoom-value">{Math.round(zoom * 100)}%</span>
              <IconButton label="放大" disabled={zoom >= 3} onClick={() => changeZoom(zoomRef.current + 0.25)}>
                <ZoomIn size={16} />
              </IconButton>
            </>
          )}
          <IconButton label="复制当前媒体" disabled={!activeMedia} onClick={() => activeMedia && onCopyMedia(activeMedia.id)}>
            <Copy size={16} />
          </IconButton>
          <IconButton
            label="删除当前媒体"
            variant="danger"
            disabled={!activeMedia || busy}
            onClick={() => activeMedia && onRemove(activeMedia.id)}
          >
            <Trash2 size={16} />
          </IconButton>
          <IconButton label="全屏预览" disabled={!activeMedia} onClick={() => void openFullscreen()}>
            <Expand size={16} />
          </IconButton>
        </div>
      </div>

      <div className="media-stage" ref={stageRef}>
        <div className="stage-index" aria-hidden="true">
          <span>PREVIEW</span>
          <span>{activeMedia ? String((entry?.media.indexOf(activeMedia) ?? 0) + 1).padStart(2, '0') : '--'}</span>
        </div>

        {!entry ? (
          <div className="stage-empty">
            <div className="stage-empty__icon"><ImageIcon size={29} /></div>
            <strong>选择一条提示词</strong>
            <p>关联的参考图片或视频会显示在这里</p>
          </div>
        ) : !activeMedia ? (
          <div className="stage-empty">
            <div className="stage-empty__icon"><ImagePlus size={29} /></div>
            <strong>添加参考画面</strong>
            <p>支持图片、GIF、MP4 和 WebM</p>
            <button type="button" className="button button--quiet" onClick={onImport}>
              <ImagePlus size={16} />
              选择文件
            </button>
          </div>
        ) : imageFailed ? (
          <div className="stage-empty stage-empty--error">
            <div className="stage-empty__icon"><FileQuestion size={29} /></div>
            <strong>媒体文件不可用</strong>
            <p>文件可能已被移动，或 U 盘当前不可访问</p>
            {onRetry && (
              <button type="button" className="button button--quiet" onClick={onRetry}>
                <RefreshCw size={16} />
                重新载入
              </button>
            )}
          </div>
        ) : activeMedia.kind === 'video' ? (
          <video
            key={activeMedia.id}
            className="stage-video"
            src={activeMedia.mediaUrl}
            controls
            draggable
            loop
            preload="metadata"
            title="拖动可将原始视频放到其他位置"
            onDragStart={(event) => {
              event.preventDefault()
              onDragMedia(activeMedia.id)
            }}
            onError={() => setImageFailed(true)}
            onLoadedMetadata={(event) => {
              const video = event.currentTarget
              if (!activeMedia.width || !activeMedia.height || !activeMedia.duration) {
                onMetadata(activeMedia.id, {
                  width: video.videoWidth || undefined,
                  height: video.videoHeight || undefined,
                  duration: Number.isFinite(video.duration) ? video.duration : undefined
                })
              }
              if (video.duration > 0) video.currentTime = Math.min(0.15, video.duration / 2)
            }}
            onSeeked={(event) => {
              const video = event.currentTarget
              if (!activeMedia.thumbnailUrl && !thumbnailAttempts.current.has(activeMedia.id)) {
                void captureThumbnail(activeMedia, video).finally(() => {
                  if (video.paused && video.currentTime > 0) video.currentTime = 0
                })
              }
            }}
          />
        ) : (
          <div
            className="stage-image-scroll"
            ref={imageScrollRef}
            onWheel={(event) => {
              if (!event.ctrlKey) return
              event.preventDefault()
              const direction = event.deltaY < 0 ? 1 : -1
              changeZoom(zoomRef.current + direction * 0.25, event.clientX, event.clientY)
            }}
          >
            <div
              className="stage-image-canvas"
              style={{
                width: `${Math.max(1, zoom) * 100}%`,
                height: `${Math.max(1, zoom) * 100}%`
              }}
            >
              <img
                key={activeMedia.id}
                className="stage-image"
                src={activeMedia.mediaUrl}
                alt={activeMedia.originalName}
                draggable
                title="双击全屏查看；拖动可将原始图片放到其他位置"
                style={{
                  width: `${Math.min(1, zoom) * 100}%`,
                  height: `${Math.min(1, zoom) * 100}%`
                }}
                onDoubleClick={() => void openFullscreen()}
                onDragStart={(event) => {
                  event.preventDefault()
                  onDragMedia(activeMedia.id)
                }}
                onError={() => setImageFailed(true)}
                onLoad={(event) => {
                  const image = event.currentTarget
                  if (!activeMedia.width || !activeMedia.height) {
                    onMetadata(activeMedia.id, { width: image.naturalWidth, height: image.naturalHeight })
                  }
                  void captureThumbnail(activeMedia, image)
                }}
              />
            </div>
          </div>
        )}

        {busy && (
          <div className="stage-busy" role="status">
            <RefreshCw size={19} className="spin" />
            正在导入媒体
          </div>
        )}
        {isDraggingOver && (
          <div className="drop-overlay">
            <ImagePlus size={30} />
            <strong>添加到当前提示词</strong>
          </div>
        )}
      </div>

      <div className="filmstrip" aria-label="当前条目的媒体">
        <button type="button" className="filmstrip__add" onClick={onImport} disabled={!entry || busy} aria-label="添加媒体">
          <ImagePlus size={18} />
          <span>添加</span>
        </button>
        <div className="filmstrip__track">
          {entry?.media.map((media, index) => (
            <div
              className={`filmstrip-item ${activeMedia?.id === media.id ? 'is-active' : ''}`}
              key={media.id}
              draggable
              onDragStart={() => setDraggedMediaId(media.id)}
              onDragEnd={() => setDraggedMediaId(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => { event.preventDefault(); event.stopPropagation(); reorderAt(media.id) }}
            >
              <button
                type="button"
                className="filmstrip-item__preview"
                onClick={() => onActiveMediaChange(media.id)}
                aria-label={`预览 ${media.originalName}`}
              >
                {media.thumbnailUrl || media.kind === 'image' ? (
                  <img src={media.thumbnailUrl || media.mediaUrl} alt="" />
                ) : (
                  <Video size={20} />
                )}
                {media.kind === 'video' && (
                  <span className="filmstrip-item__video"><Play size={10} fill="currentColor" /></span>
                )}
                <span className="filmstrip-item__number">{String(index + 1).padStart(2, '0')}</span>
                {(entry.coverMediaId === media.id || media.isCover) && (
                  <span className="filmstrip-item__cover" title="封面"><Star size={10} fill="currentColor" /></span>
                )}
              </button>
              <div className="filmstrip-item__menu">
                <IconButton label="媒体操作">
                  <MoreHorizontal size={14} />
                </IconButton>
                <div className="media-menu">
                  <button type="button" onClick={() => onSetCover(media.id)}><Star size={14} />设为封面</button>
                  <button type="button" className="danger-action" onClick={() => onRemove(media.id)}><Trash2 size={14} />删除此媒体</button>
                </div>
              </div>
            </div>
          ))}
        </div>
        {activeMedia?.duration ? <span className="filmstrip__duration">{formatDuration(activeMedia.duration)}</span> : null}
      </div>
    </section>
  )
}
