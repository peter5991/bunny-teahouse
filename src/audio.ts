import { soundURL } from './assets'

// The small mono bank is cut from wooden clicks, ceramics and water drops.
// A cell is 280 ms including its silent guard at the end (tools/prepare_audio.py).
const CELL = 0.28
const wood = 0, drop = 1, ripple = 2, ceramic = 3, shutter = 4, rustle = 5, bubble = 6, glass = 7
type Cue = [sample: number, gain: number, rate: number, delay?: number]
const cues: Record<string, Cue[]> = {
  tap:   [[wood, .23, .86]],
  swap:  [[rustle, .39, 1.55], [wood, .18, .68, .046]],
  pop:   [[drop, .32, .88], [ripple, .15, .81, .055]],
  combo: [[drop, .23, 1.12], [bubble, .18, .86, .058], [glass, .19, 1.14, .121]],
  pot:   [[wood, .32, .58], [ripple, .22, .78, .061], [ceramic, .26, 1, .145]],
  buy:   [[ceramic, .24, .86], [glass, .24, 1.08, .098]],
  pet:   [[rustle, .18, .95], [drop, .19, .82], [ripple, .13, .79, .102]],
  place: [[rustle, .35, 1.08], [wood, .32, .63, .035]],
  snap:  [[shutter, .35, .94], [rustle, .32, .80, .154]],
  gift:  [[wood, .21, 1.04], [ceramic, .29, .89, .074], [glass, .22, 1.23, .188]],
  feed:  [[rustle, .36, 1.1], [wood, .19, .89, .056], [wood, .14, 1.12, .209]],
  brush: [[rustle, .4, .96], [rustle, .37, 1.16, .155], [rustle, .3, .87, .307]],
  page:  [[rustle, .56, 1.22], [rustle, .18, 1.44, .086]],
  open:  [[wood, .2, .74], [glass, .13, .93, .076]],
}

function fade(node: GainNode, value: number, seconds: number) {
  const now = node.context.currentTime
  // The render clock may stop before it reaches the next automation event.
  if (!seconds) {
    node.gain.cancelScheduledValues(0)
    node.gain.value = value
    return
  }
  const current = node.gain.value
  node.gain.cancelScheduledValues(now)
  node.gain.setValueAtTime(current, now)
  node.gain.linearRampToValueAtTime(value, now + seconds)
}

type Track = 'bgm' | 'spring'

// Some embedded WebKit builds support media elements but no AudioContext.
// Play the main sample of each action and cancel it immediately on page hide.
class MediaAudio {
  private music = new Audio(soundURL('bgm.mp3'))
  private spring = new Audio(soundURL('spring.mp3'))
  private clip = new Audio(soundURL('fx.wav'))
  private timer?: number

  constructor() {
    this.music.loop = this.spring.loop = true
    this.clip.preload = 'auto'
    this.clip.preservesPitch = false
  }

  start(music: number, spring: number) {
    this.music.volume = music
    this.spring.volume = spring
    for (const loop of [this.music, this.spring]) {
      if (loop.paused) void loop.play().catch(() => {})
    }
  }

  stop() {
    window.clearTimeout(this.timer)
    for (const player of [this.music, this.spring, this.clip]) player.pause()
  }

  play([index, volume, rate]: Cue, lift: number) {
    const clip = this.clip
    if (!clip.readyState) return
    window.clearTimeout(this.timer)
    clip.pause()
    clip.volume = volume
    clip.playbackRate = rate * lift
    clip.currentTime = index * CELL
    this.timer = window.setTimeout(() => clip.pause(), 240 / clip.playbackRate)
    void clip.play().catch(() => {})
  }
}

/** One context for the whole game. Never create it at page load. */
export class TeaAudio {
  private ctx?: AudioContext
  private media?: MediaAudio
  private main?: GainNode
  private loops: Partial<Record<Track, GainNode>> = {}
  private bank?: AudioBuffer
  private effects = new Set<AudioBufferSourceNode>()
  private touched = false
  private muted = false
  private visible = true
  private harvesting = false
  private proximity=.36
  private pauseTimer?: number
  private pending?: { key: string, level: number, time: number }
  private last = new Map<string, number>()

  private get enabled() { return !this.muted && this.visible }

  private volume(track: Track) {
    if (track === 'bgm') return this.harvesting ? .32 : .39
    return this.harvesting ? .045 : .055+.13*this.proximity
  }
  /** Only the game's own stream fades as the camera approaches the falls. */
  river(near:number){
    if(!Number.isFinite(near)||Math.abs(this.proximity-near)<.015)return
    this.proximity=Math.min(1,Math.max(0,near))
    if(!this.enabled||this.harvesting)return
    if(this.loops.spring)fade(this.loops.spring,this.volume('spring'),.35)
    if(this.media&&this.touched)this.media.start(this.volume('bgm'),this.volume('spring'))
  }

