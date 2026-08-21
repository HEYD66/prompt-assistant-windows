import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'

const testData = resolve('test-results/e2e-data')
const screenshots = resolve('test-results/screenshots')
const secondaryImage = resolve(testData, 'secondary-icon.png')

let application: ElectronApplication
let page: Page
let translationServer: Server
let translationBaseUrl = ''
let chatRequestCount = 0

test.beforeAll(async () => {
  rmSync(testData, { recursive: true, force: true })
  mkdirSync(testData, { recursive: true })
  mkdirSync(screenshots, { recursive: true })
  writeFileSync(secondaryImage, Buffer.concat([readFileSync(resolve('resources/icon.png')), Buffer.from([0])]))
  translationServer = createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/v1/models') {
      if (request.headers.authorization !== 'Bearer e2e-key') {
        response.writeHead(401, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ error: { message: 'invalid key' } }))
        return
      }
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ data: [
        { id: 'e2e-model', architecture: { input_modalities: ['text'] } },
        { id: 'e2e-vision', architecture: { input_modalities: ['text', 'image'] } },
        { id: 'backup-model', architecture: { input_modalities: ['text'] } }
      ] }))
      return
    }
    let body = ''
    request.setEncoding('utf8')
    request.on('data', (chunk) => { body += chunk })
    request.on('end', () => {
      chatRequestCount += 1
      const payload = JSON.parse(body) as { model?: string; messages?: Array<{ content?: unknown }> }
      if (request.url !== '/v1/chat/completions' || request.headers.authorization !== 'Bearer e2e-key' || !['e2e-model', 'e2e-vision'].includes(payload.model ?? '')) {
        response.writeHead(400, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ error: { message: 'invalid test request' } }))
        return
      }
      response.writeHead(200, { 'Content-Type': 'application/json' })
      const content = payload.model === 'e2e-vision'
        ? '蓝色星形应用图标，深色背景，居中构图，简洁的软件图标设计，清晰边缘'
        : 'a neon-lit city street in the rain, wet pavement reflections, slow forward camera movement'
      response.end(JSON.stringify({ choices: [{ message: { content } }] }))
    })
  })
  await new Promise<void>((resolveListen) => translationServer.listen(0, '127.0.0.1', resolveListen))
  const address = translationServer.address() as AddressInfo
  translationBaseUrl = `http://127.0.0.1:${address.port}/v1`
  application = await electron.launch({
    args: ['.'],
    cwd: process.cwd(),
    env: {
      ...process.env,
      PROMPT_ASSISTANT_DATA_DIR: testData
    }
  })
  page = await application.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect(page.locator('.app-shell')).toBeVisible()
})

test.afterAll(async () => {
  await application?.close()
  await new Promise<void>((resolveClose, reject) => translationServer.close((error) => error ? reject(error) : resolveClose()))
})

