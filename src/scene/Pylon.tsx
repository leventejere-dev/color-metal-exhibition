/**
 * COLOR METAL logo pylon (conceptual): a thin satin-brass mast at the centre of
 * the stand carrying a triangular lightbox with the backlit logo on all three
 * faces, so the stand can be identified from across the hall.
 *
 *  floor plate (steel, 11 mm)  ── also the pivot the joined table turns about
 *   └─ brass socket
 *       └─ lower mast Ø 32 mm  ── passes through the split central hub;
 *           │                     screw coupling just above it (mast comes apart)
 *           └─ clamp collar     ── telescopic height adjustment
 *               └─ upper mast Ø 25 mm
 *                   └─ triangular lightbox (brass caps; white opal faces with the brand-colour
 *                      logo, brushed brass faces with halo-lit black letters, or black faces
 *                      with the backlit logo; LED line)
 *
 * The pylon stands on the floor, not on the furniture: it does not turn with
 * the table (no slip ring needed for the LED cable inside the mast) and it
 * stays in place when the modules roll apart. It can be lifted out completely.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { brushedTexture, logoTexture } from '../lib/textures'
import { useStore, type SignFinish } from '../store'
import { PYLON } from './layout'

const { sign } = PYLON
/** circumradius / apothem of the equilateral sign plan */
const RC = sign.side / Math.sqrt(3)
const APO = RC / 2
const DEG = Math.PI / 180
/** face normals (0° = front, +z) */
const FACES = [0, 120, 240]

/** Rounded equilateral triangle (corners at 60°, 180°, 300°), as a shape lying in the x/−z plane. */
function roundedTriangle(rc: number, round: number, seg = 10) {
  const pts: THREE.Vector2[] = []
  for (const phi of [60, 180, 300]) {
    const cx = Math.sin(phi * DEG) * (rc - 2 * round)
    const cz = Math.cos(phi * DEG) * (rc - 2 * round)
    for (let j = 0; j <= seg; j++) {
      const a = (phi - 60 + (120 * j) / seg) * DEG
      // shape y = −world z (the geometry is rotated by −90° about x afterwards)
      pts.push(new THREE.Vector2(cx + Math.sin(a) * round, -(cz + Math.cos(a) * round)))
    }
  }
  return new THREE.Shape(pts)
}

function prism(rc: number, round: number, y0: number, h: number) {
  const g = new THREE.ExtrudeGeometry(roundedTriangle(rc, round), { depth: h, bevelEnabled: false, curveSegments: 1 })
  g.rotateX(-Math.PI / 2)
  g.translate(0, y0, 0)
  return g
}

function createPylonMaterials() {
  const brushed = brushedTexture(9, false)
  brushed.repeat.set(1, 3)
  const brushedH = brushedTexture(10, true)
  const mats = {
    brass: new THREE.MeshPhysicalMaterial({ color: '#cfb06b', metalness: 1, roughness: 0.24, roughnessMap: brushed, envMapIntensity: 1.2 }),
    cap: new THREE.MeshPhysicalMaterial({ color: '#c3a364', metalness: 1, roughness: 0.28, roughnessMap: brushedH, envMapIntensity: 1.15 }),
    collar: new THREE.MeshStandardMaterial({ color: '#a88b52', metalness: 1, roughness: 0.42 }),
    // white opal acrylic face: glows evenly when the LEDs inside are on
    faceWhite: new THREE.MeshPhysicalMaterial({ color: '#f7f7f5', metalness: 0, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.3, emissive: '#fffdf8', emissiveIntensity: 0 }),
    lidWhite: new THREE.MeshStandardMaterial({ color: '#e7e3dc', metalness: 0.05, roughness: 0.5 }),
    // brushed brass face (as the brass facets of the table) with halo-lit letters
    faceBrass: new THREE.MeshPhysicalMaterial({ color: '#cdb06a', metalness: 1, roughness: 0.3, roughnessMap: brushedH, envMapIntensity: 1.15 }),
    // black satin face with the logo backlit through it
    faceBlack: new THREE.MeshPhysicalMaterial({ color: '#1b1c1e', metalness: 0.25, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
    logo: new THREE.MeshStandardMaterial({ transparent: true, alphaTest: 0.25, roughness: 0.35, metalness: 0.1, emissive: '#ffffff', depthWrite: false }),
    halo: new THREE.MeshBasicMaterial({ color: '#ffe6bd', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }),
    led: new THREE.MeshStandardMaterial({ color: '#fff1d6', emissive: '#ffd79a', emissiveIntensity: 1.4, roughness: 0.4 }),
    plate: new THREE.MeshStandardMaterial({ color: '#33322f', metalness: 0.45, roughness: 0.55 }),
    groove: new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.6, roughness: 0.5 }),
    spigot: new THREE.MeshStandardMaterial({ color: '#c3c8cd', metalness: 0.85, roughness: 0.32, envMapIntensity: 1.2 }),
  }
  return {
    mats,
    dispose() {
      Object.values(mats).forEach((m) => m.dispose())
      brushed.dispose()
      brushedH.dispose()
    },
  }
}

