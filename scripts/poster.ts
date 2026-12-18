import { launch } from './browser.ts'
import { localServer } from './preview.ts'
const server = await localServer(),
  browser = await launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  await page.goto(server.url + '?still=1')
  await page.waitForSelector('#app[data-ready]')
  await page.addStyleTag({
    content:
      '#map-region > :not(canvas){display:none!important} #panel,#panel *{visibility:hidden!important}',
  })
  await page.locator('#scene').screenshot({ type: 'jpeg', quality: 76, path: 'public/poster.jpg' })
} finally {
  await browser.close()
  await server.close()
}
