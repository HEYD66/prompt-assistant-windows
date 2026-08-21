import { DatabaseSync } from 'node:sqlite'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import type {
  Category,
  Entry,
  EntryCreateInput,
  EntryKind,
  EntrySummary,
  EntryUpdateInput,
  LibraryQuery,
  MediaAsset,
  PageResult,
  Platform,
  Settings,
  Tag
} from '../shared/models'
import {
  DEFAULT_IMAGE_PARAMETERS,
  DEFAULT_SETTINGS,
  DEFAULT_VIDEO_PARAMETERS
} from '../shared/models'
import type { DataPaths } from './paths'

type Row = Record<string, string | number | bigint | null>

const now = (): string => new Date().toISOString()

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return fallback
  try {
    return { ...fallback, ...(JSON.parse(value) as Partial<T>) }
  } catch {
    return fallback
  }
}

function asBoolean(value: unknown): boolean {
  return Number(value) === 1
}

function normalizeTagNames(names: string[]): string[] {
  const output = new Map<string, string>()
  for (const raw of names) {
    const name = raw.trim().slice(0, 60)
    if (name) output.set(name.toLocaleLowerCase(), name)
  }
  return [...output.values()]
}

export class LibraryDatabase {
  private database: DatabaseSync

  constructor(
    private readonly paths: DataPaths,
    private readonly appVersion: string
  ) {
    this.createAutomaticBackup()
    try {
      this.database = this.open()
    } catch (error) {
      if (error instanceof Error && error.message.includes('更高版本')) throw error
      if (!this.recoverLatestAutomaticBackup()) throw error
      this.database = this.open()
    }
  }

  private open(): DatabaseSync {
    const database = new DatabaseSync(this.paths.database)
    database.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;')
    this.migrate(database)
    return database
  }

  close(): void {
    this.database.close()
  }

  reopen(): void {
    this.database = this.open()
  }

  replaceDatabase(source: string): void {
    const rollbackPath = join(this.paths.runtime, `${randomUUID()}.rollback.sqlite`)
    this.close()
    try {
      if (existsSync(this.paths.database)) copyFileSync(this.paths.database, rollbackPath)
      copyFileSync(source, this.paths.database)
      this.database = this.open()
    } catch (error) {
      if (existsSync(rollbackPath)) copyFileSync(rollbackPath, this.paths.database)
      this.database = this.open()
      throw error
    } finally {
      rmSync(rollbackPath, { force: true })
    }
  }

  createSnapshot(destination: string): void {
    mkdirSync(dirname(destination), { recursive: true })
    rmSync(destination, { force: true })
    const escaped = destination.replaceAll("'", "''")
    this.database.exec(`VACUUM INTO '${escaped}'`)
  }

  private createAutomaticBackup(): void {
    if (!existsSync(this.paths.database) || !this.isDatabaseHealthy(this.paths.database)) return
    mkdirSync(this.paths.backups, { recursive: true })
    const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')
    const destination = join(this.paths.backups, `auto-${timestamp}.sqlite`)
    copyFileSync(this.paths.database, destination)
    const backups = readdirSync(this.paths.backups)
      .filter((name) => /^auto-.*\.sqlite$/.test(name))
      .sort()
      .reverse()
    for (const oldBackup of backups.slice(7)) rmSync(join(this.paths.backups, basename(oldBackup)), { force: true })
  }

  private isDatabaseHealthy(path: string): boolean {
    try {
      const database = new DatabaseSync(path, { readOnly: true })
      try {
        const result = database.prepare('PRAGMA quick_check').get() as Row | undefined
        return result?.quick_check === 'ok'
      } finally {
        database.close()
      }
    } catch {
      return false
    }
  }

  private recoverLatestAutomaticBackup(): boolean {
    if (existsSync(this.paths.database)) {
      const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')
      copyFileSync(this.paths.database, join(this.paths.backups, `corrupt-${timestamp}.sqlite`))
    }
    const candidates = readdirSync(this.paths.backups)
      .filter((name) => /^auto-.*\.sqlite$/.test(name))
      .sort()
      .reverse()
    for (const candidate of candidates) {
      const backup = join(this.paths.backups, basename(candidate))
      if (!this.isDatabaseHealthy(backup)) continue
      copyFileSync(backup, this.paths.database)
      return true
    }
    return false
  }

