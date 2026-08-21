import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { LibraryDatabase } from '../src/main/database'
import { MediaService } from '../src/main/media-service'
import type { DataPaths } from '../src/main/paths'

let paths: DataPaths
let database: LibraryDatabase

function createPaths(): DataPaths {
  const root = join(tmpdir(), `prompt-assistant-test-${randomUUID()}`)
  const result: DataPaths = {
    root,
    database: join(root, 'library.sqlite'),
    media: join(root, 'media'),
    thumbnails: join(root, 'thumbnails'),
    backups: join(root, 'backups'),
    runtime: join(root, 'runtime'),
    userData: join(root, 'runtime', 'user-data'),
    sessionData: join(root, 'runtime', 'session-data')
  }
  for (const path of Object.values(result)) {
    if (path.endsWith('.sqlite')) continue
    mkdirSync(path, { recursive: true })
  }
  return result
}

beforeEach(() => {
  paths = createPaths()
  database = new LibraryDatabase(paths, '1.0.0-test')
})

afterEach(() => {
  database.close()
  rmSync(paths.root, { recursive: true, force: true })
})

describe('LibraryDatabase', () => {
  it('creates, updates and finds Chinese prompt entries', () => {
    const category = database.createCategory({ name: '城市', color: '#28a99e' })
    const entry = database.createEntry({
      title: '雨夜霓虹街景',
      kind: 'video',
      positivePrompt: '雨夜，霓虹灯，缓慢推进',
      negativePrompt: '水印，模糊',
      categoryId: category.id,
      tagNames: ['雨夜', '电影感']
    })

    const updated = database.updateEntry(entry.id, {
      notes: '用于城市夜景短片',
      favorite: true,
      expectedVersion: entry.version
    })
    const result = database.listEntries({ search: '霓虹', favorite: true })

    expect(updated.version).toBe(entry.version + 1)
    expect(updated.tags.map((tag) => tag.name)).toEqual(['电影感', '雨夜'])
    expect(result.total).toBe(1)
    expect(result.items[0]?.title).toBe('雨夜霓虹街景')
    const nightTag = updated.tags.find((tag) => tag.name === '雨夜')
    expect(nightTag).toBeDefined()
    expect(database.listEntries({ tagIds: [nightTag!.id] }).items.map((item) => item.id)).toEqual([entry.id])
  })

  it('rejects stale autosave versions', () => {
    const entry = database.createEntry({ title: '版本测试' })
    database.updateEntry(entry.id, { title: '第一次更新', expectedVersion: entry.version })

    expect(() => database.updateEntry(entry.id, {
      title: '过期更新',
      expectedVersion: entry.version
    })).toThrow('已在其他位置更新')
  })

  it('filters uncategorized entries independently from all entries', () => {
    const category = database.createCategory({ name: '人物' })
    database.createEntry({ title: '无分类' })
    database.createEntry({ title: '有人物分类', categoryId: category.id })

    expect(database.listEntries().total).toBe(2)
    expect(database.listEntries({ uncategorized: true }).items.map((entry) => entry.title)).toEqual(['无分类'])
  })

  it('reuses translations only when the entry field and source text match', () => {
    const entry = database.createEntry({ title: '翻译缓存', positivePrompt: '雨夜街道' })
    expect(database.getCachedTranslation(entry.id, 'positivePrompt', '雨夜街道', 'auto-zh-en')).toBeNull()
    database.cacheTranslation(entry.id, 'positivePrompt', '雨夜街道', 'auto-zh-en', 'rainy street at night', 'text-model')
    expect(database.getCachedTranslation(entry.id, 'positivePrompt', '雨夜街道', 'auto-zh-en')).toBe('rainy street at night')
    expect(database.getCachedTranslation(entry.id, 'positivePrompt', '雨夜街道，霓虹灯', 'auto-zh-en')).toBeNull()
    expect(database.getCachedTranslation(entry.id, 'negativePrompt', '雨夜街道', 'auto-zh-en')).toBeNull()
  })

  it('searches 10,000 prompt records within the desktop target', () => {
    database.close()
    const raw = new DatabaseSync(paths.database)
    const insert = raw.prepare(`
      INSERT INTO entries (
        id, title, kind, positive_prompt, negative_prompt, model, notes, favorite,
        image_parameters, video_parameters, version, created_at, updated_at
      ) VALUES (?, ?, 'image', ?, '', '', '', 0, '{}', '{}', 1, ?, ?)
    `)
    const timestamp = new Date().toISOString()
    raw.exec('BEGIN IMMEDIATE')
    for (let index = 0; index < 10_000; index += 1) {
      const title = index === 9_999 ? '目标霓虹条目' : `批量提示词 ${index}`
      insert.run(`performance-${index}`, title, `测试内容 ${index}`, timestamp, timestamp)
    }
    raw.exec('COMMIT')
    raw.close()
    database.reopen()

    const startedAt = performance.now()
    const result = database.listEntries({ search: '目标霓虹', pageSize: 50 })
    const elapsed = performance.now() - startedAt

    expect(result.total).toBe(1)
    expect(result.items[0]?.title).toBe('目标霓虹条目')
    expect(elapsed).toBeLessThan(200)
  })

  it('keeps the full-text index synchronized after updates and deletes', () => {
    const entry = database.createEntry({
      title: 'original searchable phrase',
      positivePrompt: 'initial cinematic prompt'
    })
    expect(database.listEntries({ search: 'searchable phrase' }).total).toBe(1)

    const updated = database.updateEntry(entry.id, {
      title: 'replacement indexed phrase',
      positivePrompt: 'updated cinematic prompt',
      expectedVersion: entry.version
    })
    expect(database.listEntries({ search: 'searchable phrase' }).total).toBe(0)
    expect(database.listEntries({ search: 'replacement indexed' }).items[0]?.id).toBe(updated.id)

    database.removeEntry(entry.id)
    expect(database.listEntries({ search: 'replacement indexed' }).total).toBe(0)
  })
})

describe('MediaService', () => {
  it('deduplicates copied media and falls back to the next cover', async () => {
    const service = new MediaService(database, paths)
    const firstEntry = database.createEntry({ title: '第一个条目' })
    const secondEntry = database.createEntry({ title: '第二个条目' })
    const sourceA = join(paths.runtime, 'a.png')
    const sourceB = join(paths.runtime, 'b.png')
    writeFileSync(sourceA, Buffer.from('first image fixture'))
    writeFileSync(sourceB, Buffer.from('second image fixture'))

    const firstImport = await service.importPaths(firstEntry.id, [sourceA, sourceB])
    const secondImport = await service.importPaths(secondEntry.id, [sourceA])

    expect(firstImport.imported).toHaveLength(2)
    expect(secondImport.imported[0]?.id).toBe(firstImport.imported[0]?.id)

    const firstMedia = database.getEntry(firstEntry.id)?.media ?? []
    expect(firstMedia[0]?.isCover).toBe(true)
    const remaining = service.remove(firstEntry.id, firstMedia[0]!.id)
    expect(remaining).toHaveLength(1)
    expect(remaining[0]?.isCover).toBe(true)
  })

  it('removes an orphaned internal asset when its last entry is deleted', async () => {
    const service = new MediaService(database, paths)
    const entry = database.createEntry({ title: '待删除条目' })
    const source = join(paths.runtime, 'orphan.png')
    writeFileSync(source, Buffer.from('orphan fixture'))
    const imported = await service.importPaths(entry.id, [source])
    const asset = imported.imported[0]!

    service.removeEntry(entry.id)

    expect(database.getEntry(entry.id)).toBeNull()
    expect(database.getMedia(asset.id)).toBeNull()
  })
})