const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export function Pylon() {
  const { mats, dispose } = useMemo(createPylonMaterials, [])
  useEffect(() => dispose, [dispose])
  const [logo, setLogo] = useState<{ brand: THREE.Texture; black: THREE.Texture; glow: THREE.Texture; aspect: number; haloScale: [number, number] } | null>(null)
  const finish = useStore((st) => st.signFinish)

  useEffect(() => {
    let alive = true
    const made: THREE.Texture[] = []
    const url = `${import.meta.env.BASE_URL}color-metal-logo.svg`
    const tagline = 'PARTNER IN ENGINEERING'
    // brighter copy of the brand colours for the backlit logo on the black face
    const glowUrl = fetch(url)
      .then((r) => r.text())
      .then((svg) => URL.createObjectURL(new Blob([svg.replace(/#c1a163/g, '#ffcf85').replace(/#939598/g, '#f3f1ec')], { type: 'image/svg+xml' })))
    Promise.all([
      // brand colours (gold COLOR, grey METAL) printed on the white opal face
      logoTexture(url, { tagline, taglineColor: '#8f8c86' }),
      // brand book: solid black on gold
      logoTexture(url, { tagline, taglineColor: '#161616', tint: '#161616' }),
      // light source for the halo behind the black letters
      logoTexture(url, { tagline, taglineColor: '#ffffff', tint: '#ffffff' }),
      glowUrl.then((u) => logoTexture(u, { tagline, taglineColor: '#f3f1ec' }).finally(() => URL.revokeObjectURL(u))),
    ])
      .then(([brand, black, light, glow]) => {
        // halo-lit letters: a blurred copy of the letters, added behind them
        const src = light.texture.image as HTMLCanvasElement
        const m = 70
        const c = document.createElement('canvas')
        c.width = src.width + 2 * m
        c.height = src.height + 2 * m
        const ctx = c.getContext('2d')!
        ctx.filter = 'blur(20px)'
        ctx.drawImage(src, m, m)
        const halo = new THREE.CanvasTexture(c)
        halo.colorSpace = THREE.SRGBColorSpace
        light.texture.dispose()
        made.push(brand.texture, black.texture, glow.texture, halo)
        if (!alive) return
        mats.halo.map = halo
        mats.halo.needsUpdate = true
        setLogo({ brand: brand.texture, black: black.texture, glow: glow.texture, aspect: brand.aspect, haloScale: [c.width / src.width, c.height / src.height] })
      })
      .catch((e) => console.warn('pylon logo', e))
    return () => {
      alive = false
      made.forEach((t) => t.dispose())
    }
  }, [mats])

  // logo artwork per finish
  useEffect(() => {
    if (!logo) return
    // white: printed brand colours shine through · brass: solid black letters · black: brand colours, backlit
    mats.logo.map = finish === 'brass' ? logo.black : logo.brand
    mats.logo.emissiveMap = finish === 'white' ? logo.brand : finish === 'black' ? logo.glow : null
    mats.logo.needsUpdate = true
  }, [finish, logo, mats])

  const geo = useMemo(() => {
    const capR = RC + 0.012
    const bodyH = sign.h - 2 * sign.cap
    return {
      body: prism(RC, sign.round, sign.cap, bodyH),
      capLow: prism(capR, sign.round + 0.006, 0, sign.cap),
      capTop: prism(capR, sign.round + 0.006, sign.h - sign.cap, sign.cap),
      // lid inside a narrow brass rim (the sign is mostly seen from above the table)
      lid: prism(RC - 0.008, sign.round - 0.004, sign.h, 0.0015),
      // unit-height upper mast, scaled to the current sign height
      upper: new THREE.CylinderGeometry(PYLON.upperR, PYLON.upperR, 1, 20).translate(0, 0.5, 0),
    }
  }, [])
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])

  const root = useRef<THREE.Group>(null!)
  const signGroup = useRef<THREE.Group>(null!)
  const upper = useRef<THREE.Mesh>(null!)
  const spigot = useRef<THREE.Mesh>(null!)
  const anim = useRef({ out: 0, y: PYLON.signDefault, lit: 1, fade: 1 })
  const finishRef = useRef<SignFinish>(finish)
  finishRef.current = finish
  const all = useMemo(() => Object.values(mats), [mats])

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05)
    const st = useStore.getState()
    const a = anim.current
    a.out = THREE.MathUtils.damp(a.out, st.pylon ? 0 : 1, 3.2, dt)
    a.y = THREE.MathUtils.damp(a.y, st.signHeight, 4, dt)
    a.lit = THREE.MathUtils.damp(a.lit, st.signLit ? 1 : 0, 6, dt)

    // lifted out vertically (through the hub bore) and faded
    root.current.position.y = smooth(0, 1, a.out) * 1.15
    // see-through when looked at from nearly straight above (top view of the four sectors)
    const cam = state.camera.position
    const elev = Math.atan2(cam.y - (a.y + sign.h), Math.hypot(cam.x, cam.z))
    const overhead = 1 - 0.85 * smooth(52 * DEG, 68 * DEG, elev)
    const fade = (1 - smooth(0.2, 0.85, a.out)) * overhead
    a.fade = fade
    root.current.visible = fade > 0.01
    spigot.current.visible = a.out > 0.6

    const transparent = fade < 0.995
    for (const m of all) {
      if (m === mats.plate || m === mats.spigot) continue
      if (m === mats.halo) {
        m.opacity = (finishRef.current === 'brass' ? 0.85 : finishRef.current === 'black' ? 0.45 : 0) * a.lit * fade
        continue
      }
      if (m !== mats.logo && m.transparent !== transparent) {
        m.transparent = transparent
        m.depthWrite = !transparent
        m.needsUpdate = true
      }
      m.opacity = fade
    }

    signGroup.current.position.y = a.y
    upper.current.position.y = PYLON.clampY
    upper.current.scale.y = a.y - PYLON.clampY + 0.04

    const f = finishRef.current
    mats.faceWhite.emissiveIntensity = 0.42 * a.lit
    mats.logo.emissiveIntensity = (f === 'white' ? 0.32 : f === 'black' ? 1.25 : 0) * a.lit
    // unlit, the opal letters on the black face look a little duller than the printed brand colours
    mats.logo.color.setScalar(f === 'black' ? 0.72 + 0.28 * a.lit : 1)
    mats.led.emissiveIntensity = 1.6 * a.lit
    mats.led.color.setScalar(0.35 + 0.65 * a.lit)
  })

  const logoW = sign.side * 0.84
  const faceMat = finish === 'white' ? mats.faceWhite : finish === 'black' ? mats.faceBlack : mats.faceBrass
  const lidMat = finish === 'white' ? mats.lidWhite : faceMat
  const logoH = logo ? logoW / logo.aspect : 0.14

  return (
    <group>
      {/* floor plate: pivot of the joined table and foot of the pylon (does not turn) */}
      <mesh position={[0, PYLON.baseH / 2, 0]} material={mats.plate} receiveShadow castShadow>
        <cylinderGeometry args={[PYLON.baseR - 0.004, PYLON.baseR, PYLON.baseH, 48]} />
      </mesh>
      {/* bare pivot spigot (visible while the pylon is lifted out) */}
      <mesh ref={spigot} position={[0, PYLON.baseH + 0.035, 0]} material={mats.spigot} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.07, 20]} />
      </mesh>

      <group ref={root}>
        {/* brass socket on the floor plate */}
        <mesh position={[0, PYLON.baseH + 0.025, 0]} material={mats.brass} castShadow>
          <cylinderGeometry args={[0.028, 0.032, 0.05, 32]} />
        </mesh>
        {/* lower mast Ø 32 mm */}
        <mesh position={[0, (PYLON.baseH + PYLON.clampY) / 2, 0]} material={mats.brass} castShadow>
          <cylinderGeometry args={[PYLON.lowerR, PYLON.lowerR, PYLON.clampY - PYLON.baseH, 24]} />
        </mesh>
        {/* screw coupling just above the hub */}
        <mesh position={[0, PYLON.couplingY, 0]} material={mats.groove}>
          <cylinderGeometry args={[PYLON.lowerR + 0.0004, PYLON.lowerR + 0.0004, 0.0025, 24]} />
        </mesh>
        {/* clamp collar with thumb screw (telescopic height adjustment) */}
        <mesh position={[0, PYLON.clampY - 0.012, 0]} material={mats.collar} castShadow>
          <cylinderGeometry args={[0.021, 0.021, 0.045, 28]} />
        </mesh>
        <mesh position={[0.03, PYLON.clampY - 0.012, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.collar}>
          <cylinderGeometry args={[0.005, 0.005, 0.022, 10]} />
        </mesh>
        <mesh position={[0.043, PYLON.clampY - 0.012, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.brass}>
          <cylinderGeometry args={[0.012, 0.012, 0.008, 18]} />
        </mesh>
        {/* upper mast Ø 25 mm (telescopic) */}
        <mesh ref={upper} geometry={geo.upper} material={mats.brass} castShadow />

        {/* triangular lightbox */}
        <group ref={signGroup}>
          {/* sleeve clamp under the sign */}
          <mesh position={[0, -0.018, 0]} material={mats.collar}>
            <cylinderGeometry args={[0.02, 0.022, 0.036, 28]} />
          </mesh>
          <mesh geometry={geo.body} material={faceMat} />
          <mesh geometry={geo.capLow} material={mats.cap} />
          <mesh geometry={geo.capTop} material={mats.cap} />
          <mesh geometry={geo.lid} material={lidMat} />
          {/* finial */}
          <mesh position={[0, sign.h + 0.008, 0]} material={mats.brass}>
            <cylinderGeometry args={[0.018, 0.024, 0.016, 28]} />
          </mesh>
          {FACES.map((deg) => {
            const a = deg * DEG
            const n: [number, number] = [Math.sin(a), Math.cos(a)]
            return (
              <group key={deg} position={[n[0] * APO, 0, n[1] * APO]} rotation={[0, a, 0]}>
                {logo && (
                  <>
                    <mesh position={[0, sign.h / 2 + 0.004, 0.0016]} material={mats.logo} renderOrder={2}>
                      <planeGeometry args={[logoW, logoH]} />
                    </mesh>
                    {/* light bleed around the letters (brass and black finishes) */}
                    <mesh position={[0, sign.h / 2 + 0.004, 0.0009]} material={mats.halo} renderOrder={1}>
                      <planeGeometry args={[logoW * logo.haloScale[0], logoH * logo.haloScale[1]]} />
                    </mesh>
                  </>
                )}
                {/* LED light line above the lower cap */}
                <mesh position={[0, sign.cap + 0.012, 0.0012]} material={mats.led}>
                  <planeGeometry args={[sign.side - 2 * sign.round * Math.sqrt(3) - 0.05, 0.0035]} />
                </mesh>
              </group>
            )
          })}
        </group>
      </group>
    </group>
  )
}
