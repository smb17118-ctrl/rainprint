import { chromium, type Browser, type BrowserType } from 'playwright'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

export async function launch(engine: BrowserType = chromium, extra: string[] = []): Promise<Browser> {
  const windows = process.platform === 'win32'
  // The headless Windows default may be SwiftShader even on a capable GPU.
  const args = engine === chromium && windows ? ['--use-angle=d3d11'] : []
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('.tools/browsers'))
    process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.tools/browsers')
  return engine.launch({ headless: true, args: [...args, ...extra] })
}
