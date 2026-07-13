import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'

export interface DataPaths {
  root: string
  database: string
  media: string
  thumbnails: string
  backups: string
  runtime: string
  userData: string
  sessionData: string
}

export function resolveDataPaths(): DataPaths {
  const developmentOverride = !app.isPackaged ? process.env.PROMPT_ASSISTANT_DATA_DIR?.trim() : undefined
  const portableExecutableDir = process.env.PORTABLE_EXECUTABLE_DIR?.trim()
  const root = developmentOverride
    ? resolve(developmentOverride)
    : portableExecutableDir
      ? join(resolve(portableExecutableDir), '提示词小助手数据')
      : app.isPackaged
        ? join(dirname(app.getPath('exe')), '提示词小助手数据')
        : resolve(process.cwd(), '.dev-data')

  return {
    root,
    database: join(root, 'library.sqlite'),
    media: join(root, 'media'),
    thumbnails: join(root, 'thumbnails'),
    backups: join(root, 'backups'),
    runtime: join(root, 'runtime'),
    userData: join(root, 'runtime', 'user-data'),
    sessionData: join(root, 'runtime', 'session-data')
  }
}

export function prepareDataPaths(paths: DataPaths): void {
  for (const directory of [
    paths.root,
    paths.media,
    paths.thumbnails,
    paths.backups,
    paths.runtime,
    paths.userData,
    paths.sessionData
  ]) {
    mkdirSync(directory, { recursive: true })
  }
}

export function assertPathInside(root: string, candidate: string): string {
  const absoluteRoot = resolve(root)
  const absoluteCandidate = resolve(isAbsolute(candidate) ? candidate : join(root, candidate))
  const relation = relative(absoluteRoot, absoluteCandidate)
  if (relation === '' || (!relation.startsWith('..') && !isAbsolute(relation))) {
    return absoluteCandidate
  }
  throw new Error('路径超出应用数据目录')
}

export function toPortableRelativePath(root: string, absolutePath: string): string {
  const safePath = assertPathInside(root, absolutePath)
  return relative(resolve(root), safePath).replaceAll('\\', '/')
}
