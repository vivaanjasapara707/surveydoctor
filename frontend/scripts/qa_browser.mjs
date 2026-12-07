// Automated run of docs/qa_checklist.md in headless Edge (or Chrome), driven over the
// DevTools protocol, with an axe-core accessibility audit (WCAG 2.1 AA) of every screen.
//
// Needs: the API on :8000, the built website on :5173 (npm run build, then
// npx vite preview --port 5173 --strictPort), and axe-core somewhere outside the project:
//   npm install --prefix <some folder> axe-core@4
//   AXE_CORE=<some folder>/node_modules/axe-core/axe.min.js node scripts/qa_browser.mjs
// Optional: QA_SITE (another address, e.g. the live site), BROWSER (path to msedge.exe or
// chrome), QA_WORK (folder for downloads and results).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const WORK = process.env.QA_WORK || path.join(os.tmpdir(), 'surveydoctor-qa')
const EDGE = process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const SITE = process.env.QA_SITE || 'http://localhost:5173/'
const PORT = 9333
const DL = path.join(WORK, 'downloads')
const FIXTURES = path.join(REPO, 'backend', 'tests', 'fixtures')
const FILES = {
  csv: path.join(FIXTURES, 'google_forms_sample.csv'),
  xlsx: path.join(FIXTURES, 'google_forms_sample.xlsx'),
  xls: path.join(WORK, 'old.xls'),
  empty: path.join(WORK, 'empty.csv'),
  big: path.join(WORK, 'big.csv'),
}
if (!process.env.AXE_CORE || !fs.existsSync(process.env.AXE_CORE)) {
  console.error('Set AXE_CORE to the path of axe.min.js (see the comment at the top).')
  process.exit(2)
}
const AXE = fs.readFileSync(process.env.AXE_CORE, 'utf8')

fs.rmSync(DL, { recursive: true, force: true })
fs.mkdirSync(DL, { recursive: true })
fs.writeFileSync(
  FILES.xls,
  Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600)]),
)
fs.writeFileSync(FILES.empty, '')
fs.writeFileSync(FILES.big, Buffer.alloc(11 * 1024 * 1024, 49))

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---- Edge and the protocol ---------------------------------------------------------------
const profile = path.join(WORK, `browser-profile-${Date.now()}`)
const edge = spawn(
  EDGE,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

let targets
for (let i = 0; i < 50; i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    if (targets.some((t) => t.type === 'page')) break
  } catch {}
  await sleep(200)
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let nextId = 0
const pending = new Map()
const consoleErrors = []
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)
  } else if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(
      `exception: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`,
    )
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(
      `console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`,
    )
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    consoleErrors.push(
      `log(${msg.params.entry.source}): ${msg.params.entry.text} ${msg.params.entry.url ?? ''}`,
    )
  }
})
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })

await send('Runtime.enable')
await send('Log.enable')
await send('Page.enable')
await send('Page.setDownloadBehavior', {
  behavior: 'allow',
  downloadPath: DL.replaceAll('/', '\\'),
})

const HELPERS = `
  window.__qa = {
    text: (el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\\s+/g, ' ').trim(),
    visible: (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && !el.closest('[hidden]'),
    button(name) {
      const els = [...document.querySelectorAll('button, a, [role=tab]')].filter(__qa.visible)
      return els.find((e) => __qa.text(e) === name) || els.find((e) => __qa.text(e).startsWith(name))
    },
    field(name) {
      return [...document.querySelectorAll('input, select, textarea')].find((el) => {
        const label = el.getAttribute('aria-label') || [...(el.labels || [])].map((l) => l.textContent).join(' ')
        return label.replace(/\\s+/g, ' ').trim() === name && !el.closest('[hidden]')
      })
    },
    set(el, value) {
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    },
    figure(label) {
      const el = [...document.querySelectorAll('main *')].find((e) => e.children.length === 0 && e.textContent.trim() === label && __qa.visible(e))
      return el?.nextElementSibling?.textContent.trim() ?? null
    },
    h1: () => [...document.querySelectorAll('main h1')].filter(__qa.visible).map((h) => h.textContent.trim())[0] ?? null,
    body: () => document.querySelector('main').innerText,
  }`

