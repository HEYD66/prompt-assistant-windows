import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const testData = resolve('test-results/e2e-data')
const screenshots = resolve('test-results/screenshots')

let application: ElectronApplication
let page: Page

test.beforeAll(async () => {
  rmSync(testData, { recursive: true, force: true })
  mkdirSync(screenshots, { recursive: true })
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
})

test('creates in the gallery and opens a material detail editor', async () => {
  await expect(page.getByText('提示词小助手', { exact: true })).toBeVisible()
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
  await page.getByLabel('视频时长').fill('8')
  await page.waitForTimeout(900)

  await expect(page.getByText('已保存')).toBeVisible()
  await page.getByRole('button', { name: '复制完整提示词', exact: true }).first().click()
  const copiedPrompt = await application.evaluate(({ clipboard }) => clipboard.readText())
  expect(copiedPrompt).toContain('正向提示词：\r\n雨夜，城市街道')
  expect(copiedPrompt).toContain('负向提示词：\r\n低清晰度，画面抖动')
  expect(copiedPrompt).toContain('视频参数：')
  expect(copiedPrompt).toContain('时长 8 秒')
  const entryId = await page.evaluate(async () => {
    const result = await window.promptAssistant.entries.list({ search: '雨夜霓虹街景', pageSize: 10 })
    return result.items[0]!.id
  })
  const imported = await page.evaluate(
    async ({ id, mediaPath }) => window.promptAssistant.media.importPaths(id, [mediaPath]),
    { id: entryId, mediaPath: resolve('resources/icon.png') }
  )
  expect(imported.skipped).toHaveLength(0)
  await page.reload()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  await page.getByText('雨夜霓虹街景').click()
  await expect(page.locator('.media-stage img')).toBeVisible()
  await page.screenshot({ path: resolve(screenshots, 'editor-dark.png') })

  await page.locator('.detail-bar__back').click()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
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
  await dialog.getByRole('button', { name: '夜景', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '夜景', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: '创建素材', exact: true }).click()

  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  await expect(page.getByText('雨夜人物特写')).toBeVisible()
  await page.getByRole('tab', { name: '#夜景' }).click()
  await expect(page.getByText('雨夜霓虹街景')).toBeVisible()
  await expect(page.getByText('雨夜人物特写')).toBeVisible()
  await page.getByRole('tab', { name: '全部素材' }).click()
})

test('opens card actions without opening the material detail', async () => {
  const card = page.locator('.gallery-card').first()
  await card.getByRole('button', { name: '更多操作' }).click()
  await expect(page.locator('.context-menu')).toBeVisible()
  await expect(page.getByRole('button', { name: '打开详情', exact: true })).toBeVisible()
  await expect(page.getByRole('main', { name: '媒体总览' })).toBeVisible()
  await expect(page.locator('.detail-view')).toHaveCount(0)
  await page.locator('.gallery-toolbar').click()
  await expect(page.locator('.context-menu')).toHaveCount(0)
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
