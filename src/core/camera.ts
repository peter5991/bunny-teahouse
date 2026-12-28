export const WORLD_WIDTH = 1536
export const WORLD_HEIGHT = 1024
export type CameraPoint = { x: number, y: number }

type Pose = CameraPoint & { zoom: number }
type Flight = {
  from: Pose
  to: Pose
  point: CameraPoint | null
  scale: number
  elapsed: number
  duration: number
}

const CENTER = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 }
const DRAG = 6
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
const finitePoint = (p: CameraPoint) => Number.isFinite(p.x) && Number.isFinite(p.y)
const smooth = (t: number) => t * t * (3 - 2 * t)

/** Coordinates and velocities use CSS pixels on screen, original image pixels in the world. */
export class Camera {
  private w = 390
  private h = 844
  private pose: Pose = { ...CENTER, zoom: this.defaultZoom }
  private flight?: Flight
  private fitted = false
  private vx = 0
  private vy = 0

  get width() { return this.w }
  get height() { return this.h }
  get x() { return this.pose.x }
  get y() { return this.pose.y }
  get zoom() { return this.pose.zoom }
  get moving() { return !!this.flight || !!this.vx || !!this.vy }

  get fitZoom() { return Math.min(this.w / WORLD_WIDTH, this.h / WORLD_HEIGHT) }
  get minZoom() { return Math.max(this.w / WORLD_WIDTH, this.h / WORLD_HEIGHT) }
  get defaultZoom() {
    // Keep a similar playable area across phones. Wider screens reveal adjacent gardens.
    const landscape = smooth(clamp((this.w / this.h - 1) * 2, 0, 1))
    const wideSpan = clamp(870 * Math.sqrt(this.w / 1280), 540, 1220)
    // A square tablet needs room for the roof and the lawn below it. A phone
    // held sideways instead keeps most controls away from the middle.
    const short = clamp((700 - this.h) / 240, 0, 1)
    const minHeight = 655 - landscape * (145 + 110 * short)
    const span = Math.max(360 + (wideSpan - 360) * landscape, this.w / this.h * minHeight)
    return Math.max(this.minZoom, this.w / span)
  }
  get maxZoom() { return Math.max(2, this.defaultZoom * 2) }

  private bounded(x: number, y: number, zoom: number): Pose {
    // Only the overview can be smaller than the viewport. Center any padded axis.
    const halfWidth = Math.min(CENTER.x, this.w / (2 * zoom))
    const halfHeight = Math.min(CENTER.y, this.h / (2 * zoom))
    return {
      x: clamp(x, halfWidth, WORLD_WIDTH - halfWidth),
      y: clamp(y, halfHeight, WORLD_HEIGHT - halfHeight),
      zoom
    }
  }

  resize(w: number, h: number) {
    if (!(w >= 1 && w <= Number.MAX_SAFE_INTEGER && h >= 1 && h <= Number.MAX_SAFE_INTEGER)) return
    if (w === this.w && h === this.h) return
    const flight = this.flight
    const scale = this.zoom / this.defaultZoom
    const belowCover = this.zoom < this.minZoom
    const fitScale = this.zoom / this.fitZoom
    this.stop()
    this.w = w
    this.h = h
    if (this.fitted) {
      this.fit(true)
      return
    }
    const zoom = belowCover
      ? clamp(fitScale * this.fitZoom, this.fitZoom, this.minZoom)
      : clamp(scale * this.defaultZoom, this.minZoom, this.maxZoom)
    this.pose = this.bounded(this.x, this.y, zoom)
    if (flight) this.aim(flight.point, flight.scale, false, flight.duration - flight.elapsed)
  }

  toWorld(p: CameraPoint): CameraPoint {
    const x = this.x + (p.x - this.w / 2) / this.zoom
    const y = this.y + (p.y - this.h / 2) / this.zoom
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : { x: this.x, y: this.y }
  }

  toScreen(p: CameraPoint): CameraPoint {
    const x = this.w / 2 + (p.x - this.x) * this.zoom
    const y = this.h / 2 + (p.y - this.y) * this.zoom
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : { x: this.w / 2, y: this.h / 2 }
  }

  pan(dx: number, dy: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
    this.stop()
    if (this.fitted || (!dx && !dy)) return
    // Dragging can interrupt a transition through the gap between fit and cover.
    const zoom = Math.max(this.minZoom, this.zoom)
    this.pose = this.bounded(this.x - dx / zoom, this.y - dy / zoom, zoom)
  }

