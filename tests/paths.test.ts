import { describe, expect, it } from 'vitest'
import { join, resolve } from 'node:path'
import { assertPathInside, toPortableRelativePath } from '../src/main/paths'

describe('portable path safety', () => {
  const root = resolve('test-data-root')

  it('accepts paths below the portable data root', () => {
    const path = join(root, 'media', 'asset.webp')
    expect(assertPathInside(root, path)).toBe(path)
    expect(toPortableRelativePath(root, path)).toBe('media/asset.webp')
  })

  it('rejects traversal outside the portable data root', () => {
    expect(() => assertPathInside(root, join(root, '..', 'outside.txt'))).toThrow('路径超出')
  })
})
