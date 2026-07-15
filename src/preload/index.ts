import { IPC } from '../shared/ipc'
import type { PromptAssistantApi } from '../shared/models'

// Sandboxed Electron preloads run as plain scripts even when the app uses ESM.
// Electron provides this restricted require implementation to sandboxed preloads.
const { contextBridge, ipcRenderer, webUtils } = require('electron') as typeof import('electron')

const invoke = <T>(channel: string, input?: unknown): Promise<T> => ipcRenderer.invoke(channel, input) as Promise<T>

const api: PromptAssistantApi = {
  entries: {
    list: (query) => invoke(IPC.entriesList, query),
    get: (id) => invoke(IPC.entriesGet, { id }),
    create: (input) => invoke(IPC.entriesCreate, input),
    update: (id, input) => invoke(IPC.entriesUpdate, { id, input }),
    duplicate: (id) => invoke(IPC.entriesDuplicate, { id }),
    remove: (id) => invoke(IPC.entriesRemove, { id }),
    exportText: (id) => invoke(IPC.entriesExportText, { id }),
    exportZip: (id) => invoke(IPC.entriesExportZip, { id })
  },
  library: {
    query: (query) => invoke(IPC.entriesList, query)
  },
  gallery: {
    query: (query) => invoke(IPC.entriesList, query)
  },
  media: {
    getPathForFile: (file) => webUtils.getPathForFile(file),
    chooseAndImport: (entryId) => invoke(IPC.mediaChooseAndImport, { entryId }),
    importPaths: (entryId, paths) => invoke(IPC.mediaImportPaths, { entryId, paths }),
    reorder: (entryId, mediaIds) => invoke(IPC.mediaReorder, { entryId, mediaIds }),
    remove: (entryId, mediaId) => invoke(IPC.mediaRemove, { entryId, mediaId }),
    setCover: (entryId, mediaId) => invoke(IPC.mediaSetCover, { entryId, mediaId }),
    updateMetadata: (mediaId, input) => invoke(IPC.mediaUpdateMetadata, { mediaId, input }),
    saveThumbnail: (mediaId, bytes) => invoke(IPC.mediaSaveThumbnail, { mediaId, bytes }),
    copy: (mediaId) => invoke(IPC.mediaCopy, { mediaId }),
    startDrag: (mediaId) => ipcRenderer.send(IPC.mediaStartDrag, { mediaId })
  },
  translation: {
    translate: (entryId, text, field) => invoke(IPC.translationTranslate, { entryId, text, field }),
    recognizeImage: (entryId, mediaId) => invoke(IPC.translationRecognizeImage, { entryId, mediaId }),
    listModels: (input) => invoke(IPC.translationListModels, input)
  },
  categories: {
    list: () => invoke(IPC.categoriesList),
    create: (input) => invoke(IPC.categoriesCreate, input),
    update: (id, input) => invoke(IPC.categoriesUpdate, { id, input }),
    remove: (id) => invoke(IPC.categoriesRemove, { id })
  },
  tags: {
    list: () => invoke(IPC.tagsList),
    remove: (id) => invoke(IPC.tagsRemove, { id })
  },
  platforms: {
    list: () => invoke(IPC.platformsList),
    create: (input) => invoke(IPC.platformsCreate, input),
    update: (id, input) => invoke(IPC.platformsUpdate, { id, input }),
    remove: (id) => invoke(IPC.platformsRemove, { id })
  },
  settings: {
    get: () => invoke(IPC.settingsGet),
    update: (input) => invoke(IPC.settingsUpdate, input)
  },
  backups: {
    create: () => invoke(IPC.backupsCreate),
    restore: () => invoke(IPC.backupsRestore)
  },
  dialogs: {
    chooseFiles: (filters) => invoke(IPC.dialogsChooseFiles, { filters })
  },
  system: {
    copyText: (text) => invoke(IPC.systemCopyText, { text }),
    copyAndOpen: (text, url) => invoke(IPC.systemCopyAndOpen, { text, url }),
    openExternal: (url) => invoke(IPC.systemOpenExternal, { url }),
    getDataRoot: () => invoke(IPC.systemGetDataRoot),
    getAppVersion: () => invoke(IPC.systemGetAppVersion),
    minimize: () => invoke(IPC.systemMinimize),
    maximize: () => invoke(IPC.systemMaximize),
    close: () => invoke(IPC.systemClose)
  }
}

contextBridge.exposeInMainWorld('promptAssistant', api)