  scaleAt(factor: number, at: CameraPoint) {
    if (!Number.isFinite(factor) || factor <= 0 || !finitePoint(at)) return
    this.stop()
    if (factor === 1) return
    if (this.zoom < this.minZoom && factor < 1) return this.fit(true)
    const zoom = clamp(this.zoom * factor, this.minZoom, this.maxZoom)
    if (zoom === this.zoom) return
    this.fitted = false
    // Compute the anchor correction after clamping, including the first step out of fit.
    const shift = 1 / this.zoom - 1 / zoom
    this.pose = this.bounded(
      this.x + (at.x - this.w / 2) * shift,
      this.y + (at.y - this.h / 2) * shift,
      zoom
    )
  }

  focus(at: CameraPoint, instant = false, scale = 1) {
    if (!finitePoint(at)) return
    this.aim({ x: at.x, y: at.y }, Number.isFinite(scale) && scale > 0 ? scale : 1, instant)
  }

  fit(instant = false) {
    this.aim(null, 1, instant)
  }

  private aim(point: CameraPoint | null, scale: number, instant: boolean, remaining?: number) {
    this.stop()
    const from = this.pose
    const to = point
      ? this.bounded(point.x, point.y, clamp(this.defaultZoom * scale, this.minZoom, this.maxZoom))
      : { ...CENTER, zoom: this.fitZoom }
    if (instant || (from.x === to.x && from.y === to.y && from.zoom === to.zoom)) {
      this.pose = to
      this.fitted = !point
      return
    }
    this.fitted = false
    const distance = Math.hypot((to.x - from.x) / this.w, (to.y - from.y) / this.h) * from.zoom
    const travel = distance * 0.5 + Math.abs(Math.log(to.zoom / from.zoom)) * 0.4
    const duration = remaining ?? (0.3 + 0.42 * Math.min(travel, 1))
    this.flight = { from, to, point, scale, elapsed: 0, duration }
  }

  stop() {
    this.flight = undefined
    this.vx = this.vy = 0
  }

  /** Release velocity has the same sign as pan, in screen pixels per second. */
  fling(vx: number, vy: number) {
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) return
    this.stop()
    const speed = Math.hypot(vx, vy)
    if (speed < 10 || this.fitted) return
    if (this.zoom < this.minZoom) this.pose = this.bounded(this.x, this.y, this.minZoom)
    const limit = Math.min(1, 3600 / speed)
    this.vx = vx * limit
    this.vy = vy * limit
    this.stopAtEdges()
  }

  private stopAtEdges() {
    const halfWidth = this.w / (2 * this.zoom)
    const halfHeight = this.h / (2 * this.zoom)
    if (this.vx > 0 ? this.x <= halfWidth : this.x >= WORLD_WIDTH - halfWidth) this.vx = 0
    if (this.vy > 0 ? this.y <= halfHeight : this.y >= WORLD_HEIGHT - halfHeight) this.vy = 0
  }

  /** Advance by seconds. True includes the last frame of a completed motion. */
  tick(dt: number): boolean {
    if (!this.moving || !Number.isFinite(dt) || dt <= 0) return false
    const flight = this.flight
    if (flight) {
      flight.elapsed += dt
      if (flight.elapsed >= flight.duration) {
        this.pose = flight.to
        this.fitted = !flight.point
        this.flight = undefined
      } else {
        // Interpolate the visible rectangle, so even paths along a corner stay in bounds.
        const { from, to } = flight
        const t = smooth(flight.elapsed / flight.duration)
        const zoom = clamp(
          1 / ((1 - t) / from.zoom + t / to.zoom),
          Math.min(from.zoom, to.zoom), Math.max(from.zoom, to.zoom)
        )
        this.pose = this.bounded(
          from.x + (to.x - from.x) * t,
          from.y + (to.y - from.y) * t,
          zoom
        )
      }
    } else {
      // Exact integral of exponential drag. A dropped frame travels the same distance.
      const decay = Math.exp(-DRAG * dt)
      const vx = Math.abs(this.vx * decay) < 3 ? 0 : this.vx * decay
      const vy = Math.abs(this.vy * decay) < 3 ? 0 : this.vy * decay
      this.pose = this.bounded(
        this.x - (this.vx - vx) / (DRAG * this.zoom),
        this.y - (this.vy - vy) / (DRAG * this.zoom),
        this.zoom
      )
      this.vx = vx
      this.vy = vy
      this.stopAtEdges()
    }
    return true
  }
}
