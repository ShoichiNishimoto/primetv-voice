// Makes the voices for the show with VOICEVOX and sends them to the app.
// The script never prints the lines themselves (the program is not public),
// only counts.
//
// env: APP_URL (e.g. https://example.com), PRIMETV_VOICE_SECRET, PREPARE ("true" to
// build the next program first), WATCH ("true" to check for breaking news first)

import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const engine = 'http://127.0.0.1:50021'
const app = (process.env.APP_URL ?? '').replace(/\/$/, '')
const secret = process.env.PRIMETV_VOICE_SECRET ?? ''
const auth = { Authorization: `Bearer ${secret}` }
/** Stop asking for more work after this long (the job has 45 minutes). */
const BudgetMs = 35 * 60 * 1000
const Batch = 10

if (!app || !secret) {
  console.error('APP_URL and PRIMETV_VOICE_SECRET are required')
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const waitForEngine = async () => {
  for (let i = 0; i < 90; i++) {
    try {
      const res = await fetch(`${engine}/version`)
      if (res.ok) return
    } catch {}
    await sleep(2000)
  }
  throw new Error('VOICEVOX engine did not start')
}

const callApp = async (path, init = {}) => {
  const res = await fetch(`${app}${path}`, {
    ...init,
    headers: { ...auth, ...(init.headers ?? {}) },
  })
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
  return res.json()
}

const synthesize = async (dir, v, speed, intonation) => {
  const q = new URLSearchParams({ text: v.text, speaker: String(v.speaker) })
  const queryRes = await fetch(`${engine}/audio_query?${q}`, { method: 'POST' })
  if (!queryRes.ok) throw new Error(`audio_query: HTTP ${queryRes.status}`)
  const query = await queryRes.json()
  query.speedScale = speed
  query.intonationScale = intonation
  query.prePhonemeLength = 0.05
  query.postPhonemeLength = 0.1
  const wavRes = await fetch(`${engine}/synthesis?speaker=${v.speaker}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
  })
  if (!wavRes.ok) throw new Error(`synthesis: HTTP ${wavRes.status}`)
  const wav = Buffer.from(await wavRes.arrayBuffer())
  // WAV header: sample rate at 24, data size at 40 (VOICEVOX writes a plain header)
  const rate = wav.readUInt32LE(24)
  const blockAlign = wav.readUInt16LE(32)
  const ms = Math.round(((wav.length - 44) / blockAlign / rate) * 1000)
  const wavPath = join(dir, 'line.wav')
  const mp3Path = join(dir, 'line.mp3')
  await writeFile(wavPath, wav)
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', wavPath, '-ac', '1', '-b:a', '48k', mp3Path])
  const mp3 = await readFile(mp3Path)
  return { key: v.key, speaker: v.speaker, ms, mp3: mp3.toString('base64') }
}

const main = async () => {
  const started = Date.now()
  if (process.env.WATCH === 'true') {
    try {
      const w = await callApp('/api/primetv/watch')
      console.log(`watched: interrupts=${w.interrupts} captions=${w.captions}`)
    } catch (e) {
      // The watch is only a backup; keep making voices
      console.error(`watch failed: ${e.message}`)
    }
  }
  if (process.env.PREPARE === 'true') {
    const r = await callApp('/api/primetv/jobs/prepare', { method: 'POST' })
    console.log(`prepared: slot=${r.slot ?? 'off-air'} lines=${r.lines}`)
  }
  await waitForEngine()
  const dir = await mkdtemp(join(tmpdir(), 'voice-'))
  let made = 0
  let failed = 0
  try {
    while (Date.now() - started < BudgetMs) {
      const job = await callApp(`/api/primetv/jobs/next?limit=${Batch}`)
      if (!job.voices?.length) break
      const out = []
      for (const v of job.voices) {
        try {
          out.push(await synthesize(dir, v, job.speed ?? 1.25, job.intonation ?? 1.1))
        } catch (e) {
          failed++
          console.error(`skip one line: ${e.message}`)
        }
      }
      if (out.length === 0) break
      const r = await callApp('/api/primetv/jobs/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voices: out }),
      })
      made += r.saved
      failed += r.rejected
      console.log(`sent: saved=${r.saved} rejected=${r.rejected}`)
      if (r.saved === 0) break
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  console.log(`done: made=${made} failed=${failed}`)
}

main().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