  private migrate(database: DatabaseSync): void {
    const version = Number((database.prepare('PRAGMA user_version').get() as Row | undefined)?.user_version ?? 0)
    if (version > 3) throw new Error('资料库由更高版本的提示词小助手创建，请升级应用')
    if (version === 0) {
      database.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE categories (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL COLLATE NOCASE UNIQUE,
          color TEXT NOT NULL DEFAULT '#6f8cff',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE tags (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL COLLATE NOCASE UNIQUE,
          created_at TEXT NOT NULL
        );
        CREATE TABLE platforms (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL COLLATE NOCASE UNIQUE,
          url TEXT NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('image', 'video', 'both')),
          sort_order INTEGER NOT NULL DEFAULT 0,
          builtin INTEGER NOT NULL DEFAULT 0 CHECK(builtin IN (0, 1)),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE entries (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('image', 'video')),
          positive_prompt TEXT NOT NULL DEFAULT '',
          negative_prompt TEXT NOT NULL DEFAULT '',
          category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
          platform_id TEXT REFERENCES platforms(id) ON DELETE SET NULL,
          model TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0, 1)),
          image_parameters TEXT NOT NULL,
          video_parameters TEXT NOT NULL,
          cover_media_id TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE entry_tags (
          entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
          tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY(entry_id, tag_id)
        );
        CREATE TABLE media_assets (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL CHECK(kind IN ('image', 'video')),
          original_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          byte_size INTEGER NOT NULL,
          sha256 TEXT NOT NULL UNIQUE,
          width INTEGER,
          height INTEGER,
          duration REAL,
          relative_path TEXT NOT NULL UNIQUE,
          thumbnail_relative_path TEXT,
          created_at TEXT NOT NULL
        );
        CREATE TABLE entry_media (
          entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
          media_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
          position INTEGER NOT NULL DEFAULT 0,
          added_at TEXT NOT NULL,
          PRIMARY KEY(entry_id, media_id)
        );
        CREATE TABLE settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE prompt_translation_cache (
          entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
          field TEXT NOT NULL,
          source_hash TEXT NOT NULL,
          source_text TEXT NOT NULL,
          translation_mode TEXT NOT NULL,
          translated_text TEXT NOT NULL,
          model TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY(entry_id, field, source_hash, translation_mode)
        );
        CREATE TABLE image_prompt_cache (
          media_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
          model TEXT NOT NULL,
          prompt TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY(media_id, model)
        );
        CREATE INDEX entries_updated_idx ON entries(updated_at DESC);
        CREATE INDEX entries_category_idx ON entries(category_id);
        CREATE INDEX entries_kind_idx ON entries(kind);
        CREATE INDEX entries_favorite_idx ON entries(favorite);
        CREATE INDEX entry_media_position_idx ON entry_media(entry_id, position);
        CREATE INDEX entry_tags_tag_idx ON entry_tags(tag_id, entry_id);
        CREATE INDEX prompt_translation_entry_idx ON prompt_translation_cache(entry_id, field);
        CREATE VIRTUAL TABLE entries_fts USING fts5(
          entry_id UNINDEXED,
          title,
          positive_prompt,
          negative_prompt,
          notes,
          model,
          tokenize='trigram'
        );
        CREATE TRIGGER entries_fts_insert AFTER INSERT ON entries BEGIN
          INSERT INTO entries_fts (entry_id, title, positive_prompt, negative_prompt, notes, model)
          VALUES (new.id, new.title, new.positive_prompt, new.negative_prompt, new.notes, new.model);
        END;
        CREATE TRIGGER entries_fts_delete AFTER DELETE ON entries BEGIN
          DELETE FROM entries_fts WHERE entry_id = old.id;
        END;
        CREATE TRIGGER entries_fts_update AFTER UPDATE OF title, positive_prompt, negative_prompt, notes, model ON entries BEGIN
          DELETE FROM entries_fts WHERE entry_id = old.id;
          INSERT INTO entries_fts (entry_id, title, positive_prompt, negative_prompt, notes, model)
          VALUES (new.id, new.title, new.positive_prompt, new.negative_prompt, new.notes, new.model);
        END;
        PRAGMA user_version = 3;
        COMMIT;
      `)
      this.seedPlatforms(database)
    }
    if (version === 1) {
      database.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE prompt_translation_cache (
          entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
          field TEXT NOT NULL,
          source_hash TEXT NOT NULL,
          source_text TEXT NOT NULL,
          translation_mode TEXT NOT NULL,
          translated_text TEXT NOT NULL,
          model TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY(entry_id, field, source_hash, translation_mode)
        );
        CREATE TABLE image_prompt_cache (
          media_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
          model TEXT NOT NULL,
          prompt TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY(media_id, model)
        );
        CREATE INDEX prompt_translation_entry_idx ON prompt_translation_cache(entry_id, field);
        PRAGMA user_version = 2;
        COMMIT;
      `)
    }
    if (version === 1 || version === 2) {
      database.exec(`
        BEGIN IMMEDIATE;
        CREATE VIRTUAL TABLE entries_fts USING fts5(
          entry_id UNINDEXED,
          title,
          positive_prompt,
          negative_prompt,
          notes,
          model,
          tokenize='trigram'
        );
        INSERT INTO entries_fts (entry_id, title, positive_prompt, negative_prompt, notes, model)
        SELECT id, title, positive_prompt, negative_prompt, notes, model FROM entries;
        CREATE TRIGGER entries_fts_insert AFTER INSERT ON entries BEGIN
          INSERT INTO entries_fts (entry_id, title, positive_prompt, negative_prompt, notes, model)
          VALUES (new.id, new.title, new.positive_prompt, new.negative_prompt, new.notes, new.model);
        END;
        CREATE TRIGGER entries_fts_delete AFTER DELETE ON entries BEGIN
          DELETE FROM entries_fts WHERE entry_id = old.id;
        END;
        CREATE TRIGGER entries_fts_update AFTER UPDATE OF title, positive_prompt, negative_prompt, notes, model ON entries BEGIN
          DELETE FROM entries_fts WHERE entry_id = old.id;
          INSERT INTO entries_fts (entry_id, title, positive_prompt, negative_prompt, notes, model)
          VALUES (new.id, new.title, new.positive_prompt, new.negative_prompt, new.notes, new.model);
        END;
        PRAGMA user_version = 3;
        COMMIT;
      `)
    }
  }

  private seedPlatforms(database: DatabaseSync): void {
    const createdAt = now()
    const insert = database.prepare(`
      INSERT OR IGNORE INTO platforms (id, name, url, kind, sort_order, builtin, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `)
    const presets: Array<[string, string, string, EntryKind | 'both', number]> = [
      ['midjourney', 'Midjourney', 'https://www.midjourney.com/imagine', 'image', 10],
      ['jimeng', '即梦 AI', 'https://jimeng.jianying.com/', 'both', 20],
      ['kling', '可灵 AI', 'https://klingai.kuaishou.com/', 'both', 30],
      ['runway', 'Runway', 'https://app.runwayml.com/', 'video', 40],
      ['openai', 'OpenAI', 'https://chatgpt.com/', 'both', 50]
    ]
    for (const item of presets) insert.run(...item, createdAt, createdAt)
  }

  private transaction<T>(work: () => T): T {
    this.database.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      this.database.exec('COMMIT')
      return result
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  listEntries(query: LibraryQuery = {}): PageResult<EntrySummary> {
    const page = Math.max(1, Math.floor(query.page ?? 1))
    const pageSize = Math.min(200, Math.max(1, Math.floor(query.pageSize ?? 50)))
    const conditions: string[] = []
    const values: Array<string | number> = []

    if (query.search?.trim()) {
      const term = query.search.trim().toLocaleLowerCase()
      const search = `%${term.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`
      const relationalSearch = `
        EXISTS (SELECT 1 FROM categories c WHERE c.id = e.category_id AND lower(c.name) LIKE ? ESCAPE '\\') OR
        EXISTS (SELECT 1 FROM platforms p WHERE p.id = e.platform_id AND lower(p.name) LIKE ? ESCAPE '\\') OR
        EXISTS (SELECT 1 FROM entry_tags et JOIN tags t ON t.id = et.tag_id WHERE et.entry_id = e.id AND lower(t.name) LIKE ? ESCAPE '\\')
      `
      if ([...term].length >= 3) {
        const ftsTerm = `"${term.replaceAll('"', '""')}"`
        conditions.push(`(e.id IN (SELECT entry_id FROM entries_fts WHERE entries_fts MATCH ?) OR ${relationalSearch})`)
        values.push(ftsTerm, search, search, search)
      } else {
        conditions.push(`(
          lower(e.title) LIKE ? ESCAPE '\\' OR lower(e.positive_prompt) LIKE ? ESCAPE '\\' OR
          lower(e.negative_prompt) LIKE ? ESCAPE '\\' OR lower(e.notes) LIKE ? ESCAPE '\\' OR
          lower(e.model) LIKE ? ESCAPE '\\' OR ${relationalSearch}
        )`)
        values.push(search, search, search, search, search, search, search, search)
      }
    }
    if (query.uncategorized) conditions.push('e.category_id IS NULL')
    else if (query.categoryId) {
      conditions.push('e.category_id = ?')
      values.push(query.categoryId)
    }
    if (query.favorite !== undefined) {
      conditions.push('e.favorite = ?')
      values.push(query.favorite ? 1 : 0)
    }
    if (query.kind) {
      conditions.push('e.kind = ?')
      values.push(query.kind)
    }
    if (query.tagIds?.length) {
      const tagIds = [...new Set(query.tagIds)]
      conditions.push(`e.id IN (
        SELECT et.entry_id FROM entry_tags et WHERE et.tag_id IN (${tagIds.map(() => '?').join(',')})
        GROUP BY et.entry_id HAVING count(DISTINCT et.tag_id) = ?
      )`)
      values.push(...tagIds, tagIds.length)
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const order = {
      'updated-desc': 'e.updated_at DESC',
      'updated-asc': 'e.updated_at ASC',
      'created-desc': 'e.created_at DESC',
      'title-asc': 'e.title COLLATE NOCASE ASC'
    }[query.sort ?? 'updated-desc']
    const countRow = this.database.prepare(`SELECT count(*) AS total FROM entries e ${where}`).get(...values) as Row
    const rows = this.database.prepare(`
      SELECT e.* FROM entries e ${where} ORDER BY ${order} LIMIT ? OFFSET ?
    `).all(...values, pageSize, (page - 1) * pageSize) as Row[]

    return {
      items: this.toSummaries(rows),
      total: Number(countRow.total),
      page,
      pageSize
    }
  }

  getEntry(id: string): Entry | null {
    const row = this.database.prepare('SELECT * FROM entries WHERE id = ?').get(id) as Row | undefined
    return row ? this.toEntry(row) : null
  }

  createEntry(input: EntryCreateInput = {}): Entry {
    const id = randomUUID()
    const timestamp = now()
    const title = input.title?.trim() || '未命名提示词'
    this.transaction(() => {
      this.database.prepare(`
        INSERT INTO entries (
          id, title, kind, positive_prompt, negative_prompt, category_id, platform_id, model, notes,
          favorite, image_parameters, video_parameters, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        id,
        title,
        input.kind ?? 'image',
        input.positivePrompt ?? '',
        input.negativePrompt ?? '',
        input.categoryId ?? null,
        input.platformId ?? null,
        input.model ?? '',
        input.notes ?? '',
        input.favorite ? 1 : 0,
        JSON.stringify({ ...DEFAULT_IMAGE_PARAMETERS, ...input.imageParameters }),
        JSON.stringify({ ...DEFAULT_VIDEO_PARAMETERS, ...input.videoParameters }),
        timestamp,
        timestamp
      )
      if (input.tagNames) this.replaceEntryTags(id, input.tagNames)
    })
    return this.requireEntry(id)
  }

  updateEntry(id: string, input: EntryUpdateInput): Entry {
    const current = this.requireEntry(id)
    if (input.expectedVersion !== undefined && input.expectedVersion !== current.version) {
      throw new Error('该条目已在其他位置更新，请重新加载后再保存')
    }
    const updates: string[] = []
    const values: Array<string | number | null> = []
    const assign = (column: string, value: string | number | null): void => {
      updates.push(`${column} = ?`)
      values.push(value)
    }
    if (input.title !== undefined) assign('title', input.title.trim() || '未命名提示词')
    if (input.kind !== undefined) assign('kind', input.kind)
    if (input.positivePrompt !== undefined) assign('positive_prompt', input.positivePrompt)
    if (input.negativePrompt !== undefined) assign('negative_prompt', input.negativePrompt)
    if (input.categoryId !== undefined) assign('category_id', input.categoryId)
    if (input.platformId !== undefined) assign('platform_id', input.platformId)
    if (input.model !== undefined) assign('model', input.model)
    if (input.notes !== undefined) assign('notes', input.notes)
    if (input.favorite !== undefined) assign('favorite', input.favorite ? 1 : 0)
    if (input.imageParameters !== undefined) {
      assign('image_parameters', JSON.stringify({ ...current.imageParameters, ...input.imageParameters }))
    }
    if (input.videoParameters !== undefined) {
      assign('video_parameters', JSON.stringify({ ...current.videoParameters, ...input.videoParameters }))
    }

    this.transaction(() => {
      if (updates.length) {
        updates.push('version = version + 1', 'updated_at = ?')
        values.push(now(), id)
        this.database.prepare(`UPDATE entries SET ${updates.join(', ')} WHERE id = ?`).run(...values)
      }
      if (input.tagNames !== undefined) {
        this.replaceEntryTags(id, input.tagNames)
        if (!updates.length) {
          this.database.prepare('UPDATE entries SET version = version + 1, updated_at = ? WHERE id = ?').run(now(), id)
        }
      }
    })
    return this.requireEntry(id)
  }

  duplicateEntry(id: string): Entry {
    const source = this.requireEntry(id)
    const duplicate = this.createEntry({
      title: `${source.title} - 副本`,
      kind: source.kind,
      positivePrompt: source.positivePrompt,
      negativePrompt: source.negativePrompt,
      categoryId: source.categoryId,
      tagNames: source.tags.map((tag) => tag.name),
      platformId: source.platformId,
      model: source.model,
      notes: source.notes,
      favorite: false,
      imageParameters: source.imageParameters,
      videoParameters: source.videoParameters
    })
    this.transaction(() => {
      const insert = this.database.prepare('INSERT INTO entry_media (entry_id, media_id, position, added_at) VALUES (?, ?, ?, ?)')
      for (const media of source.media) insert.run(duplicate.id, media.id, media.position, now())
      if (source.coverMediaId) {
        this.database.prepare('UPDATE entries SET cover_media_id = ? WHERE id = ?').run(source.coverMediaId, duplicate.id)
      }
    })
    return this.requireEntry(duplicate.id)
  }

  removeEntry(id: string): MediaAsset[] {
    const entry = this.requireEntry(id)
    const orphaned: MediaAsset[] = []
    this.transaction(() => {
      this.database.prepare('DELETE FROM entries WHERE id = ?').run(id)
      for (const asset of entry.media) {
        const links = Number((this.database.prepare('SELECT count(*) AS count FROM entry_media WHERE media_id = ?').get(asset.id) as Row).count)
        if (links === 0) {
          this.database.prepare('DELETE FROM media_assets WHERE id = ?').run(asset.id)
          orphaned.push(asset)
        }
      }
      this.database.exec('DELETE FROM tags WHERE NOT EXISTS (SELECT 1 FROM entry_tags et WHERE et.tag_id = tags.id)')
    })
    return orphaned
  }

  private requireEntry(id: string): Entry {
    const entry = this.getEntry(id)
    if (!entry) throw new Error('提示词条目不存在')
    return entry
  }

  private replaceEntryTags(entryId: string, names: string[]): void {
    const normalized = normalizeTagNames(names)
    this.database.prepare('DELETE FROM entry_tags WHERE entry_id = ?').run(entryId)
    const find = this.database.prepare('SELECT id FROM tags WHERE name = ? COLLATE NOCASE')
    const insertTag = this.database.prepare('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)')
    const link = this.database.prepare('INSERT INTO entry_tags (entry_id, tag_id) VALUES (?, ?)')
    for (const name of normalized) {
      const existing = find.get(name) as Row | undefined
      const tagId = existing ? String(existing.id) : randomUUID()
      if (!existing) insertTag.run(tagId, name, now())
      link.run(entryId, tagId)
    }
    this.database.exec('DELETE FROM tags WHERE NOT EXISTS (SELECT 1 FROM entry_tags et WHERE et.tag_id = tags.id)')
  }

  listCategories(): Category[] {
    const rows = this.database.prepare('SELECT * FROM categories ORDER BY name COLLATE NOCASE').all() as Row[]
    return rows.map(this.toCategory)
  }

  createCategory(input: { name: string; color?: string }): Category {
    const timestamp = now()
    const id = randomUUID()
    this.database.prepare('INSERT INTO categories (id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, input.name.trim(), input.color ?? '#6f8cff', timestamp, timestamp)
    return this.requireCategory(id)
  }

  updateCategory(id: string, input: { name?: string; color?: string }): Category {
    const current = this.requireCategory(id)
    this.database.prepare('UPDATE categories SET name = ?, color = ?, updated_at = ? WHERE id = ?')
      .run(input.name?.trim() || current.name, input.color ?? current.color, now(), id)
    return this.requireCategory(id)
  }

  removeCategory(id: string): void {
    this.database.prepare('DELETE FROM categories WHERE id = ?').run(id)
  }

  listTags(): Tag[] {
    const rows = this.database.prepare('SELECT * FROM tags ORDER BY name COLLATE NOCASE').all() as Row[]
    return rows.map(this.toTag)
  }

  removeTag(id: string): void {
    this.database.prepare('DELETE FROM tags WHERE id = ?').run(id)
  }

  private requireCategory(id: string): Category {
    const row = this.database.prepare('SELECT * FROM categories WHERE id = ?').get(id) as Row | undefined
    if (!row) throw new Error('分类不存在')
    return this.toCategory(row)
  }

  listPlatforms(): Platform[] {
    const rows = this.database.prepare('SELECT * FROM platforms ORDER BY sort_order, name COLLATE NOCASE').all() as Row[]
    return rows.map(this.toPlatform)
  }

  createPlatform(input: { name: string; url: string; kind?: EntryKind | 'both' }): Platform {
    const id = randomUUID()
    const timestamp = now()
    const sortOrder = Number((this.database.prepare('SELECT coalesce(max(sort_order), 0) + 10 AS value FROM platforms').get() as Row).value)
    this.database.prepare(`
      INSERT INTO platforms (id, name, url, kind, sort_order, builtin, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?)
    `).run(id, input.name.trim(), input.url, input.kind ?? 'both', sortOrder, timestamp, timestamp)
    return this.requirePlatform(id)
  }

  updatePlatform(id: string, input: { name?: string; url?: string; kind?: EntryKind | 'both'; sortOrder?: number }): Platform {
    const current = this.requirePlatform(id)
    this.database.prepare('UPDATE platforms SET name = ?, url = ?, kind = ?, sort_order = ?, updated_at = ? WHERE id = ?')
      .run(input.name?.trim() || current.name, input.url ?? current.url, input.kind ?? current.kind, input.sortOrder ?? current.sortOrder, now(), id)
    return this.requirePlatform(id)
  }

  removePlatform(id: string): void {
    this.database.prepare('DELETE FROM platforms WHERE id = ?').run(id)
  }

  private requirePlatform(id: string): Platform {
    const row = this.database.prepare('SELECT * FROM platforms WHERE id = ?').get(id) as Row | undefined
    if (!row) throw new Error('平台不存在')
    return this.toPlatform(row)
  }

  getSettings(): Settings {
    const rows = this.database.prepare('SELECT key, value FROM settings').all() as Row[]
    const stored: Record<string, unknown> = {}
    for (const row of rows) {
      try {
        stored[String(row.key)] = JSON.parse(String(row.value))
      } catch {
        // Ignore invalid individual settings and keep the application defaults.
      }
    }
    return { ...DEFAULT_SETTINGS, ...stored }
  }

  updateSettings(input: Partial<Settings>): Settings {
    const update = this.database.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `)
    this.transaction(() => {
      for (const [key, value] of Object.entries(input)) update.run(key, JSON.stringify(value))
    })
    return this.getSettings()
  }

  getCachedTranslation(entryId: string, field: string, sourceText: string, translationMode: string): string | null {
    const sourceHash = createHash('sha256').update(sourceText).digest('hex')
    const row = this.database.prepare(`
      SELECT source_text, translated_text FROM prompt_translation_cache
      WHERE entry_id = ? AND field = ? AND source_hash = ? AND translation_mode = ?
    `).get(entryId, field, sourceHash, translationMode) as Row | undefined
    return row && String(row.source_text) === sourceText ? String(row.translated_text) : null
  }

  cacheTranslation(
    entryId: string,
    field: string,
    sourceText: string,
    translationMode: string,
    translatedText: string,
    model: string
  ): void {
    const sourceHash = createHash('sha256').update(sourceText).digest('hex')
    this.database.prepare(`
      INSERT INTO prompt_translation_cache (
        entry_id, field, source_hash, source_text, translation_mode, translated_text, model, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(entry_id, field, source_hash, translation_mode) DO UPDATE SET
        source_text = excluded.source_text,
        translated_text = excluded.translated_text,
        model = excluded.model,
        created_at = excluded.created_at
    `).run(entryId, field, sourceHash, sourceText, translationMode, translatedText, model, now())
  }

  getCachedImagePrompt(mediaId: string, model: string): string | null {
    const row = this.database.prepare('SELECT prompt FROM image_prompt_cache WHERE media_id = ? AND model = ?')
      .get(mediaId, model) as Row | undefined
    return row ? String(row.prompt) : null
  }

  cacheImagePrompt(mediaId: string, model: string, prompt: string): void {
    this.database.prepare(`
      INSERT INTO image_prompt_cache (media_id, model, prompt, created_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(media_id, model) DO UPDATE SET prompt = excluded.prompt, created_at = excluded.created_at
    `).run(mediaId, model, prompt, now())
  }

  findMediaByHash(sha256: string): MediaAsset | null {
    const row = this.database.prepare('SELECT * FROM media_assets WHERE sha256 = ?').get(sha256) as Row | undefined
    return row ? this.toMedia(row, 0, false) : null
  }

  getMedia(id: string): MediaAsset | null {
    const row = this.database.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as Row | undefined
    return row ? this.toMedia(row, 0, false) : null
  }

  addMediaAsset(input: Omit<MediaAsset, 'mediaUrl' | 'thumbnailUrl' | 'position' | 'isCover'>): MediaAsset {
    this.database.prepare(`
      INSERT INTO media_assets (
        id, kind, original_name, mime_type, byte_size, sha256, width, height, duration,
        relative_path, thumbnail_relative_path, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.id, input.kind, input.originalName, input.mimeType, input.byteSize, input.sha256,
      input.width, input.height, input.duration, input.relativePath, input.thumbnailRelativePath, input.createdAt
    )
    const asset = this.getMedia(input.id)
    if (!asset) throw new Error('媒体写入资料库失败')
    return asset
  }

  attachMedia(entryId: string, mediaId: string): MediaAsset[] {
    this.requireEntry(entryId)
    if (!this.getMedia(mediaId)) throw new Error('媒体不存在')
    const position = Number((this.database.prepare('SELECT coalesce(max(position), -1) + 1 AS value FROM entry_media WHERE entry_id = ?').get(entryId) as Row).value)
    this.database.prepare('INSERT OR IGNORE INTO entry_media (entry_id, media_id, position, added_at) VALUES (?, ?, ?, ?)')
      .run(entryId, mediaId, position, now())
    this.database.prepare(`
      UPDATE entries SET cover_media_id = coalesce(cover_media_id, ?), version = version + 1, updated_at = ? WHERE id = ?
    `).run(mediaId, now(), entryId)
    return this.listEntryMedia(entryId)
  }

  reorderMedia(entryId: string, mediaIds: string[]): MediaAsset[] {
    const current = this.listEntryMedia(entryId).map((media) => media.id)
    if (current.length !== mediaIds.length || current.some((id) => !mediaIds.includes(id))) {
      throw new Error('媒体排序列表与当前条目不一致')
    }
    this.transaction(() => {
      const statement = this.database.prepare('UPDATE entry_media SET position = ? WHERE entry_id = ? AND media_id = ?')
      mediaIds.forEach((mediaId, index) => statement.run(index, entryId, mediaId))
      this.database.prepare('UPDATE entries SET version = version + 1, updated_at = ? WHERE id = ?').run(now(), entryId)
    })
    return this.listEntryMedia(entryId)
  }

  removeMedia(entryId: string, mediaId: string): { media: MediaAsset[]; orphaned: MediaAsset | null } {
    const asset = this.getMedia(mediaId)
    this.transaction(() => {
      this.database.prepare('DELETE FROM entry_media WHERE entry_id = ? AND media_id = ?').run(entryId, mediaId)
      const next = this.database.prepare('SELECT media_id FROM entry_media WHERE entry_id = ? ORDER BY position LIMIT 1').get(entryId) as Row | undefined
      this.database.prepare(`
        UPDATE entries
        SET cover_media_id = CASE WHEN cover_media_id = ? THEN ? ELSE cover_media_id END,
            version = version + 1, updated_at = ?
        WHERE id = ?
      `).run(mediaId, next ? String(next.media_id) : null, now(), entryId)
      const links = Number((this.database.prepare('SELECT count(*) AS count FROM entry_media WHERE media_id = ?').get(mediaId) as Row).count)
      if (links === 0) this.database.prepare('DELETE FROM media_assets WHERE id = ?').run(mediaId)
      this.normalizeMediaPositions(entryId)
    })
    return { media: this.listEntryMedia(entryId), orphaned: asset && !this.getMedia(mediaId) ? asset : null }
  }

  setCover(entryId: string, mediaId: string | null): MediaAsset[] {
    if (mediaId) {
      const link = this.database.prepare('SELECT 1 AS ok FROM entry_media WHERE entry_id = ? AND media_id = ?').get(entryId, mediaId)
      if (!link) throw new Error('封面必须是当前条目的关联媒体')
    }
    this.database.prepare('UPDATE entries SET cover_media_id = ?, version = version + 1, updated_at = ? WHERE id = ?')
      .run(mediaId, now(), entryId)
    return this.listEntryMedia(entryId)
  }

  updateThumbnail(mediaId: string, relativePath: string): MediaAsset {
    const result = this.database.prepare('UPDATE media_assets SET thumbnail_relative_path = ? WHERE id = ?').run(relativePath, mediaId)
    if (Number(result.changes) === 0) throw new Error('媒体不存在')
    const media = this.getMedia(mediaId)
    if (!media) throw new Error('媒体不存在')
    return media
  }

  updateMediaMetadata(mediaId: string, input: { width?: number; height?: number; duration?: number }): MediaAsset {
    const current = this.getMedia(mediaId)
    if (!current) throw new Error('媒体不存在')
    this.database.prepare('UPDATE media_assets SET width = ?, height = ?, duration = ? WHERE id = ?').run(
      input.width ?? current.width,
      input.height ?? current.height,
      input.duration ?? current.duration,
      mediaId
    )
    const media = this.getMedia(mediaId)
    if (!media) throw new Error('媒体不存在')
    return media
  }

  listEntryMedia(entryId: string): MediaAsset[] {
    const coverId = (this.database.prepare('SELECT cover_media_id FROM entries WHERE id = ?').get(entryId) as Row | undefined)?.cover_media_id
    const rows = this.database.prepare(`
      SELECT m.*, em.position FROM entry_media em
      JOIN media_assets m ON m.id = em.media_id
      WHERE em.entry_id = ? ORDER BY em.position, em.added_at
    `).all(entryId) as Row[]
    return rows.map((row) => this.toMedia(row, Number(row.position), String(row.id) === coverId))
  }

  private normalizeMediaPositions(entryId: string): void {
    const rows = this.database.prepare('SELECT media_id FROM entry_media WHERE entry_id = ? ORDER BY position, added_at').all(entryId) as Row[]
    const update = this.database.prepare('UPDATE entry_media SET position = ? WHERE entry_id = ? AND media_id = ?')
    rows.forEach((row, index) => update.run(index, entryId, String(row.media_id)))
  }

  private toEntry(row: Row): Entry {
    const category = row.category_id ? this.requireCategory(String(row.category_id)) : null
    const platform = row.platform_id ? this.requirePlatform(String(row.platform_id)) : null
    const tags = this.database.prepare(`
      SELECT t.* FROM tags t JOIN entry_tags et ON et.tag_id = t.id
      WHERE et.entry_id = ? ORDER BY t.name COLLATE NOCASE
    `).all(String(row.id)) as Row[]
    return {
      id: String(row.id),
      title: String(row.title),
      kind: String(row.kind) as EntryKind,
      positivePrompt: String(row.positive_prompt),
      negativePrompt: String(row.negative_prompt),
      categoryId: row.category_id ? String(row.category_id) : null,
      category,
      tags: tags.map(this.toTag),
      platformId: row.platform_id ? String(row.platform_id) : null,
      platform,
      model: String(row.model),
      notes: String(row.notes),
      favorite: asBoolean(row.favorite),
      imageParameters: parseJson(row.image_parameters, DEFAULT_IMAGE_PARAMETERS),
      videoParameters: parseJson(row.video_parameters, DEFAULT_VIDEO_PARAMETERS),
      media: this.listEntryMedia(String(row.id)),
      coverMediaId: row.cover_media_id ? String(row.cover_media_id) : null,
      version: Number(row.version),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }
  }

  private toSummary(row: Row): EntrySummary {
    const entry = this.toEntry(row)
    return {
      id: entry.id,
      title: entry.title,
      kind: entry.kind,
      positivePrompt: entry.positivePrompt,
      category: entry.category,
      tags: entry.tags,
      favorite: entry.favorite,
      cover: entry.media.find((media) => media.id === entry.coverMediaId) ?? entry.media[0] ?? null,
      mediaCount: entry.media.length,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt
    }
  }

  private toSummaries(rows: Row[]): EntrySummary[] {
    if (rows.length === 0) return []
    const entryIds = rows.map((row) => String(row.id))
    const placeholders = entryIds.map(() => '?').join(',')
    const categoryIds = [...new Set(rows.flatMap((row) => row.category_id ? [String(row.category_id)] : []))]
    const categoryRows = categoryIds.length
      ? this.database.prepare(`SELECT * FROM categories WHERE id IN (${categoryIds.map(() => '?').join(',')})`).all(...categoryIds) as Row[]
      : []
    const categoryById = new Map(categoryRows.map((row) => [String(row.id), this.toCategory(row)]))

    const tagRows = this.database.prepare(`
      SELECT et.entry_id, t.* FROM entry_tags et
      JOIN tags t ON t.id = et.tag_id
      WHERE et.entry_id IN (${placeholders})
      ORDER BY t.name COLLATE NOCASE
    `).all(...entryIds) as Row[]
    const tagsByEntry = new Map<string, Tag[]>()
    for (const row of tagRows) {
      const entryId = String(row.entry_id)
      const tags = tagsByEntry.get(entryId) ?? []
      tags.push(this.toTag(row))
      tagsByEntry.set(entryId, tags)
    }

    const mediaRows = this.database.prepare(`
      SELECT em.entry_id, m.*, em.position FROM entry_media em
      JOIN media_assets m ON m.id = em.media_id
      WHERE em.entry_id IN (${placeholders})
      ORDER BY em.entry_id, em.position, em.added_at
    `).all(...entryIds) as Row[]
    const coverByEntry = new Map(rows.map((row) => [String(row.id), row.cover_media_id ? String(row.cover_media_id) : null]))
    const mediaByEntry = new Map<string, MediaAsset[]>()
    for (const row of mediaRows) {
      const entryId = String(row.entry_id)
      const media = mediaByEntry.get(entryId) ?? []
      media.push(this.toMedia(row, Number(row.position), String(row.id) === coverByEntry.get(entryId)))
      mediaByEntry.set(entryId, media)
    }

    return rows.map((row) => {
      const id = String(row.id)
      const media = mediaByEntry.get(id) ?? []
      const coverId = coverByEntry.get(id)
      return {
        id,
        title: String(row.title),
        kind: String(row.kind) as EntryKind,
        positivePrompt: String(row.positive_prompt),
        category: row.category_id ? categoryById.get(String(row.category_id)) ?? null : null,
        tags: tagsByEntry.get(id) ?? [],
        favorite: asBoolean(row.favorite),
        cover: media.find((item) => item.id === coverId) ?? media[0] ?? null,
        mediaCount: media.length,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      }
    })
  }

  private toCategory = (row: Row): Category => ({
    id: String(row.id),
    name: String(row.name),
    color: String(row.color),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  })

  private toTag = (row: Row): Tag => ({
    id: String(row.id),
    name: String(row.name),
    createdAt: String(row.created_at)
  })

  private toPlatform = (row: Row): Platform => ({
    id: String(row.id),
    name: String(row.name),
    url: String(row.url),
    kind: String(row.kind) as Platform['kind'],
    sortOrder: Number(row.sort_order),
    builtin: asBoolean(row.builtin),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  })

  private toMedia(row: Row, position: number, isCover: boolean): MediaAsset {
    const thumbnail = row.thumbnail_relative_path ? String(row.thumbnail_relative_path) : null
    return {
      id: String(row.id),
      kind: String(row.kind) as MediaAsset['kind'],
      originalName: String(row.original_name),
      mimeType: String(row.mime_type),
      byteSize: Number(row.byte_size),
      sha256: String(row.sha256),
      width: row.width === null ? null : Number(row.width),
      height: row.height === null ? null : Number(row.height),
      duration: row.duration === null ? null : Number(row.duration),
      relativePath: String(row.relative_path),
      thumbnailRelativePath: thumbnail,
      mediaUrl: `media://asset/${String(row.id)}`,
      thumbnailUrl: thumbnail ? `media://thumbnail/${String(row.id)}` : null,
      createdAt: String(row.created_at),
      position,
      isCover
    }
  }
}
