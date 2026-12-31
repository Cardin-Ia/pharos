// Verify the deployed app through the same reload and Settings view a visitor uses.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const url = process.argv[2]
const browser = await chromium.launch()
try {
  // A Pages edge can briefly serve the previous deployment. Start each attempt
  // with a clean profile, then reload in that profile with its service worker.
  for (let attempt = 1; ; attempt++) {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(15000)
    try {
      await page.goto(url)
      await page.locator('.stage').waitFor()
      await page.reload()
      await page.getByRole('button', { name: 'Skip setup' }).click()
      await page.getByRole('button', { name: 'Menu', exact: true }).first().click()
      await page.getByRole('menuitem', { name: /^Settings/ }).click()
      const dialog = page.locator('dialog[open]')
      await dialog.getByRole('tab', { name: 'About' }).or(dialog.getByRole('button', { name: 'About', exact: true })).first().click()
      const shown = await dialog.locator('.about b').first().innerText()
      console.log(page.url(), 'Settings → About after reload', shown)
      if (shown !== 'Pharos ' + version) throw new Error('Expected Pharos ' + version)
      break
    } catch (error) {
      if (attempt >= 6) throw error
      console.warn(error.message)
      await new Promise(resolve => setTimeout(resolve, 15000))
    } finally { await page.context().close() }
  }
} finally { await browser.close() }
