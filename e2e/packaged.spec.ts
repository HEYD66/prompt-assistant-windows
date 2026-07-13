import { _electron as electron, expect, test } from '@playwright/test'
import { existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

test('packaged application starts from a Chinese path and creates portable data', async () => {
  const portableRoot = resolve('test-results/便携版运行验证')
  const executable = resolve('release/win-unpacked/提示词小助手.exe')
  rmSync(portableRoot, { recursive: true, force: true })

  const application = await electron.launch({
    executablePath: executable,
    env: {
      ...process.env,
      PORTABLE_EXECUTABLE_DIR: portableRoot
    }
  })
  try {
    const page = await application.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await expect(page.locator('.app-shell')).toBeVisible()
    await expect(page.getByText('提示词小助手', { exact: true })).toBeVisible()
    await expect(page.getByText('还没有可展示的内容')).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.promptAssistant.system.getAppVersion())).toBe('1.2.0')
    const optionColors = await page.locator('select').evaluateAll((selects) => selects.map((select) => {
      const style = getComputedStyle((select as HTMLSelectElement).options[0])
      return { color: style.color, background: style.backgroundColor }
    }))
    expect(optionColors.length).toBeGreaterThan(0)
    for (const swatch of optionColors) {
      expect(swatch.color).toBe('rgb(242, 244, 247)')
      expect(swatch.background).toBe('rgb(29, 33, 41)')
    }
    await expect(page.getByRole('tab', { name: '全部素材' })).toBeVisible()
    expect(existsSync(resolve(portableRoot, '提示词小助手数据/library.sqlite'))).toBe(true)
  } finally {
    await application.close()
  }
})
