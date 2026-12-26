import * as T from 'three'
import { robot } from './companion'
import { framing, lighting, spring } from './dynamics'
import { furniture, plant } from './furniture'
import { laptop } from './laptop'
import { stationery } from './papers'
import { palette } from './shapes'
import { coffee, dust, table } from './table'

export function mountDesk(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false })
  renderer.shadowMap.enabled = true
  // Only rebuild the shadow map when the light changes.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFShadowMap
  const canvas = renderer.domElement
  const root = new T.Scene()
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 60)
  camera.up.set(0, 0, 1)
  function view(azimuth: number, elevation: number) {
    const radius = 37 * Math.cos(elevation)
    camera.position.set(radius * Math.sin(azimuth), -2.25 - radius * Math.cos(azimuth), -1.8 + 37 * Math.sin(elevation))
    camera.lookAt(0, -2.25, -1.8)
  }
  let azimuth = 0.36
  let elevation = 0.82
  view(azimuth, elevation)
  const p = palette(host)
  const desk = table(root, p)
  const { boards, mat, lamp } = furniture(root, p)
  plant(root, p)
  laptop(root, p)
  const animateRobot = robot(root, p)
  const steam = coffee(root, p)
  const sheets = stationery(root, p)
  const floatDust = dust(root, p)

  const fill = new T.HemisphereLight(p.fill, p.violet)
  fill.position.set(0, 0, 10)
  const sun = new T.DirectionalLight()
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 1, far: 60 })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.00025
  sun.shadow.radius = 4
  root.add(fill, sun)
  function updateLighting() {
    const colors = palette(host)
    desk.material.color.set(colors.surface)
    boards.material.color.set(colors.floor)
    mat.material.color.set(colors.rug)
    fill.color.set(colors.fill)
    const now = new Date()
    const light = lighting(now.getHours() + now.getMinutes() / 60)
    fill.intensity = light.fill
    sun.intensity = light.sun
    sun.color.set(p.night).lerp(new T.Color(p.dusk), light.day).lerp(new T.Color(p.noon), light.noon)
    lamp.intensity = light.lamp
    sun.position.set(-14, light.direction + 4, 22 + 3 * light.day)
    renderer.shadowMap.needsUpdate = true
  }

  const cursor = new T.Vector2()
  const ray = new T.Raycaster()
  function paperAt(e: PointerEvent) {
    const bounds = canvas.getBoundingClientRect()
    cursor.set(2 * (e.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (e.clientY - bounds.top) / bounds.height)
    ray.setFromCamera(cursor, camera)
    return sheets.find(({ paper }) => ray.intersectObject(paper).length)
  }
  function move(e: PointerEvent) {
    if (e.pointerId === dragging) {
      azimuth = T.MathUtils.clamp(azimuth - e.movementX * 0.004, -0.71, 0.96)
      elevation = T.MathUtils.clamp(elevation + e.movementY * 0.003, 0.52, 1.24)
      view(azimuth, elevation)
      if (motion.matches) renderer.render(root, camera)
      return
    }
    const hit = paperAt(e)
    canvas.style.cursor = hit && !motion.matches ? 'move' : 'grab'
    if (hit && !motion.matches) {
      const scale = 1.7 * (camera.right - camera.left) / canvas.clientWidth
      const dx = e.movementX * scale
      const dy = -e.movementY * scale / Math.sin(elevation)
      const u = Math.cos(azimuth), v = Math.sin(azimuth)
      hit.vx = T.MathUtils.clamp(hit.vx + dx * u - dy * v, -7, 7)
      hit.vy = T.MathUtils.clamp(hit.vy + dx * v + dy * u, -7, 7)
    }
  }
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0, last = 0, elapsed = 0
  function render(now: number) {
    if (!motion.matches && !document.hidden) frame = requestAnimationFrame(render)
    if (now && now - last < 1000 / 30 - 1) return
    const dt = last ? Math.min(1 / 15, (now - last) / 1000) : 0
    elapsed += dt
    last = now
    animateRobot(elapsed, cursor)
    steam(elapsed)
    floatDust(elapsed)
    for (const item of sheets) {
      const { sheet, x, y, angle } = item
      const dx = spring(sheet.position.x - x, item.vx, dt)
      const dy = spring(sheet.position.y - y, item.vy, dt)
      item.vx = dx.velocity
      item.vy = dy.velocity
      sheet.position.x = x + dx.offset
      sheet.position.y = y + dy.offset
      sheet.rotation.z = angle + dx.offset * 0.16
    }
    renderer.render(root, camera)
  }
  function refresh() {
    cancelAnimationFrame(frame)
    if (document.hidden || canvas.hidden) return
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    const { left, right, top } = framing(w / h)
    Object.assign(camera, { left, right, top, bottom: -top })
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65))
    renderer.setSize(w, h)
    updateLighting()
    last = 0
    render(0)
  }
  const size = new ResizeObserver(refresh)
  size.observe(host)
  const theme = new MutationObserver(refresh)
  theme.observe(document.documentElement, { attributeFilter: ['class'] })
  const timer = window.setInterval(() => {
    if (document.hidden || canvas.hidden) return
    updateLighting()
    if (motion.matches) renderer.render(root, camera)
  }, 60000)
  let dragging: number | undefined
  function start(e: PointerEvent) {
    if (e.button !== 0 || !e.isPrimary || (!motion.matches && paperAt(e))) return
    dragging = e.pointerId
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
  }
  function stop() {
    dragging = undefined
    canvas.style.cursor = 'grab'
  }
  canvas.addEventListener('pointerdown', start)
  canvas.addEventListener('lostpointercapture', stop)
  function leave() { cursor.set(0, 0) }
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerleave', leave)
  motion.addEventListener('change', refresh)
  document.addEventListener('visibilitychange', refresh)
  function lost() {
    cancelAnimationFrame(frame)
    canvas.hidden = true
  }
  function restored() {
    canvas.hidden = false
    refresh()
  }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)
  canvas.style.touchAction = 'pan-y'
  host.append(canvas)
  return () => {
    clearInterval(timer)
    cancelAnimationFrame(frame)
    theme.disconnect()
    size.disconnect()
    canvas.removeEventListener('pointerdown', start)
    canvas.removeEventListener('lostpointercapture', stop)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerleave', leave)
    document.removeEventListener('visibilitychange', refresh)
    motion.removeEventListener('change', refresh)
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', restored)
    canvas.remove()
    root.traverse(obj => {
      if (obj instanceof T.Mesh || obj instanceof T.Points) {
        obj.geometry.dispose()
        obj.material.map?.dispose()
        obj.material.dispose()
      }
    })
    sun.shadow.dispose()
    renderer.dispose()
  }
}
