import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export function palette(host: HTMLElement) {
  const style = getComputedStyle(host)
  const read = (key: string) => style.getPropertyValue('--desk-' + key).trim()
  return {
    chair: read('chair'), floor: read('floor'), wood: read('wood'), rug: read('rug'),
    surface: read('surface'), fill: read('fill'), noon: read('noon'), dusk: read('dusk'),
    night: read('night'), paper: read('paper'), metal: read('metal'), shell: read('shell'),
    ink: read('ink'), glass: read('glass'), blue: read('blue'), violet: read('violet'),
    cyan: read('cyan'), coral: read('coral'), gold: read('gold'), coffee: read('coffee'),
    foam: read('foam'), leaf: read('leaf'), pine: read('pine'),
  }
}

export type Palette = ReturnType<typeof palette>
export type Pen = CanvasRenderingContext2D

export function texture(w: number, h: number, draw: (ctx: Pen) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function randomSequence(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

// XY is the table, Z is height. Dimensions and offsets use the same units.
export function put<O extends T.Object3D>(parent: T.Object3D, obj: O, x: number, y: number, z: number) {
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}

export function group(parent: T.Object3D, x: number, y: number, z: number, angle = 0) {
  const node = put(parent, new T.Group(), x, y, z)
  node.rotation.z = angle
  return node
}

type Finish = string | T.Material

function solid(parent: T.Object3D, geo: T.BufferGeometry, finish: Finish, x: number, y: number, z: number) {
  const material = typeof finish === 'string' ? new T.MeshPhongMaterial({ color: finish }) : finish
  const mesh = put(parent, new T.Mesh(geo, material), x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export function box(parent: T.Object3D, finish: Finish, x: number, y: number, z: number,
  w: number, h: number, depth: number, r: number) {
  return solid(parent, new RoundedBoxGeometry(w, h, depth, 3, r), finish, x, y, z)
}

export function oval(parent: T.Object3D, finish: Finish, x: number, y: number, z: number,
  rx: number, ry = rx, rz = rx) {
  const mesh = solid(parent, new T.SphereGeometry(1, 32, 24), finish, x, y, z)
  mesh.scale.set(rx, ry, rz)
  return mesh
}

export function disc(parent: T.Object3D, finish: Finish, x: number, y: number, z: number,
  radius: number, depth: number, bottom = radius) {
  const geo = new T.CylinderGeometry(radius, bottom, depth, 64).rotateX(Math.PI / 2)
  return solid(parent, geo, finish, x, y, z)
}

export function ring(parent: T.Object3D, finish: Finish, x: number, y: number, z: number,
  radius: number, wire: number, arc = Math.PI * 2) {
  return solid(parent, new T.TorusGeometry(radius, wire, 12, 64, arc), finish, x, y, z)
}

export function print(parent: T.Object3D, map: T.Texture, x: number, y: number, z: number,
  w: number, h: number, lit = true) {
  const options = { map, transparent: true }
  const material = lit ? new T.MeshLambertMaterial(options) : new T.MeshBasicMaterial(options)
  const mesh = put(parent, new T.Mesh(new T.PlaneGeometry(w, h), material), x, y, z)
  mesh.receiveShadow = lit
  return mesh
}

// Soft contact under objects complements the directional light's longer shadow.
export function shade(parent: T.Object3D, ink: string, w: number, h: number, round = false) {
  const map = texture(256, 256, (ctx) => {
    ctx.fillStyle = ink
    ctx.filter = 'blur(15px)'
    ctx.beginPath()
    ctx.roundRect(28, 28, 200, 200, round ? 100 : 8)
    ctx.fill()
  })
  const mesh = print(parent, map, 0, 0, 0.003, w * 1.28, h * 1.28, false)
  mesh.material.opacity = 0.54
  mesh.material.depthWrite = false
  return mesh
}
