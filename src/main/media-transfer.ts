import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { clipboard, nativeImage, type NativeImage, type WebContents } from 'electron'

function runWindowsClipboardScript(path: string, includeImage: boolean): Promise<void> {
  const encodedPath = Buffer.from(path, 'utf8').toString('base64')
  const imageBlock = includeImage
    ? `
try {
  $image = [System.Drawing.Image]::FromFile($path)
  $data.SetImage($image)
} catch {}`
    : ''
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$path = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${encodedPath}'))
$files = [System.Collections.Specialized.StringCollection]::new()
[void]$files.Add($path)
$data = [System.Windows.Forms.DataObject]::new()
$data.SetFileDropList($files)${imageBlock}
[System.Windows.Forms.Clipboard]::SetDataObject($data, $true)
if ($null -ne $image) { $image.Dispose() }
`
  const encodedCommand = Buffer.from(script, 'utf16le').toString('base64')
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encodedCommand],
      { windowsHide: true, timeout: 15_000 },
      (error) => error ? reject(new Error(`复制媒体失败：${error.message}`)) : resolve()
    )
  })
}

export async function copyMediaToClipboard(path: string, kind: 'image' | 'video'): Promise<void> {
  if (!existsSync(path)) throw new Error('媒体文件不存在')
  if (process.platform === 'win32') {
    await runWindowsClipboardScript(path, kind === 'image')
    return
  }
  if (kind === 'image') {
    const image = nativeImage.createFromPath(path)
    if (!image.isEmpty()) {
      clipboard.writeImage(image)
      return
    }
  }
  throw new Error('当前系统不支持复制此媒体文件')
}

function fallbackDragIcon(): NativeImage {
  const size = 32
  const bitmap = Buffer.alloc(size * size * 4)
  for (let offset = 0; offset < bitmap.length; offset += 4) {
    bitmap[offset] = 255
    bitmap[offset + 1] = 157
    bitmap[offset + 2] = 92
    bitmap[offset + 3] = 255
  }
  return nativeImage.createFromBitmap(bitmap, { width: size, height: size, scaleFactor: 1 })
}

export function startMediaDrag(contents: WebContents, filePath: string, iconPath?: string): void {
  if (!existsSync(filePath)) throw new Error('媒体文件不存在')
  const source = iconPath && existsSync(iconPath) ? iconPath : filePath
  const sourceImage = nativeImage.createFromPath(source)
  const icon = sourceImage.isEmpty() ? fallbackDragIcon() : sourceImage.resize({ width: 96, height: 96, quality: 'good' })
  contents.startDrag({ file: filePath, icon })
}
