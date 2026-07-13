import { app, dialog } from 'electron'
import { ZipArchive, type Archiver } from 'archiver'
import extract from 'extract-zip'
import { DatabaseSync } from 'node:sqlite'
import {
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { BackupManifest, Entry } from '../shared/models'
import type { LibraryDatabase } from './database'
import type { DataPaths } from './paths'
import { assertPathInside } from './paths'

function safeFileStem(value: string): string {
  const stem = value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().slice(0, 80)
  return stem || '提示词'
}

async function finishArchive(archive: Archiver, outputPath: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const output = createWriteStream(outputPath)
    output.on('close', resolve)
    output.on('error', reject)
    archive.on('warning', (error: Error) => {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') reject(error)
    })
    archive.on('error', reject)
    archive.pipe(output)
    void archive.finalize()
  })
}

export class BackupService {
  constructor(
    private readonly database: LibraryDatabase,
    private readonly paths: DataPaths
  ) {}

  private manifest(): BackupManifest {
    return {
      format: 'prompt-assistant-backup',
      version: 1,
      appVersion: app.getVersion(),
      createdAt: new Date().toISOString()
    }
  }

  async chooseAndCreateBackup(): Promise<string | null> {
    const defaultName = `提示词小助手备份-${new Date().toISOString().slice(0, 10)}.zip`
    const result = await dialog.showSaveDialog({
      title: '备份资料库',
      defaultPath: join(this.paths.backups, defaultName),
      filters: [{ name: 'ZIP 备份', extensions: ['zip'] }]
    })
    if (result.canceled || !result.filePath) return null
    const destination = extname(result.filePath).toLocaleLowerCase() === '.zip' ? result.filePath : `${result.filePath}.zip`
    await this.createBackupAt(destination)
    return destination
  }

  async createBackupAt(destination: string): Promise<void> {
    mkdirSync(dirname(destination), { recursive: true })
    const snapshot = assertPathInside(this.paths.runtime, join(this.paths.runtime, `${randomUUID()}.sqlite`))
    this.database.createSnapshot(snapshot)
    try {
      const archive = new ZipArchive({ zlib: { level: 6 } })
      archive.append(JSON.stringify(this.manifest(), null, 2), { name: 'manifest.json' })
      archive.file(snapshot, { name: 'library.sqlite' })
      if (existsSync(this.paths.media)) archive.directory(this.paths.media, 'media')
      await finishArchive(archive, destination)
    } finally {
      rmSync(snapshot, { force: true })
    }
  }

  async chooseAndRestoreBackup(): Promise<boolean> {
    const result = await dialog.showOpenDialog({
      title: '恢复资料库',
      properties: ['openFile'],
      filters: [{ name: 'ZIP 备份', extensions: ['zip'] }]
    })
    if (result.canceled || !result.filePaths[0]) return false
    await this.restoreFrom(result.filePaths[0])
    return true
  }

  async restoreFrom(zipPath: string): Promise<void> {
    const staging = assertPathInside(this.paths.runtime, join(this.paths.runtime, `restore-${randomUUID()}`))
    mkdirSync(staging, { recursive: true })
    try {
      await extract(zipPath, { dir: staging })
      const manifestPath = assertPathInside(staging, join(staging, 'manifest.json'))
      const databasePath = assertPathInside(staging, join(staging, 'library.sqlite'))
      if (!existsSync(manifestPath) || !existsSync(databasePath)) throw new Error('备份文件缺少清单或资料库')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Partial<BackupManifest>
      if (manifest.format !== 'prompt-assistant-backup' || manifest.version !== 1) throw new Error('不支持此备份格式')
      const validationDatabase = new DatabaseSync(databasePath, { readOnly: true })
      try {
        const version = Number((validationDatabase.prepare('PRAGMA user_version').get() as { user_version: number }).user_version)
        const table = validationDatabase.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'entries'").get()
        if (!table || version < 1 || version > 1) throw new Error('备份中的资料库版本不受支持')
      } finally {
        validationDatabase.close()
      }

      const safetyBackup = join(this.paths.backups, `before-restore-${new Date().toISOString().replaceAll(':', '-')}.zip`)
      await this.createBackupAt(safetyBackup)

      const oldMedia = assertPathInside(this.paths.runtime, join(this.paths.runtime, `old-media-${randomUUID()}`))
      if (existsSync(this.paths.media)) renameSync(this.paths.media, oldMedia)
      try {
        const restoredMedia = assertPathInside(staging, join(staging, 'media'))
        if (existsSync(restoredMedia)) cpSync(restoredMedia, this.paths.media, { recursive: true })
        else mkdirSync(this.paths.media, { recursive: true })
        this.database.replaceDatabase(databasePath)
        rmSync(oldMedia, { recursive: true, force: true })
        rmSync(this.paths.thumbnails, { recursive: true, force: true })
        mkdirSync(this.paths.thumbnails, { recursive: true })
      } catch (error) {
        rmSync(this.paths.media, { recursive: true, force: true })
        if (existsSync(oldMedia)) renameSync(oldMedia, this.paths.media)
        throw error
      }
    } finally {
      rmSync(staging, { recursive: true, force: true })
    }
  }

  async exportText(entry: Entry): Promise<string | null> {
    const result = await dialog.showSaveDialog({
      title: '导出提示词文本',
      defaultPath: `${safeFileStem(entry.title)}.txt`,
      filters: [{ name: '文本文件', extensions: ['txt'] }]
    })
    if (result.canceled || !result.filePath) return null
    const destination = extname(result.filePath).toLocaleLowerCase() === '.txt' ? result.filePath : `${result.filePath}.txt`
    writeFileSync(destination, this.entryText(entry), 'utf8')
    return destination
  }

  async exportEntryZip(entry: Entry): Promise<string | null> {
    const result = await dialog.showSaveDialog({
      title: '导出提示词与媒体',
      defaultPath: `${safeFileStem(entry.title)}.zip`,
      filters: [{ name: 'ZIP 文件', extensions: ['zip'] }]
    })
    if (result.canceled || !result.filePath) return null
    const destination = extname(result.filePath).toLocaleLowerCase() === '.zip' ? result.filePath : `${result.filePath}.zip`
    const archive = new ZipArchive({ zlib: { level: 6 } })
    archive.append(this.entryText(entry), { name: '提示词.txt' })
    archive.append(JSON.stringify(entry, null, 2), { name: 'entry.json' })
    const usedNames = new Set<string>()
    for (const media of entry.media) {
      const path = assertPathInside(this.paths.root, media.relativePath)
      if (!existsSync(path)) continue
      let name = basename(media.originalName)
      if (usedNames.has(name.toLocaleLowerCase())) name = `${media.id.slice(0, 8)}-${name}`
      usedNames.add(name.toLocaleLowerCase())
      archive.file(path, { name: `media/${name}` })
    }
    await finishArchive(archive, destination)
    return destination
  }

  private entryText(entry: Entry): string {
    const lines = [
      entry.title,
      '',
      '正向提示词：',
      entry.positivePrompt,
      '',
      '负向提示词：',
      entry.negativePrompt
    ]
    if (entry.category) lines.push('', `分类：${entry.category.name}`)
    if (entry.tags.length) lines.push(`标签：${entry.tags.map((tag) => tag.name).join('、')}`)
    if (entry.platform) lines.push(`平台：${entry.platform.name}`)
    if (entry.model) lines.push(`模型：${entry.model}`)
    if (entry.notes) lines.push('', '备注：', entry.notes)
    return `${lines.join('\r\n')}\r\n`
  }
}