test('creates in the gallery and opens a material detail editor', async () => {
  await expect(page.getByText('提示词小助手', { exact: true })).toBeVisible()
  const categoryFilter = page.getByLabel('按主分类筛选')
  await expect(categoryFilter.locator('option').nth(0)).toHaveText('全部')
  await expect(categoryFilter.locator('option').nth(1)).toHaveText('默认')
  await page.getByRole('button', { name: '新建', exact: true }).click()

  const createDialog = page.getByRole('dialog', { name: '创建素材' })
  await expect(createDialog).toBeVisible()
  await createDialog.getByLabel('素材名称').fill('雨夜霓虹街景')
  await createDialog.getByRole('button', { name: '生视频', exact: true }).click()
  await createDialog.getByRole('button', { name: '新建主分类', exact: true }).click()
  await createDialog.getByLabel('新主分类名称').fill('场景')
  await createDialog.locator('.create-category-input').getByRole('button', { name: '添加', exact: true }).click()
  await expect(createDialog.getByLabel('素材主分类')).toHaveValue(/.+/)
  await expect(createDialog.getByLabel('素材主分类').locator('option:checked')).toHaveText('场景')
  await createDialog.getByLabel('新标签名称').fill('夜景')
  await createDialog.getByRole('button', { name: '添加', exact: true }).click()
  await expect(createDialog.getByRole('button', { name: '夜景', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.screenshot({ path: resolve(screenshots, 'create-material-dark.png') })
  await createDialog.getByRole('button', { name: '创建素材', exact: true }).click()

  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  await expect(page.getByText('雨夜霓虹街景')).toBeVisible()
  await page.getByText('雨夜霓虹街景').click()
  const title = page.locator('.detail-title-input')
  await expect(title).toHaveValue('雨夜霓虹街景')
  await page.getByLabel('正向提示词').fill('雨夜，城市街道，湿润路面反射霓虹，镜头缓慢向前推进')
  await page.getByLabel('负向提示词').fill('低清晰度，画面抖动')
  await expect(page.getByLabel('视频时长')).toBeHidden()
  await page.getByRole('button', { name: '展开', exact: true }).click()
  await page.getByLabel('视频时长').fill('8')
  await page.getByRole('button', { name: '收起', exact: true }).click()
  await expect(page.getByLabel('视频时长')).toBeHidden()
  await page.getByRole('button', { name: '展开', exact: true }).click()
  await expect(page.getByLabel('视频时长')).toBeVisible()
  await page.waitForTimeout(900)

  await expect(page.getByText('已保存', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '复制正向内容', exact: true }).click()
  await expect.poll(() => application.evaluate(({ clipboard }) => clipboard.readText()))
    .toBe('雨夜，城市街道，湿润路面反射霓虹，镜头缓慢向前推进')
  await page.getByRole('button', { name: '复制负向内容', exact: true }).click()
  await expect.poll(() => application.evaluate(({ clipboard }) => clipboard.readText()))
    .toBe('低清晰度，画面抖动')
  await page.getByRole('button', { name: '复制完整提示词', exact: true }).first().click()
  const copiedPrompt = await application.evaluate(({ clipboard }) => clipboard.readText())
  expect(copiedPrompt).toBe([
    'Positive Prompt:',
    '雨夜，城市街道，湿润路面反射霓虹，镜头缓慢向前推进',
    '',
    'Negative Prompt:',
    '低清晰度，画面抖动'
  ].join('\r\n'))
  expect(copiedPrompt).not.toContain('视频参数')
  expect(copiedPrompt).not.toContain('时长 8 秒')
  const entryId = await page.evaluate(async () => {
    const result = await window.promptAssistant.entries.list({ search: '雨夜霓虹街景', pageSize: 10 })
    return result.items[0]!.id
  })
  const imported = await page.evaluate(
    async ({ id, mediaPaths }) => window.promptAssistant.media.importPaths(id, mediaPaths),
    { id: entryId, mediaPaths: [resolve('resources/icon.png'), secondaryImage] }
  )
  expect(imported.skipped).toHaveLength(0)
  expect(imported.imported).toHaveLength(2)
  await page.reload()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  await page.getByRole('button', { name: '视频库', exact: true }).click()
  await page.getByText('雨夜霓虹街景').click()
  await expect(page.locator('.media-stage img')).toBeVisible()
  await expect(page.locator('.media-stage img')).toHaveAttribute('draggable', 'true')
  const previewLayout = await page.locator('.stage-image-scroll').evaluate((container) => {
    const image = container.querySelector('img')!
    const containerRect = container.getBoundingClientRect()
    const imageRect = image.getBoundingClientRect()
    return {
      widthDifference: Math.abs(containerRect.width - imageRect.width),
      heightDifference: Math.abs(containerRect.height - imageRect.height),
      objectFit: getComputedStyle(image).objectFit
    }
  })
  expect(previewLayout.widthDifference).toBeLessThanOrEqual(1)
  expect(previewLayout.heightDifference).toBeLessThanOrEqual(1)
  expect(previewLayout.objectFit).toBe('contain')
  const previewBounds = await page.locator('.stage-image-scroll').boundingBox()
  expect(previewBounds).not.toBeNull()
  const focusX = previewBounds!.x + previewBounds!.width * 0.75
  const focusY = previewBounds!.y + previewBounds!.height * 0.7
  await page.locator('.stage-image-scroll').dispatchEvent('wheel', {
    ctrlKey: true,
    deltaY: -100,
    clientX: focusX,
    clientY: focusY
  })
  await expect(page.locator('.zoom-value')).toHaveText('125%')
  await expect.poll(() => page.locator('.stage-image-scroll').evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(previewBounds!.width * 0.15)
  await expect.poll(() => page.locator('.stage-image-scroll').evaluate((element) => element.scrollTop))
    .toBeGreaterThan(previewBounds!.height * 0.14)
  await page.locator('.stage-image-scroll').dispatchEvent('wheel', {
    ctrlKey: true,
    deltaY: 100,
    clientX: focusX,
    clientY: focusY
  })
  await expect(page.locator('.zoom-value')).toHaveText('100%')
  await expect.poll(() => page.locator('.stage-image-scroll').evaluate((element) => element.scrollLeft)).toBeLessThanOrEqual(1)
  await expect.poll(() => page.locator('.stage-image-scroll').evaluate((element) => element.scrollTop)).toBeLessThanOrEqual(1)
  await page.locator('.media-stage img').dblclick()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.classList.contains('media-stage') ?? false)).toBe(true)
  await page.locator('.media-stage img').dblclick()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  await page.getByRole('button', { name: '复制当前媒体' }).click()
  await expect(page.getByText('媒体已复制，可直接粘贴')).toBeVisible()
  const detailClipboard = await application.evaluate(({ clipboard }) => ({
    imageEmpty: clipboard.readImage().isEmpty(),
    formats: clipboard.availableFormats()
  }))
  expect(detailClipboard.imageEmpty).toBe(false)
  expect(detailClipboard.formats).toContain('text/uri-list')
  await page.screenshot({ path: resolve(screenshots, 'editor-dark.png') })

  await page.locator('.detail-bar__back').click()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  const galleryCard = page.locator('.gallery-card').filter({ hasText: '雨夜霓虹街景' })
  await expect(galleryCard.locator('.gallery-card__media')).toHaveAttribute('draggable', 'true')
  await galleryCard.getByRole('button', { name: '复制 雨夜霓虹街景 的媒体' }).click()
  await expect(page.getByText('媒体已复制，可直接粘贴')).toBeVisible()
  await expect(page.getByRole('tab', { name: '#夜景' })).toBeVisible()
  await page.getByRole('tab', { name: '#夜景' }).click()
  await expect(page.getByText('雨夜霓虹街景')).toBeVisible()
  await page.screenshot({ path: resolve(screenshots, 'gallery-dark.png') })

  await page.getByLabel(/切换主题/).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light')
  await page.screenshot({ path: resolve(screenshots, 'gallery-light.png') })

  await page.getByText('雨夜霓虹街景').click()
  await expect(page.locator('.detail-title-input')).toHaveValue('雨夜霓虹街景')
  await expect(page.locator('.detail-bar__back')).toBeVisible()
})

test('reuses an existing tag while creating another material', async () => {
  await page.getByRole('button', { name: '新建', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '创建素材' })
  await dialog.getByLabel('素材名称').fill('雨夜人物特写')
  await dialog.getByRole('button', { name: '生视频', exact: true }).click()
  await dialog.getByRole('button', { name: '夜景', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '夜景', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: '创建素材', exact: true }).click()

  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  await expect(page.getByText('雨夜人物特写')).toBeVisible()
  await page.getByRole('tab', { name: '#夜景' }).click()
  await expect(page.getByText('雨夜霓虹街景')).toBeVisible()
  await expect(page.getByText('雨夜人物特写')).toBeVisible()
  await page.getByRole('tab', { name: '全部视频' }).click()
  await page.getByRole('button', { name: '图片库', exact: true }).click()
  await expect(page.locator('.gallery-card')).toHaveCount(0)
  await expect(page.getByText('图片库还没有内容')).toBeVisible()
  await page.getByRole('button', { name: '视频库', exact: true }).click()
  await expect(page.locator('.gallery-card')).toHaveCount(2)
})

test('configures a compatible model and translates a prompt field', async () => {
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const settingsDialog = page.getByRole('dialog', { name: '设置' })
  await settingsDialog.getByRole('button', { name: '模型接口', exact: true }).click()
  await settingsDialog.getByLabel('翻译接口地址').fill(translationBaseUrl)
  await settingsDialog.getByLabel('翻译 API Key').fill('e2e-key')
  await expect(settingsDialog.getByLabel('翻译模型名称')).toHaveValue('e2e-model')
  await expect(settingsDialog.getByLabel('识图模型名称')).toHaveValue('e2e-vision')
  await expect(settingsDialog.getByText('共 3 个，文本可用 3 个')).toBeVisible()
  await settingsDialog.getByLabel('翻译目标语言').selectOption('auto-zh-en')
  await page.screenshot({ path: resolve(screenshots, 'translation-settings.png') })
  await settingsDialog.getByRole('button', { name: '保存设置', exact: true }).click()

  await page.getByText('雨夜霓虹街景', { exact: true }).click()
  await page.getByLabel('正向提示词').fill('雨夜，城市街道，湿润路面反射霓虹，镜头缓慢向前推进')
  const requestsBeforeTranslation = chatRequestCount
  await page.getByRole('button', { name: '翻译正向内容', exact: true }).click()
  await expect(page.getByLabel('正向提示词')).toHaveValue('a neon-lit city street in the rain, wet pavement reflections, slow forward camera movement')
  await expect(page.getByText('中英翻译完成')).toBeVisible()
  expect(chatRequestCount).toBe(requestsBeforeTranslation + 1)
  await page.getByRole('button', { name: '翻译正向内容', exact: true }).click()
  await expect(page.getByLabel('正向提示词')).toHaveValue('雨夜，城市街道，湿润路面反射霓虹，镜头缓慢向前推进')
  await expect(page.getByText('已显示本地缓存译文')).toBeVisible()
  expect(chatRequestCount).toBe(requestsBeforeTranslation + 1)
  await page.waitForTimeout(900)
  await expect(page.getByText('已保存', { exact: true })).toBeVisible()
  await page.locator('.detail-bar__back').click()
})

test('recognizes an image and reuses the local result', async () => {
  await page.getByText('雨夜霓虹街景', { exact: true }).click()
  const requestsBeforeRecognition = chatRequestCount
  await page.getByRole('button', { name: '从当前图片反推提示词' }).click()
  const resultDialog = page.getByRole('dialog', { name: '图像反推提示词' })
  await expect(resultDialog).toBeVisible()
  await expect(resultDialog.getByLabel('图像反推结果')).toContainText('蓝色星形应用图标')
  await resultDialog.getByRole('button', { name: '覆盖正向提示词' }).click()
  await expect(page.getByLabel('正向提示词')).toHaveValue(/蓝色星形应用图标/)
  expect(chatRequestCount).toBe(requestsBeforeRecognition + 1)

  await page.getByRole('button', { name: '从当前图片反推提示词' }).click()
  await expect(resultDialog.getByText('图片和模型未变化，本次未请求服务端。')).toBeVisible()
  expect(chatRequestCount).toBe(requestsBeforeRecognition + 1)
  await resultDialog.getByRole('button', { name: '取消', exact: true }).click()
  await page.locator('.detail-bar__back').click()
})

test('deletes only the selected media from a multi-image material', async () => {
  await page.getByText('雨夜霓虹街景', { exact: true }).click()
  await expect(page.locator('.filmstrip-item')).toHaveCount(2)
  await page.locator('.filmstrip-item__preview').nth(1).click()
  await page.getByRole('button', { name: '删除当前媒体', exact: true }).click()
  await expect(page.getByText('当前媒体已删除', { exact: true })).toBeVisible()
  await expect(page.locator('.filmstrip-item')).toHaveCount(1)
  const remainingMediaCount = await page.evaluate(async () => {
    const result = await window.promptAssistant.entries.list({ search: '雨夜霓虹街景', pageSize: 10 })
    const entry = await window.promptAssistant.entries.get(result.items[0]!.id)
    return entry?.media.length
  })
  expect(remainingMediaCount).toBe(1)
  await page.locator('.detail-bar__back').click()
})

test('opens card actions without opening the material detail', async () => {
  const card = page.locator('.gallery-card').filter({ hasText: '雨夜人物特写' })
  await card.click({ button: 'right' })
  await expect(page.locator('.context-menu')).toBeVisible()
  await expect(page.getByRole('button', { name: '打开详情', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '重命名', exact: true })).toBeVisible()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  await expect(page.locator('.detail-view')).toHaveCount(0)
  await page.getByRole('button', { name: '重命名', exact: true }).click()
  const renameInput = page.getByLabel('重命名 雨夜人物特写')
  await renameInput.fill('雨夜人物特写（新版）')
  await renameInput.press('Enter')
  await expect(page.getByText('素材已重命名', { exact: true })).toBeVisible()
  await expect(page.getByText('雨夜人物特写（新版）', { exact: true })).toBeVisible()
  await expect(page.locator('.detail-view')).toHaveCount(0)
})

test('collapses overflowing tags behind a compact arrow', async () => {
  await page.evaluate(async () => {
    const result = await window.promptAssistant.entries.list({ search: '雨夜人物特写（新版）', pageSize: 10 })
    const entry = await window.promptAssistant.entries.get(result.items[0]!.id)
    if (!entry) throw new Error('test entry missing')
    await window.promptAssistant.entries.update(entry.id, {
      tagNames: ['主要角色', '云岚宗', '斗破苍穹', '真人影视', '第3-4章', '角色设定'],
      expectedVersion: entry.version
    })
  })
  await page.reload()
  await page.getByRole('button', { name: '视频库', exact: true }).click()
  await page.getByText('雨夜人物特写（新版）', { exact: true }).click()
  const tagChips = page.locator('.tag-editor > .tag-chip')
  await expect(tagChips).toHaveCount(2)
  const addTagButton = page.getByRole('button', { name: '添加标签', exact: true })
  await expect(addTagButton.locator('svg')).toBeVisible()
  await expect(addTagButton).toHaveText('')
  const expand = page.getByRole('button', { name: '展开其余 4 个标签', exact: true })
  await expect(expand).toBeVisible()
  await expand.click()
  const tagPopover = page.getByRole('region', { name: '全部内容标签' })
  await expect(tagPopover).toBeVisible()
  await expect(tagPopover.locator('.tag-chip')).toHaveCount(6)
  await expect(tagChips).toHaveCount(2)
  const collapse = page.getByRole('button', { name: '收起内容标签', exact: true })
  await expect(collapse).toBeVisible()
  await collapse.click()
  await expect(tagPopover).toBeHidden()
  await expect(tagChips).toHaveCount(2)
  await page.locator('.detail-bar__back').click()
})

test('scrolls overflowing gallery tags with visible arrow controls', async () => {
  await page.evaluate(async () => {
    const result = await window.promptAssistant.entries.list({ pageSize: 10 })
    const entry = await window.promptAssistant.entries.get(result.items[0]!.id)
    if (!entry) throw new Error('test entry missing')
    await window.promptAssistant.entries.update(entry.id, {
      tagNames: Array.from({ length: 12 }, (_, index) => `gallery-overflow-tag-${index + 1}`),
      expectedVersion: entry.version
    })
  })
  await page.reload()
  await page.setViewportSize({ width: 1000, height: 680 })
  const tagbar = page.locator('.gallery-tagbar')
  const leftArrow = page.locator('.gallery-tagbar__scroll').first()
  const rightArrow = page.locator('.gallery-tagbar__scroll').last()

  await expect(rightArrow).toBeEnabled()
  await rightArrow.click()
  await expect.poll(() => tagbar.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
  await expect(leftArrow).toBeEnabled()

  await page.setViewportSize({ width: 1280, height: 800 })
})

test('selects multiple materials and applies batch actions', async () => {
  await page.evaluate(async () => window.promptAssistant.settings.update({ confirmBeforeDelete: true }))
  await page.reload()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  await page.getByRole('button', { name: '选择', exact: true }).click()
  await page.keyboard.press('Control+A')
  await expect(page.getByText('已选择 2 项')).toBeVisible()
  await expect(page.locator('.gallery-card.is-selected')).toHaveCount(2)
  await page.screenshot({ path: resolve(screenshots, 'gallery-multi-select.png') })

  await page.getByLabel('批量修改主分类').selectOption({ label: '场景' })
  await expect(page.getByText('已更新 2 项素材的主分类')).toBeVisible()
  await expect(page.locator('.gallery-card__meta').getByText('场景')).toHaveCount(2)

  await page.getByRole('button', { name: '删除', exact: true }).click()
  const confirm = page.getByRole('alertdialog', { name: '删除选中的 2 项素材？' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('button', { name: '退出选择' }).click()
  await expect(page.locator('.gallery-card__selector')).toHaveCount(0)
})

test('focuses global search with Ctrl+K', async () => {
  await page.keyboard.press('Control+K')
  await expect(page.getByLabel('搜索资料库')).toBeFocused()
})

test('keeps every native select option readable in dark and light themes', async () => {
  const readOptionColors = async (): Promise<Array<{ color: string; background: string }>> =>
    await page.locator('select').evaluateAll((selects) => selects.map((select) => {
      const option = (select as HTMLSelectElement).options[0]
      const style = getComputedStyle(option)
      return { color: style.color, background: style.backgroundColor }
    }))

  await page.evaluate(async () => {
    await window.promptAssistant.settings.update({ theme: 'dark' })
  })
  await page.reload()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
  const darkColors = await readOptionColors()
  expect(darkColors.length).toBeGreaterThan(0)
  for (const swatch of darkColors) {
    expect(swatch.color).toBe('rgb(242, 244, 247)')
    expect(swatch.background).toBe('rgb(29, 33, 41)')
  }

  await page.getByLabel(/切换主题/).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light')
  const lightColors = await readOptionColors()
  for (const swatch of lightColors) {
    expect(swatch.color).toBe('rgb(27, 32, 41)')
    expect(swatch.background).toBe('rgb(255, 255, 255)')
  }
})

test('keeps gallery and detail layouts inside supported window sizes', async () => {
  const sizes = [
    { width: 1280, height: 800 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 }
  ]
  const resizeWindow = async (size: { width: number; height: number }): Promise<void> => {
    await application.evaluate(({ BrowserWindow }, nextSize) => {
      BrowserWindow.getAllWindows()[0]?.setSize(nextSize.width, nextSize.height)
    }, size)
    await page.waitForTimeout(120)
  }
  const expectNoHorizontalOverflow = async (): Promise<void> => {
    const metrics = await page.evaluate(() => {
      const controls = document.querySelector('.window-controls')?.getBoundingClientRect()
      return {
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        controlsRight: controls?.right ?? 0
      }
    })
    expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewportWidth)
    expect(Math.abs(metrics.controlsRight - metrics.viewportWidth)).toBeLessThanOrEqual(1)
  }

  await page.evaluate(async () => window.promptAssistant.settings.update({ theme: 'dark' }))
  await page.reload()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  for (const size of sizes) {
    await resizeWindow(size)
    await expectNoHorizontalOverflow()
    await page.screenshot({ path: resolve(screenshots, `gallery-${size.width}x${size.height}.png`) })
  }

  await page.locator('.gallery-card').first().click()
  await expect(page.locator('.detail-view')).toBeVisible()
  for (const size of sizes) {
    await resizeWindow(size)
    await expectNoHorizontalOverflow()
    const actionBounds = await page.locator('.editor-actions').evaluate((element) => {
      const parent = element.getBoundingClientRect()
      const children = Array.from(element.children).map((child) => child.getBoundingClientRect())
      return children.every((child) => child.left >= parent.left && child.right <= parent.right)
    })
    expect(actionBounds).toBe(true)
    await page.screenshot({ path: resolve(screenshots, `detail-${size.width}x${size.height}.png`) })
  }
})

test('virtualizes a large gallery while loading additional pages', async () => {
  await page.evaluate(async () => {
    for (let start = 0; start < 600; start += 50) {
      await Promise.all(Array.from({ length: 50 }, (_, offset) => window.promptAssistant.entries.create({
        title: `virtual-gallery-${start + offset}`,
        kind: 'image',
        positivePrompt: `performance prompt ${start + offset}`
      })))
    }
  })
  await application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(1280, 800)
  })
  await page.reload()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()

  const gallery = page.locator('.gallery-view')
  const virtualGrid = page.locator('.gallery-grid--virtual')
  const initialHeight = await virtualGrid.evaluate((element) => element.getBoundingClientRect().height)
  expect(await page.locator('.gallery-card').count()).toBeLessThan(80)

  await gallery.evaluate((element) => element.scrollTo({ top: element.scrollHeight }))
  await expect.poll(() => virtualGrid.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(initialHeight)
  expect(await page.locator('.gallery-card').count()).toBeLessThan(80)
})
