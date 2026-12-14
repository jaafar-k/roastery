/**
 * Capture README screenshots at a fixed 1280×720 viewport.
 * Usage (from repo root): node scripts/capture-readme-screens.mjs
 */
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const frontendRequire = createRequire(path.join(root, 'frontend/package.json'))
const { chromium } = frontendRequire('playwright')

const OUT = path.join(root, 'docs/screenshots')
const BASE = process.env.ROASTERY_URL || 'http://127.0.0.1:5173'
const VIEW = { width: 1280, height: 720 }

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
  await page.waitForTimeout(400)
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.getByLabel(/username/i).fill('admin')
  await page.getByLabel(/password/i).fill('Admin123!')
  await page.getByRole('button', { name: /sign in/i }).click()
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 20000 })
  await settle(page)
}

async function preparePos(page) {
  const openTill = page.getByRole('button', { name: /^open till$/i })
  if (await openTill.isVisible({ timeout: 2500 }).catch(() => false)) {
    const floatUsd = page.getByLabel(/float usd/i)
    if (await floatUsd.isVisible().catch(() => false)) await floatUsd.fill('100')
    await openTill.click()
    await page.getByPlaceholder(/scan barcode/i).waitFor({ timeout: 20000 })
  }
  const house = page.getByRole('button', { name: /house blend/i })
  if (await house.isVisible({ timeout: 3000 }).catch(() => false)) {
    await house.click()
    await page.waitForTimeout(150)
  }
  const mug = page.getByRole('button', { name: /roastery mug/i })
  if (await mug.isVisible({ timeout: 2000 }).catch(() => false)) {
    await mug.click()
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(250)
}

async function shoot(page, file) {
  const buf = await page.screenshot({ type: 'png' })
  await writeFile(path.join(OUT, file), buf)
  console.log(`wrote ${file}`)
}

async function main() {
  await mkdir(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: 1,
    colorScheme: 'dark',
  })
  const page = await context.newPage()

  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await settle(page)
  await shoot(page, '01-login.png')

  await login(page)
  await shoot(page, '02-dashboard.png')

  const rest = [
    ['03-pos.png', '/pos', preparePos],
    ['04-products.png', '/products', null],
    ['05-inventory.png', '/inventory', null],
    ['06-purchases.png', '/purchases', null],
    ['07-recipes.png', '/recipes', null],
    ['08-customers.png', '/customers', null],
    ['09-money.png', '/money', null],
    ['10-sales.png', '/sales', null],
    ['11-reports.png', '/reports', null],
  ]

  for (const [file, route, prepare] of rest) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' })
    await settle(page)
    if (prepare) await prepare(page)
    await settle(page)
    await shoot(page, file)
  }

  await browser.close()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