  private async load(file: string) {
    const response = await fetch(soundURL(file))
    if (!response.ok) throw new Error(file)
    return this.ctx!.decodeAudioData(await response.arrayBuffer())
  }

  private async loop(track: Track) {
    const buffer = await this.load(track + '.mp3')
    const ctx = this.ctx!
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    this.loops[track] = gain
    gain.gain.value = 0
    source.buffer = buffer
    source.loop = true
    source.connect(gain).connect(this.main!)
    source.start()
    fade(gain, this.volume(track), .85)
  }

  private init() {
    const Audio = window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Audio) {
      if (typeof window.Audio === 'function') this.media = new MediaAudio()
      return
    }
    try {
      const ctx = new Audio({ latencyHint: 'interactive' })
      const main = ctx.createGain()
      main.connect(ctx.destination)
      this.ctx = ctx
      this.main = main

      // A one-frame silent buffer starts synchronously inside the iOS gesture.
      const kick = ctx.createBufferSource()
      kick.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
      kick.connect(main)
      kick.start()
    } catch {
      return // Silent operation on devices without Web Audio.
    }

    // Never block the first interaction on the soundtrack or the network.
    // A missing file must not disable the other two audio channels.
    void Promise.allSettled([
      this.load('fx.wav').then(bank => {
        this.bank = bank
        const cue = this.pending
        this.pending = undefined
        if (cue && performance.now() - cue.time < 190) this.play(cue.key, cue.level)
      }),
      this.loop('bgm'),
      this.loop('spring'),
    ])
  }

  /** Call directly from pointer or keyboard gestures, including later taps after an interruption. */
  unlock() {
    this.touched = true
    if (!this.enabled) return
    if (!this.ctx && !this.media) this.init()
    this.media?.start(this.volume('bgm'), this.volume('spring'))
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
  }

  /** Visibility and user mute are independent. Neither changes the saved preference. */
  set(muted: boolean, visible: boolean, playing: boolean) {
    const wasEnabled = this.enabled
    const sceneChanged = this.harvesting !== playing
    this.muted = muted
    this.visible = visible
    this.harvesting = playing
    if (this.enabled && !wasEnabled && this.touched) this.unlock()
    if (this.media) {
      if (!this.enabled && wasEnabled) this.media.stop()
      else if (this.enabled && sceneChanged) this.media.start(this.volume('bgm'), this.volume('spring'))
      return
    }
    if (!this.ctx || !this.main) return

    if (sceneChanged) {
      for (const track of ['bgm', 'spring'] as const) {
        const gain = this.loops[track]
        if (gain) fade(gain, this.volume(track), .55)
      }
    }
    if (this.enabled === wasEnabled) return
    window.clearTimeout(this.pauseTimer)
    if (this.enabled) {
      fade(this.main, 1, .15)
      return
    }

    // Timers are throttled on hidden pages, so silence and suspend immediately.
    const duration = visible ? .032 : 0
    fade(this.main, 0, duration)
    this.pending = undefined
    for (const source of this.effects) source.stop(this.ctx.currentTime + duration)
    this.effects.clear()
    const pause = () => {
      if (!this.enabled) void this.ctx?.suspend().catch(() => {})
    }
    if (!visible) pause()
    else this.pauseTimer = window.setTimeout(pause, 80)
  }

  play(key: string, level = 0) {
    if (!this.enabled || !Object.hasOwn(cues, key)) return
    const step = Number.isFinite(level) ? Math.max(0, Math.min(6, level)) : 0
    const lift = key === 'combo' || key === 'pop' ? 1 + step * .044 : 1
    if (this.media) {
      this.media.play(cues[key][0], lift)
      return
    }
    if (!this.ctx || !this.main) return
    const time = performance.now()
    if (!this.bank) {
      this.pending = { key, level, time }
      return
    }
    // Coalesce rapid pointer events and play one group of pops per wave.
    if (time - (this.last.get(key) ?? -Infinity) < 46 || this.effects.size >= 10) return
    this.last.set(key, time)
    for (const [sample, volume, rate, delay = 0] of cues[key]) {
      const voice = this.ctx.createBufferSource()
      const gain = this.ctx.createGain()
      voice.buffer = this.bank
      voice.playbackRate.value = rate * lift
      gain.gain.value = volume
      voice.connect(gain).connect(this.main)
      this.effects.add(voice)
      voice.onended = () => {
        this.effects.delete(voice)
        voice.disconnect()
        gain.disconnect()
      }
      voice.start(this.ctx.currentTime + delay, sample * CELL, CELL)
    }
  }
}