async function js(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails)
    throw new Error(
      `${expression.slice(0, 80)} → ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`,
    )
  return r.result.value
}
async function waitFor(expression, timeout = 20000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    try {
      if (await js(expression)) return true
    } catch {}
    await sleep(150)
  }
  return false
}
async function open(url = SITE) {
  await send('Page.navigate', { url })
  await waitFor('document.readyState === "complete" && !!document.querySelector("main")')
  await js(HELPERS)
}
const click = async (name) => {
  const ok = await js(
    `(() => { const b = __qa.button(${JSON.stringify(name)}); if (!b) return false; b.click(); return true })()`,
  )
  if (!ok) throw new Error(`no button or link "${name}"`)
  await sleep(120)
}
const setField = async (name, value) => {
  const ok = await js(
    `(() => { const f = __qa.field(${JSON.stringify(name)}); if (!f) return false; __qa.set(f, ${JSON.stringify(value)}); return true })()`,
  )
  if (!ok) throw new Error(`no field "${name}"`)
  await sleep(80)
}
async function upload(file) {
  const { root } = await send('DOM.getDocument', { depth: -1, pierce: false })
  const { nodeId } = await send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: 'input[type=file]',
  })
  await send('DOM.setFileInputFiles', { nodeId, files: [file.replaceAll('/', '\\')] })
}
async function viewport(width, height = 900, mobile = false, scale = 1) {
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile,
  })
  await sleep(250)
}
const noSideways = async (where) => {
  const [sw, iw] = await js('[document.documentElement.scrollWidth, window.innerWidth]')
  check(`${where}: no sideways scrolling`, sw <= iw + 1, `${sw} vs ${iw}`)
}
const axeViolations = []
async function audit(where) {
  if (!(await js('!!window.axe'))) await js(AXE)
  // The verdict band fades in over 150 ms; measure colours once it is fully shown.
  const band = 'document.querySelector("section[aria-labelledby=verdict-heading]")'
  if (await js(`!!${band}`)) {
    check(
      `${where}: the verdict band finishes fading in`,
      await waitFor(`getComputedStyle(${band}).opacity === "1"`, 5000),
    )
  }
  const v =
    await js(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })
    .then((r) => r.violations.map((x) => ({ id: x.id, impact: x.impact, n: x.nodes.length, target: x.nodes.map((n) => n.html.slice(0, 140)).join(' ;; '), summary: x.nodes[0].failureSummary })))`)
  axeViolations.push(...v.map((x) => ({ where, ...x })))
  check(
    `${where}: axe WCAG 2.1 AA, no violations`,
    v.length === 0,
    v.map((x) => `${x.id}×${x.n} @ ${x.target}`).join('; '),
  )
}
const step = async (name, fn) => {
  try {
    await fn()
  } catch (error) {
    check(`${name}: ran without a script error`, false, error.message)
  }
}

// ---- 1. Landing ---------------------------------------------------------------------------
await viewport(1280)
await step('Landing', async () => {
  await open()
  check('Landing: one h1', (await js('document.querySelectorAll("main h1").length')) === 1)
  check(
    'Landing: sample and upload buttons',
    await js('!!__qa.button("Try with sample data") && !!__qa.button("Upload your survey")'),
  )
  check('Landing: mentions Excel', /Excel file/.test(await js('__qa.body()')))
  const links = await js(
    '[...document.querySelectorAll("footer nav a")].map((a) => a.textContent.trim())',
  )
  check(
    'Footer: Help, Privacy, Terms, Credits, Source code',
    JSON.stringify(links) ===
      JSON.stringify(['Help', 'Privacy', 'Terms of use', 'Credits', 'Source code']),
    links.join(', '),
  )
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Tab',
    code: 'Tab',
    windowsVirtualKeyCode: 9,
  })
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Tab',
    code: 'Tab',
    windowsVirtualKeyCode: 9,
  })
  check(
    'Landing: first Tab reaches "Skip to content"',
    (await js('document.activeElement.textContent.trim()')) === 'Skip to content',
  )
  await audit('Landing')
})

// ---- Footer pages -------------------------------------------------------------------------
await step('Footer pages', async () => {
  for (const [link, title, hash] of [
    ['Help', 'How to read your results', '#help'],
    ['Privacy', 'Privacy', '#privacy'],
    ['Terms of use', 'Terms of use', '#terms'],
    ['Credits', 'Credits', '#credits'],
  ]) {
    await js(
      `[...document.querySelectorAll('footer nav a')].find((a) => a.textContent.trim() === ${JSON.stringify(link)}).click()`,
    )
    const ok = await waitFor(`__qa.h1() === ${JSON.stringify(title)}`, 5000)
    check(`${title} page opens from the footer`, ok && (await js('location.hash')) === hash)
    check(
      `${title} page: focus on its heading`,
      (await js('document.activeElement.tagName')) === 'H1',
    )
    await audit(`${title} page`)
  }
  await click('Back')
  check(
    'Back from a page returns to the landing page',
    await waitFor('__qa.button("Try with sample data") && location.hash === ""', 5000),
  )
  await open(SITE + '#privacy')
  check('A page named in the address opens directly', (await js('__qa.h1()')) === 'Privacy')
  await open()
})

// ---- 2. Upload the messy file as Excel, then 3. labels, 4. scales, 5. results -----------------
await step('Messy Excel flow', async () => {
  await click('Upload your survey')
  check(
    'Upload: states the limits from the server',
    await waitFor(
      '/CSV or Excel \\(\\.xlsx\\) · up to 10 MB and [0-9,]+ responses/.test(__qa.body())',
      8000,
    ),
  )
  await upload(FILES.xlsx)
  check('Upload (.xlsx): file read', await waitFor('!!__qa.button("Check answer labels")'))
  const fig = await js(
    '({ r: __qa.figure("Responses"), c: __qa.figure("Columns"), q: __qa.figure("Look like rating questions"), p: __qa.figure("Personal columns left out") })',
  )
  check(
    'Upload (.xlsx): 12 responses, 12 columns, 7 rating questions, 2 personal columns',
    fig.r === '12' && fig.c === '12' && fig.q === '7' && fig.p === '2',
    JSON.stringify(fig),
  )
  const body = await js('__qa.body()')
  check(
    'Upload (.xlsx): names the personal columns',
    body.includes('Email Address') && body.includes('Your name'),
  )
  check('Upload (.xlsx): no email address in the preview', !/@[a-z]+\.(com|org|in)/i.test(body))
  await audit('Upload with a file')

  await click('Check answer labels')
  check('Labels: screen opens', await waitFor('__qa.h1() === "Check the answer labels"'))
  check(
    'Labels: agreement labels recognised',
    /Recognised: agreement labels, 5 points/.test(await js('__qa.body()')),
  )
  await click('Confirm labels')
  check(
    'Labels: confirming without a number shows an error',
    await waitFor(
      '/Choose a number for/.test(document.querySelector("[role=alert]")?.textContent ?? "")',
      3000,
    ),
  )
  check(
    'Labels: focus moves to the error',
    await js(
      '!!document.activeElement.closest("[role=alert]") || document.activeElement.getAttribute("role") === "alert" || !!document.activeElement.querySelector?.("[role=alert]")',
    ),
  )
  await audit('Labels (with an error)')
  await setField('Number for “Strongly agre”', '5')
  await click('Confirm labels')

  check('Scales: screen opens', await waitFor('__qa.h1() === "Build your scales"'))
  check(
    'Scales: range 1–5 from the labels',
    (await js(
      '[__qa.field("Lowest answer").value, __qa.field("Highest answer").value].join("-")',
    )) === '1-5',
  )
  await click('Run checks')
  check(
    'Scales: running with no scale explains why',
    await waitFor(
      '/Create at least one scale/.test(document.querySelector("[role=alert]")?.textContent ?? "")',
      3000,
    ),
  )
  await click('Add a scale')
  await setField('Name of scale 1', 'Teamwork')
  for (const code of ['Q1', 'Q2', 'Q3', 'Q4']) {
    await js(
      `(() => { const s = __qa.field('Scale for ${code}'); __qa.set(s, s.options[1].value) })()`,
    )
  }
  await js('__qa.field("Q2 is reverse-worded").click()')
  check('Scales: Teamwork has 4 questions', await waitFor('/4 questions/.test(__qa.body())', 3000))
  await audit('Scales')
  await click('Run checks')
  check(
    'Results (.xlsx): open',
    await waitFor('!!document.querySelector("[aria-label=Checks]")', 30000),
  )
  const chips = await js(
    '[...document.querySelectorAll("[aria-label=Checks] li")].map((li) => li.textContent.trim())',
  )
  check(
    'Results: four check chips with words',
    chips.length === 4 &&
      chips.every((c) => /No concern|Review|Serious concern|Not checked/.test(c)),
    chips.join(' | '),
  )
  const headings = await js(
    '[...document.querySelectorAll("main h2")].map((h) => h.textContent.trim())',
  )
  for (const h of [
    'Careless responding',
    'Reliability',
    'Factor structure',
    'Sample size',
    'Robustness',
    'Data checks',
    'Limitations',
    'Downloads',
  ]) {
    check(
      `Results: section "${h}"`,
      headings.some((x) => x.includes(h)),
    )
  }
  check('Results: no "-0.00" anywhere', !/-0\.00\b/.test(await js('__qa.body()')))
  await audit('Results (messy file)')

  // 7. Downloads
  await click('Download flags (CSV)')
  await click('Download report')
  const ok = await waitFor('true', 10)
  let files = []
  for (let i = 0; i < 360 && files.length < 2; i++) {
    files = fs.readdirSync(DL).filter((f) => !f.endsWith('.crdownload') && !f.endsWith('.tmp'))
    await sleep(250)
  }
  const flags = files.find((f) => f.startsWith('surveydoctor_flags'))
  const report = files.find((f) => f.startsWith('surveydoctor_report'))
  check('Downloads: flags CSV and report saved', ok && flags && report, files.join(', '))
  if (flags) {
    const bytes = fs.readFileSync(path.join(DL, flags))
    const text = bytes.toString('utf8')
    check(
      'Flags CSV: starts with the byte-order mark Excel needs',
      bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf,
    )
    check('Flags CSV: no email addresses or names', !/@|Email Address|Your name/.test(text))
    // Row 11 of the messy file answered no rating question: it is removed, and Data checks says so.
    check(
      'Flags CSV: one row per respondent with answers (11 + header)',
      text.trim().split('\n').length === 12,
      `${text.trim().split('\n').length} lines`,
    )
    check(
      'Results: Data checks lists the respondent with no answers',
      /had no valid answer to any item/.test(await js('__qa.body()')),
    )
  }
  if (report) {
    const html = fs.readFileSync(path.join(DL, report), 'utf8')
    check(
      'Report: no email addresses',
      !/[a-z]+@[a-z]+\.[a-z]+/i.test(html.replace(/<style[\s\S]*?<\/style>/g, '')),
    )
    check(
      'Report: opens as HTML with a verdict',
      /<html/i.test(html) &&
        /Review before drawing conclusions|No concerns found|Serious concern/.test(html),
    )
  }
})

// ---- The same messy file as CSV gives the same figures -----------------------------------------
await step('Messy CSV', async () => {
  await open()
  await click('Upload your survey')
  await upload(FILES.csv)
  await waitFor('!!__qa.button("Check answer labels")')
  const fig = await js(
    '({ r: __qa.figure("Responses"), c: __qa.figure("Columns"), q: __qa.figure("Look like rating questions"), p: __qa.figure("Personal columns left out") })',
  )
  check(
    'Upload (.csv): same figures as the Excel file',
    fig.r === '12' && fig.c === '12' && fig.q === '7' && fig.p === '2',
    JSON.stringify(fig),
  )
})

// ---- 8. Errors -----------------------------------------------------------------------------
await step('Errors', async () => {
  const errorFor = async (file, pattern, label) => {
    await upload(file)
    check(
      label,
      await waitFor(
        `${pattern}.test(document.querySelector("[role=alert]")?.textContent ?? "")`,
        8000,
      ),
      await js('document.querySelector("[role=alert]")?.textContent ?? "no alert"'),
    )
  }
  await errorFor(FILES.xls, '/older Excel file \\(\\.xls\\)/', 'Old .xls file: explained')
  await errorFor(FILES.empty, '/The file is empty/', 'Empty file: explained')
  const before = await js(
    'performance.getEntriesByType("resource").filter((e) => e.name.endsWith("/api/inspect")).length',
  )
  await errorFor(FILES.big, '/larger than 10 MB/', 'File over 10 MB: explained')
  const after = await js(
    'performance.getEntriesByType("resource").filter((e) => e.name.endsWith("/api/inspect")).length',
  )
  check('File over 10 MB: not sent', before === after)
  await audit('Upload with an error')
})

// ---- 5–6. Sample data, robustness -------------------------------------------------------------
await step('Sample data', async () => {
  await open()
  await click('Try with sample data')
  check('Sample: loaded', await waitFor('!!__qa.button("Continue to scales")'))
  await click('Continue to scales')
  await waitFor('!!__qa.button("Run checks")')
  await click('Run checks')
  check(
    'Sample results: open',
    await waitFor('!!document.querySelector("[aria-label=Checks]")', 60000),
  )
  const fig = await js(
    '({ n: __qa.figure("Respondents"), one: __qa.figure("Flagged by 1+ rule"), two: __qa.figure("Flagged by 2+ rules") })',
  )
  check(
    'Sample results: 2,800 respondents, 166 flagged by 1+ rule, 9 by 2+',
    fig.n === '2,800' && fig.one === '166' && fig.two === '9',
    JSON.stringify(fig),
  )
  await js(
    '[...document.querySelectorAll("[aria-label=Checks] a")].find((a) => a.textContent.includes("Reliability")).click()',
  )
  await sleep(800)
  check(
    'Sample results: a chip jumps to its section',
    await js(
      '(() => { const r = document.getElementById("reliability").getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 })()',
    ),
  )
  await audit('Results (sample)')

  await viewport(375, 812, true, 2)
  await noSideways('Results at 375 px')
  await viewport(640, 900, false, 1)
  await noSideways('Results at 640 px (200% zoom of 1280)')
  await viewport(1280)

  await click('Check robustness')
  check(
    'Robustness: screen opens',
    await waitFor('!!__qa.field("Column that defines the groups")', 20000),
  )
  await click('Run robustness check')
  check(
    'Robustness: running with nothing chosen explains why',
    await waitFor(
      '/Choose the column that defines the groups/.test(document.querySelector("[role=alert]")?.textContent ?? "")',
      3000,
    ),
  )
  await setField('Column that defines the groups', 'gender')
  await setField('Group A', '1')
  await setField('Group B', '2')
  await click('Run robustness check')
  check('Robustness: result shown as stable', await waitFor('/Stable/.test(__qa.body())', 60000))
  const rows = await js(
    '[...document.querySelectorAll("main table")].filter(__qa.visible).map((t) => t.tBodies[0]?.rows.length ?? 0)',
  )
  check(
    'Robustness: table has 4 rows (all, then 3 exclusion variants)',
    rows.includes(4),
    JSON.stringify(rows),
  )
  await audit('Robustness')
  await click('Back to results')
  await waitFor('!!document.querySelector("[aria-label=Checks]")', 20000)
  const chip = await js(
    '[...document.querySelectorAll("[aria-label=Checks] li")][3]?.textContent ?? ""',
  )
  check('Back to results: Robustness chip now "No concern"', /No concern/.test(chip), chip)

  // A footer page over the results keeps them.
  await js(
    '[...document.querySelectorAll("footer nav a")].find((a) => a.textContent.trim() === "Help").click()',
  )
  await waitFor('__qa.h1() === "How to read your results"', 5000)
  await click('Back')
  check(
    'Help over the results, then Back: the results are still there',
    await waitFor('__qa.figure("Flagged by 1+ rule") === "166"', 5000),
  )
})

// ---- 10. Course feedback --------------------------------------------------------------------
await step('Course feedback', async () => {
  await open()
  await click('Upload your survey')
  await click('Course feedback (5,820 evaluations)')
  check(
    'Course feedback: 5,820 responses, source credited',
    await waitFor('__qa.figure("Responses") === "5,820" && /CC BY 4\\.0/.test(__qa.body())', 30000),
  )
  await click('Continue to scales')
  await waitFor('!!__qa.button("Run checks")')
  await click('Run checks')
  check(
    'Course feedback results: open',
    await waitFor('!!document.querySelector("[aria-label=Checks]")', 90000),
  )
  const body = await js('__qa.body()')
  check(
    'Course feedback: same-answer finding (2,985, 51.3%)',
    /2,985 respondents \(51\.3%\) gave the same answer to every question/.test(body),
  )
  check('Course feedback: even-odd "not applied" with its reason', /not applied/.test(body))
  check('Course feedback: no "-0.00" anywhere', !/-0\.00\b/.test(body))
  await viewport(375, 812, true, 2)
  await noSideways('Course feedback results at 375 px')
  await viewport(1280)
})

// ---- Phone width -----------------------------------------------------------------------------
await step('Phone width', async () => {
  await viewport(375, 812, true, 2)
  await open()
  await noSideways('Landing at 375 px')
  await click('Upload your survey')
  await upload(FILES.csv)
  await waitFor('!!__qa.button("Check answer labels")')
  await noSideways('Upload with a file at 375 px')
  await audit('Upload at 375 px')
  await open(SITE + '#help')
  await noSideways('Help page at 375 px')
  await viewport(1280)
})

// ---- Browser errors ---------------------------------------------------------------------------
// The two deliberate error uploads (.xls, empty) get 4xx answers, which the browser logs.
const expected = (e) =>
  /Failed to load resource: the server responded with a status of 4\d\d/.test(e)
const unexpected = consoleErrors.filter((e) => !expected(e))
check('No unexpected browser errors', unexpected.length === 0, unexpected.slice(0, 5).join(' | '))

const passed = results.filter((r) => r.ok).length
console.log(
  `\n${passed} of ${results.length} checks passed; ${consoleErrors.length - unexpected.length} expected 4xx log lines.`,
)
fs.writeFileSync(
  path.join(WORK, 'results.json'),
  JSON.stringify({ results, axeViolations, consoleErrors }, null, 2),
)
ws.close()
edge.kill()
process.exit(passed === results.length ? 0 : 1)
