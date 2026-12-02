// Builds the site into site/: the page, PDF, share card (og.png), resume.json, favicons, fonts and
// badges. The page comes from scripts/theme.js; the PDF is Chrome printing that same page (its print
// layout is the classic CV), so both always match.
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer'
import { card, render } from './theme.js'

const OUT = 'site'
const FILE = 'resume.json'

const labels = {
  summary: 'Professional Summary',
  education: 'Education',
  certificates: 'Certifications',
  work: 'Professional Experience',
  projects: 'Projects',
  projectsLong: 'Freelance, personal and open source',
  skills: 'Skills',
  languages: 'Languages',
  present: 'Present',
  download: 'Download PDF',
  country: 'Thailand',
  eyebrow: 'Curriculum vitae',
  stack: 'Main stack',
  basedIn: 'Based in',
  since: 'Shipping since',
  nowAt: 'Now at',
  contact: 'Contact',
  email: 'Email',
  skip: 'Skip to experience',
  glance: (year) => `${year} to now at a glance`,
  glanceHint: 'Each bar is a project; choose one to open it',
  backToTimeline: 'Back to the timeline',
  lanes: { employer: 'Employers', work: 'Work projects', freelance: 'Freelance', personal: 'Personal', openSource: 'Open source', now: 'now' },
}

const browser = process.env.SKIP_PDF ? undefined : await puppeteer.launch()
try {
  await build()
} finally {
  await browser?.close()
}

async function build() {
  const dir = OUT
  const resume = JSON.parse(readFileSync(FILE, 'utf8'))
  const pdfName = `${resume.basics.name.replace(/\s+/g, '-')}-CV.pdf`
  // The title already carries the name and role, so the description is the intro's first two
  // sentences.
  const description = (resume.basics['x-lede'] ?? resume.basics.summary).split(/(?<=\.)\s/).slice(0, 2).join(' ')
  const pageUrl = `${resume.basics.url.replace(/\/$/, '')}/`

  mkdirSync(dir, { recursive: true })
  // "now" ends the ongoing bars on the timeline; CI rebuilds on every push.
  const now = new Date().toISOString().slice(0, 7)
  writeFileSync(`${dir}/index.html`, render(resume, { pdfName, now, pageUrl, labels: { ...labels, description } }))
  copyFileSync(FILE, `${dir}/resume.json`)
  for (const icon of ['favicon.svg', 'apple-touch-icon.png']) copyFileSync(`assets/${icon}`, `${dir}/${icon}`)
  cpSync('assets/fonts', `${dir}/fonts`, { recursive: true })
  cpSync('assets/badges', `${dir}/badges`, { recursive: true })

  if (!browser) {
    console.log(`Skipped PDF for ${dir} (SKIP_PDF is set)`)
  } else {
    // Load the built file (not setContent) so the self-hosted fonts resolve; wait for them before
    // printing. The page's @page rule sets A4 and the margins.
    const page = await browser.newPage()
    await page.goto(pathToFileURL(resolve(dir, 'index.html')).href, { waitUntil: 'networkidle0' })
    await page.evaluate(() => document.fonts.ready)
    await page.pdf({ path: `${dir}/${pdfName}`, preferCSSPageSize: true, printBackground: true })

    // The share card is a page of its own, screenshotted and then removed.
    writeFileSync(`${dir}/og.html`, card(resume, { labels }))
    await page.setViewport({ width: 1200, height: 630 })
    await page.goto(pathToFileURL(resolve(dir, 'og.html')).href, { waitUntil: 'networkidle0' })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${dir}/og.png` })
    rmSync(`${dir}/og.html`)
    await page.close()
  }
  console.log(`Built ${dir}/`)
}
