<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const sectionEl = ref(null)
const mountEl = ref(null)
const loadState = ref('idle') // idle | loading | ready | error
const paused = ref(false)
const speedLevel = ref(1) // 1 | 2 | 3
const mood = ref('day') // day | sunset | night
const cheerCount = ref(0)
const boostedToast = ref('')

const moodOrder = ['day', 'sunset', 'night']
const moodLabels = {
  day: 'กลางวัน',
  sunset: 'ยามเย็น',
  night: 'กลางคืน',
}

let initObserver = null
let visObserver = null
let inView = false
let initialized = false
let disposed = false
let rafId = null
let lastTime = 0
let toastTimer = null

// Three.js scene controller handles
let renderer = null
let scene = null
let camera = null
let controls = null
let resizeObserver = null
let applyMoodFn = null
let triggerCheerFn = null
let zoomByFn = null
let cleanupPointerFn = null
let fallbackCanvasEl = null

const moods = {
  day: {
    sky: 0xf4eaec,
    fog: 0xf4eaec,
    hemiSky: 0xfff5f7,
    hemiGround: 0x6ea84b,
    hemiInt: 0.92,
    sunColor: 0xfff4e0,
    sunInt: 1.55,
    sunPos: [14, 22, 12],
    ambientInt: 0.38,
    lampGlow: 0.12,
    lampLight: 0,
    shadowOpacity: 0.14,
  },
  sunset: {
    sky: 0xf1d1c4,
    fog: 0xf1d1c4,
    hemiSky: 0xffd1b8,
    hemiGround: 0x6b5c43,
    hemiInt: 0.78,
    sunColor: 0xffa668,
    sunInt: 1.45,
    sunPos: [-18, 9, 10],
    ambientInt: 0.34,
    lampGlow: 0.85,
    lampLight: 8,
    shadowOpacity: 0.18,
  },
  night: {
    sky: 0x1d0e15,
    fog: 0x1d0e15,
    hemiSky: 0x4f3c5c,
    hemiGround: 0x20151c,
    hemiInt: 0.55,
    sunColor: 0xb7c9f5,
    sunInt: 0.65,
    sunPos: [-12, 16, -10],
    ambientInt: 0.25,
    lampGlow: 2.2,
    lampLight: 22,
    shadowOpacity: 0.32,
  },
}

function showToast(text) {
  boostedToast.value = text
  if (toastTimer) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    boostedToast.value = ''
  }, 1600)
}

function togglePause() {
  paused.value = !paused.value
}

function cycleSpeed() {
  speedLevel.value = speedLevel.value === 3 ? 1 : speedLevel.value + 1
}

function cycleMood() {
  const idx = moodOrder.indexOf(mood.value)
  mood.value = moodOrder[(idx + 1) % moodOrder.length]
  applyMoodFn?.(mood.value)
}

function doCheer() {
  cheerCount.value += 1
  triggerCheerFn?.()
  showToast('เชียร์! เหล่านักวิ่งเร่งสปีดแล้ว')
}

function zoomIn() {
  zoomByFn?.(0.84)
}

function zoomOut() {
  zoomByFn?.(1.18)
}

function pointOnStadium(t, halfStraight, radius) {
  const arcLen = Math.PI * radius
  const perim = halfStraight * 4 + arcLen * 2
  let d = ((t % 1) + 1) % 1 * perim

  // 1. Front straightaway (+Z side), left -> right (-halfStraight -> +halfStraight)
  if (d < halfStraight * 2) {
    return { x: -halfStraight + d, z: radius, angle: Math.PI / 2 }
  }
  d -= halfStraight * 2

  // 2. Right curve (counterclockwise from +Z to -Z around +halfStraight)
  if (d < arcLen) {
    const theta = d / radius
    return {
      x: halfStraight + Math.sin(theta) * radius,
      z: Math.cos(theta) * radius,
      angle: Math.PI / 2 + theta,
    }
  }
  d -= arcLen

  // 3. Back straightaway (-Z side), right -> left (+halfStraight -> -halfStraight)
  if (d < halfStraight * 2) {
    return { x: halfStraight - d, z: -radius, angle: -Math.PI / 2 }
  }
  d -= halfStraight * 2

  // 4. Left curve (counterclockwise from -Z to +Z around -halfStraight)
  const theta = d / radius
  return {
    x: -halfStraight - Math.sin(theta) * radius,
    z: -Math.cos(theta) * radius,
    angle: -Math.PI / 2 + theta,
  }
}

async function initScene() {
  if (initialized || disposed || !mountEl.value) return
  initialized = true
  loadState.value = 'loading'

  try {
    const [THREE, { OrbitControls }] = await Promise.all([
      import('three'),
      import('three/examples/jsm/controls/OrbitControls.js'),
    ])
    if (disposed || !mountEl.value) return

    const container = mountEl.value
    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)

    let shadowsOk = true
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' })
    } catch {
      renderer = new THREE.WebGLRenderer({ antialias: false, failIfMajorPerformanceCaveat: false })
      shadowsOk = false
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    renderer.shadowMap.enabled = shadowsOk
    if (shadowsOk) renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.background = new THREE.Color(moods.day.sky)
    scene.fog = new THREE.Fog(moods.day.fog, 38, 86)

    camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 140)
    camera.position.set(17, 15.5, 22)

    controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 0.2, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.07
    controls.enablePan = false
    // Prevent vertical page scroll trapping inside the canvas
    controls.enableZoom = false
    controls.minPolarAngle = 0.28
    controls.maxPolarAngle = Math.PI / 2.25
    controls.minDistance = 12
    controls.maxDistance = 42
    controls.update()

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, moods.day.ambientInt)
    scene.add(ambient)

    const hemi = new THREE.HemisphereLight(moods.day.hemiSky, moods.day.hemiGround, moods.day.hemiInt)
    scene.add(hemi)

    const sun = new THREE.DirectionalLight(moods.day.sunColor, moods.day.sunInt)
    sun.position.set(...moods.day.sunPos)
    sun.castShadow = shadowsOk
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.near = 2
    sun.shadow.camera.far = 65
    const sBound = 16
    sun.shadow.camera.left = -sBound
    sun.shadow.camera.right = sBound
    sun.shadow.camera.top = sBound
    sun.shadow.camera.bottom = -sBound
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.03
    scene.add(sun)

    // Helper: create rounded stadium 2D shape in XY (later rotated to XZ)
    function makeStadiumShape(halfStraight, radius) {
      const shape = new THREE.Shape()
      shape.absarc(halfStraight, 0, radius, -Math.PI / 2, Math.PI / 2, false)
      shape.absarc(-halfStraight, 0, radius, Math.PI / 2, (Math.PI * 3) / 2, false)
      shape.closePath()
      return shape
    }

    function makeStadiumPath(halfStraight, radius) {
      const path = new THREE.Path()
      path.absarc(halfStraight, 0, radius, -Math.PI / 2, Math.PI / 2, false)
      path.absarc(-halfStraight, 0, radius, Math.PI / 2, (Math.PI * 3) / 2, false)
      path.closePath()
      return path
    }

    const islandGroup = new THREE.Group()
    scene.add(islandGroup)

    // Floating meadow grass island
    const islandHalfS = 5.4
    const islandRadius = 8.4
    const grassShape = makeStadiumShape(islandHalfS, islandRadius)
    const earthGeo = new THREE.ExtrudeGeometry(grassShape, {
      depth: 1.15,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.28,
      bevelThickness: 0.26,
      curveSegments: 36,
    })
    earthGeo.rotateX(Math.PI / 2)
    const earthMat = new THREE.MeshStandardMaterial({ color: 0xb68166, roughness: 0.92, metalness: 0 })
    const earthMesh = new THREE.Mesh(earthGeo, earthMat)
    earthMesh.position.y = -0.26
    earthMesh.receiveShadow = true
    earthMesh.castShadow = true
    islandGroup.add(earthMesh)

    const grassTopGeo = new THREE.ExtrudeGeometry(grassShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.22,
      bevelThickness: 0.14,
      curveSegments: 36,
    })
    grassTopGeo.rotateX(Math.PI / 2)
    const grassTopMat = new THREE.MeshStandardMaterial({ color: 0x7ac752, roughness: 0.88, metalness: 0 })
    const grassTop = new THREE.Mesh(grassTopGeo, grassTopMat)
    grassTop.position.y = 0.04
    grassTop.receiveShadow = true
    grassTop.castShadow = true
    islandGroup.add(grassTop)

    // Soft floating island ground shadow disk
    const shadowDiskGeo = new THREE.ShapeGeometry(makeStadiumShape(islandHalfS, islandRadius + 0.8), 32)
    shadowDiskGeo.rotateX(-Math.PI / 2)
    const shadowDiskMat = new THREE.MeshBasicMaterial({
      color: 0x2a141c,
      transparent: true,
      opacity: moods.day.shadowOpacity,
      depthWrite: false,
    })
    const shadowDisk = new THREE.Mesh(shadowDiskGeo, shadowDiskMat)
    shadowDisk.position.y = -2.35
    scene.add(shadowDisk)

    // Running track (MSU wine-red 6 lanes)
    const halfS = 4.6
    const innerR = 3.6
    const laneCount = 6
    const laneWidth = 0.36
    const outerR = innerR + laneCount * laneWidth

    const trackShape = makeStadiumShape(halfS, outerR)
    trackShape.holes.push(makeStadiumPath(halfS, innerR))
    const trackGeo = new THREE.ShapeGeometry(trackShape, 48)
    trackGeo.rotateX(-Math.PI / 2)
    const trackMat = new THREE.MeshStandardMaterial({ color: 0xc22133, roughness: 0.78, metalness: 0.04 })
    const trackMesh = new THREE.Mesh(trackGeo, trackMat)
    trackMesh.position.y = 0.195
    trackMesh.receiveShadow = true
    islandGroup.add(trackMesh)

    // Outer & inner track curb rims + crisp white lane lines
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xfff8f9 })
    for (let i = 0; i <= laneCount; i += 1) {
      const r = innerR + i * laneWidth
      const lineShape = makeStadiumShape(halfS, r + 0.022)
      lineShape.holes.push(makeStadiumPath(halfS, Math.max(0.1, r - 0.022)))
      const lGeo = new THREE.ShapeGeometry(lineShape, 48)
      lGeo.rotateX(-Math.PI / 2)
      const lMesh = new THREE.Mesh(lGeo, lineMat)
      lMesh.position.y = 0.205
      islandGroup.add(lMesh)
    }

    // Center infield grass
    const infieldGeo = new THREE.ShapeGeometry(makeStadiumShape(halfS, innerR - 0.02), 40)
    infieldGeo.rotateX(-Math.PI / 2)
    const infieldMat = new THREE.MeshStandardMaterial({ color: 0x5db647, roughness: 0.9 })
    const infield = new THREE.Mesh(infieldGeo, infieldMat)
    infield.position.y = 0.19
    infield.receiveShadow = true
    islandGroup.add(infield)

    // Subtle alternating lawn stripes inside infield
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x67c250, roughness: 0.9 })
    for (let i = -3; i <= 3; i += 2) {
      const sGeo = new THREE.PlaneGeometry(1.05, innerR * 1.52)
      sGeo.rotateX(-Math.PI / 2)
      const sMesh = new THREE.Mesh(sGeo, stripeMat)
      sMesh.position.set(i * 1.15, 0.193, 0)
      sMesh.receiveShadow = true
      islandGroup.add(sMesh)
    }

    // Infield white soccer/field markings
    const addFieldLine = (x, z, w, d) => {
      const geo = new THREE.PlaneGeometry(w, d)
      geo.rotateX(-Math.PI / 2)
      const mesh = new THREE.Mesh(geo, lineMat)
      mesh.position.set(x, 0.202, z)
      islandGroup.add(mesh)
    }
    const fW = 8.4
    const fD = 4.6
    const t = 0.075
    addFieldLine(0, -fD / 2, fW, t)
    addFieldLine(0, fD / 2, fW, t)
    addFieldLine(-fW / 2, 0, t, fD)
    addFieldLine(fW / 2, 0, t, fD)
    addFieldLine(0, 0, t, fD)
    // Penalty boxes
    addFieldLine(-fW / 2 + 0.72, -1.05, 1.44, t)
    addFieldLine(-fW / 2 + 0.72, 1.05, 1.44, t)
    addFieldLine(-fW / 2 + 1.44, 0, t, 2.1)
    addFieldLine(fW / 2 - 0.72, -1.05, 1.44, t)
    addFieldLine(fW / 2 - 0.72, 1.05, 1.44, t)
    addFieldLine(fW / 2 - 1.44, 0, t, 2.1)
    // Center circle
    const cRingGeo = new THREE.RingGeometry(0.9, 0.97, 36)
    cRingGeo.rotateX(-Math.PI / 2)
    const cRingMesh = new THREE.Mesh(cRingGeo, lineMat)
    cRingMesh.position.set(0, 0.203, 0)
    islandGroup.add(cRingMesh)

    // Start / Finish line checkered strip on front straightaway
    const finishX = 0
    for (let i = 0; i < 8; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        const sqGeo = new THREE.PlaneGeometry(0.22, (laneCount * laneWidth) / 8)
        sqGeo.rotateX(-Math.PI / 2)
        const sqMat = new THREE.MeshBasicMaterial({ color: (i + j) % 2 === 0 ? 0xffffff : 0x230f15 })
        const sq = new THREE.Mesh(sqGeo, sqMat)
        sq.position.set(
          finishX + (j - 0.5) * 0.22,
          0.208,
          innerR + (i + 0.5) * ((laneCount * laneWidth) / 8),
        )
        islandGroup.add(sq)
      }
    }

    // Finish Arch Gate (golden-amber pillars + MSU burgundy banner)
    const archGroup = new THREE.Group()
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe3b04b, roughness: 0.45, metalness: 0.15 })
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0x230f15, roughness: 0.55 })
    const archZInner = innerR - 0.28
    const archZOuter = outerR + 0.28
    const archMidZ = (archZInner + archZOuter) / 2
    const archSpan = archZOuter - archZInner

    for (const pz of [archZInner, archZOuter]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.25, 0.26), pillarMat)
      pillar.position.set(finishX, 1.32, pz)
      pillar.castShadow = true
      archGroup.add(pillar)

      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), pillarMat)
      cap.position.set(finishX, 2.52, pz)
      archGroup.add(cap)
    }
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.56, archSpan + 0.36), bannerMat)
    topBeam.position.set(finishX, 2.18, archMidZ)
    topBeam.castShadow = true
    archGroup.add(topBeam)
    const stripeTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.39, 0.1, archSpan + 0.38),
      new THREE.MeshStandardMaterial({ color: 0xc22133, roughness: 0.4 }),
    )
    stripeTrim.position.set(finishX, 1.93, archMidZ)
    archGroup.add(stripeTrim)
    const whiteTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.39, 0.06, archSpan + 0.2),
      new THREE.MeshStandardMaterial({ color: 0xfff5f7, roughness: 0.5 }),
    )
    whiteTrim.position.set(finishX, 2.42, archMidZ)
    archGroup.add(whiteTrim)
    islandGroup.add(archGroup)

    // Striped Grandstand / Bleachers on the back straightaway (-Z)
    const standGroup = new THREE.Group()
    standGroup.position.set(0, 0.18, -(outerR + 1.35))
    const benchMat = new THREE.MeshStandardMaterial({ color: 0xfbf7f6, roughness: 0.72 })
    const standBaseMat = new THREE.MeshStandardMaterial({ color: 0xd9ced0, roughness: 0.8 })
    const standBack = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.35, 1.55), standBaseMat)
    standBack.position.set(0, 0.68, -0.35)
    standBack.castShadow = true
    standBack.receiveShadow = true
    standGroup.add(standBack)

    for (let row = 0; row < 3; row += 1) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(6.42, 0.28, 0.48), benchMat)
      step.position.set(0, 0.24 + row * 0.36, 0.35 - row * 0.44)
      step.castShadow = true
      step.receiveShadow = true
      standGroup.add(step)
    }

    // Striped MSU wine-red & white canopy roof
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf5f0f0, roughness: 0.5 })
    for (const px of [-2.95, 0, 2.95]) {
      const postF = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.85, 8), postMat)
      postF.position.set(px, 1.35, 0.55)
      standGroup.add(postF)
      const postB = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.05, 8), postMat)
      postB.position.set(px, 1.45, -0.95)
      standGroup.add(postB)
    }
    const roofGroup = new THREE.Group()
    roofGroup.position.set(0, 2.38, -0.18)
    roofGroup.rotation.x = 0.16
    const stripes = 10
    const stripeW = 6.8 / stripes
    for (let i = 0; i < stripes; i += 1) {
      const sColor = i % 2 === 0 ? 0xc22133 : 0xffffff
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(stripeW + 0.01, 0.12, 2.15),
        new THREE.MeshStandardMaterial({ color: sColor, roughness: 0.62 }),
      )
      panel.position.x = -3.4 + (i + 0.5) * stripeW
      panel.castShadow = true
      roofGroup.add(panel)
    }
    standGroup.add(roofGroup)

    // Tiny cute spectators on the bleachers
    const spectators = []
    const specColors = [0xc22133, 0xf59bb4, 0x230f15, 0x3b82f6, 0xf59e0b, 0x10b981, 0xffffff, 0xe76b78]
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xfad7c2, roughness: 0.75 })
    for (let row = 0; row < 3; row += 1) {
      const count = 5
      for (let i = 0; i < count; i += 1) {
        if (Math.random() < 0.12) continue
        const sp = new THREE.Group()
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.11, 0.18, 6, 8),
          new THREE.MeshStandardMaterial({ color: specColors[(row * 5 + i) % specColors.length], roughness: 0.65 }),
        )
        body.position.y = 0.16
        body.castShadow = true
        sp.add(body)
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), skinMat)
        head.position.y = 0.41
        head.castShadow = true
        sp.add(head)
        const baseX = -2.4 + i * 1.2 + (row % 2 === 0 ? -0.18 : 0.18)
        const baseY = 0.36 + row * 0.36
        const baseZ = 0.34 - row * 0.44
        sp.position.set(baseX, baseY, baseZ)
        standGroup.add(sp)
        spectators.push({ group: sp, baseY, phase: Math.random() * Math.PI * 2 })
      }
    }
    islandGroup.add(standGroup)

    // Cute striped circular refreshment umbrella tent (front-left curve)
    const tentGroup = new THREE.Group()
    tentGroup.position.set(-5.8, 0.19, 5.5)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x8f6047, roughness: 0.85 })
    const tentPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.55, 8), poleMat)
    tentPole.position.y = 0.77
    tentPole.castShadow = true
    tentGroup.add(tentPole)
    const canopySegs = 8
    for (let i = 0; i < canopySegs; i += 1) {
      const wedge = new THREE.Mesh(
        new THREE.ConeGeometry(1.05, 0.62, 3, 1, false, (i * Math.PI * 2) / canopySegs, (Math.PI * 2) / canopySegs),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xc22133 : 0xffffff, roughness: 0.65, side: THREE.DoubleSide }),
      )
      wedge.position.y = 1.62
      wedge.castShadow = true
      tentGroup.add(wedge)
    }
    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.09, 14),
      new THREE.MeshStandardMaterial({ color: 0xfbf7f6, roughness: 0.7 }),
    )
    tableTop.position.y = 0.44
    tableTop.castShadow = true
    tentGroup.add(tableTop)
    islandGroup.add(tentGroup)

    // Cute stylized trees (green meadow + MSU sakura pink blossoms)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b5e46, roughness: 0.9 })
    const greenLeafMats = [
      new THREE.MeshStandardMaterial({ color: 0x56a844, roughness: 0.82 }),
      new THREE.MeshStandardMaterial({ color: 0x6ec354, roughness: 0.82 }),
      new THREE.MeshStandardMaterial({ color: 0x4b933b, roughness: 0.82 }),
    ]
    const pinkLeafMats = [
      new THREE.MeshStandardMaterial({ color: 0xf49bb4, roughness: 0.78 }),
      new THREE.MeshStandardMaterial({ color: 0xf9bfd0, roughness: 0.78 }),
    ]

    function addTree(x, z, scale = 1, isPink = false) {
      const tree = new THREE.Group()
      tree.position.set(x, 0.18, z)
      tree.scale.setScalar(scale)
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.65, 8), trunkMat)
      trunk.position.y = 0.32
      trunk.castShadow = true
      tree.add(trunk)

      const palette = isPink ? pinkLeafMats : greenLeafMats
      const puff1 = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), palette[0])
      puff1.position.set(0, 0.88, 0)
      puff1.castShadow = true
      tree.add(puff1)

      const puff2 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 9), palette[1 % palette.length])
      puff2.position.set(0.28, 0.76, 0.18)
      puff2.castShadow = true
      tree.add(puff2)

      const puff3 = new THREE.Mesh(new THREE.SphereGeometry(0.29, 10, 9), palette[palette.length - 1])
      puff3.position.set(-0.26, 0.78, -0.14)
      puff3.castShadow = true
      tree.add(puff3)

      islandGroup.add(tree)
    }

    const treeSpots = [
      // Back rim (flanking grandstand)
      [-6.8, -6.4, 1.05, true],
      [-4.9, -6.8, 0.85, false],
      [4.7, -6.8, 0.92, true],
      [6.9, -6.2, 1.08, false],
      // Left curve
      [-9.8, -3.5, 0.95, false],
      [-11.4, -1.3, 1.05, true],
      [-11.8, 1.2, 0.88, false],
      [-10.2, 3.6, 0.96, true],
      [-8.4, 5.8, 0.85, false],
      // Right curve
      [9.7, -3.8, 0.95, true],
      [11.3, -1.5, 1.0, false],
      [11.7, 1.1, 1.05, true],
      [10.2, 3.6, 0.9, false],
      [8.3, 5.7, 0.96, true],
      // Front rim (kept low/sparse so finish gate stays clearly visible)
      [-3.8, 6.9, 0.72, false],
      [3.9, 6.8, 0.76, true],
      [6.1, 6.6, 0.82, false],
    ]
    for (const [tx, tz, sc, pk] of treeSpots) addTree(tx, tz, sc, pk)

    // 4 Corner Stadium Floodlights
    const poleSteelMat = new THREE.MeshStandardMaterial({ color: 0x6f686b, roughness: 0.45, metalness: 0.5 })
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xfff2b8,
      emissiveIntensity: moods.day.lampGlow,
      roughness: 0.25,
    })
    const lampLights = []
    const lampCoords = [
      [-6.8, -5.6],
      [6.8, -5.6],
      [-6.8, 5.6],
      [6.8, 5.6],
    ]
    for (const [lx, lz] of lampCoords) {
      const fGroup = new THREE.Group()
      fGroup.position.set(lx, 0.18, lz)
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 3.4, 8), poleSteelMat)
      pole.position.y = 1.7
      pole.castShadow = true
      fGroup.add(pole)

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.28, 0.24), poleSteelMat)
      head.position.y = 3.45
      head.lookAt(0, 0.5, 0)
      fGroup.add(head)

      const bulb = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.18), lampBulbMat)
      bulb.position.set(0, 0, 0.13)
      head.add(bulb)

      const pLight = new THREE.PointLight(0xffe9b5, moods.day.lampLight, 22, 1.5)
      pLight.position.set(0, 3.2, 0)
      fGroup.add(pLight)
      lampLights.push(pLight)

      islandGroup.add(fGroup)
    }

    // 6 Cute Articulated Cartoon Runners (1 per lane)
    const jerseyColors = [0xc22133, 0xffffff, 0x230f15, 0xe76b78, 0xf59bb4, 0x3b6ea5]
    const hairColors = [0x2b1810, 0x1d1a1f, 0x5c3621, 0x2b1810, 0x47281a, 0x1a171c]
    const runners = []
    const clickableMeshes = []

    function createRunner(laneIdx) {
      const root = new THREE.Group()
      const torsoMat = new THREE.MeshStandardMaterial({ color: jerseyColors[laneIdx], roughness: 0.55 })
      const shortMat = new THREE.MeshStandardMaterial({ color: laneIdx === 2 ? 0xc22133 : 0x230f15, roughness: 0.65 })
      const hairMat = new THREE.MeshStandardMaterial({ color: hairColors[laneIdx], roughness: 0.78 })
      const shoeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })

      // Torso
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.24, 6, 10), torsoMat)
      body.position.y = 0.54
      body.castShadow = true
      body.userData.runnerIdx = laneIdx
      root.add(body)
      clickableMeshes.push(body)

      // Tiny white bib badge on front chest (+Z local)
      const bib = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.11, 0.03),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      )
      bib.position.set(0, 0.54, 0.145)
      root.add(bib)

      // Shorts
      const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.16, 10), shortMat)
      shorts.position.y = 0.36
      root.add(shorts)

      // Head + Hair + Headband
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), skinMat)
      head.position.y = 0.87
      head.castShadow = true
      head.userData.runnerIdx = laneIdx
      root.add(head)
      clickableMeshes.push(head)

      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.172, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat,
      )
      hair.position.set(0, 0.89, -0.02)
      hair.rotation.x = -0.22
      root.add(hair)

      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.166, 0.022, 6, 16),
        new THREE.MeshStandardMaterial({ color: laneIdx % 2 === 0 ? 0xffd1da : 0xc22133, roughness: 0.45 }),
      )
      band.position.set(0, 0.91, 0)
      band.rotation.x = Math.PI / 2 - 0.15
      root.add(band)

      // Articulated Legs
      const makeLeg = (side) => {
        const pivot = new THREE.Group()
        pivot.position.set(side * 0.075, 0.34, 0)
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.18, 4, 8), skinMat)
        leg.position.y = -0.14
        leg.castShadow = true
        pivot.add(leg)
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.15), shoeMat)
        shoe.position.set(0, -0.29, 0.03)
        pivot.add(shoe)
        root.add(pivot)
        return pivot
      }

      // Articulated Arms
      const makeArm = (side) => {
        const pivot = new THREE.Group()
        pivot.position.set(side * 0.19, 0.64, 0)
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.16, 4, 8), skinMat)
        arm.position.y = -0.12
        arm.castShadow = true
        pivot.add(arm)
        root.add(pivot)
        return pivot
      }

      // Boost halo ring (shown briefly when tapped or cheered)
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.26, 0.34, 24),
        new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, side: THREE.DoubleSide }),
      )
      halo.rotation.x = -Math.PI / 2
      halo.position.y = 0.04
      root.add(halo)

      islandGroup.add(root)
      return {
        root,
        leftLeg: makeLeg(-1),
        rightLeg: makeLeg(1),
        leftArm: makeArm(-1),
        rightArm: makeArm(1),
        halo,
        laneRadius: innerR + (laneIdx + 0.5) * laneWidth,
        t: (laneIdx / laneCount) * 0.92 + 0.04,
        baseSpeed: 0.052 + (laneIdx % 3) * 0.009 + (laneIdx === 0 ? 0.004 : 0),
        stridePhase: laneIdx * 1.1,
        boostTimer: 0,
      }
    }

    for (let i = 0; i < laneCount; i += 1) runners.push(createRunner(i))

    // Confetti particle pool for Cheer! button
    const confettiCount = 72
    const confettiColors = [0xc22133, 0xffd166, 0xf49bb4, 0xffffff, 0x56cfe1, 0x72efdd]
    const confetti = []
    const confettiGeo = new THREE.PlaneGeometry(0.18, 0.12)
    for (let i = 0; i < confettiCount; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: confettiColors[i % confettiColors.length],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      })
      const mesh = new THREE.Mesh(confettiGeo, mat)
      mesh.visible = false
      islandGroup.add(mesh)
      confetti.push({
        mesh,
        vel: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        life: 0,
        maxLife: 1.8,
      })
    }

    let cheerTimer = 0
    triggerCheerFn = () => {
      cheerTimer = 2.6
      for (const r of runners) r.boostTimer = Math.max(r.boostTimer, 2.2)
      for (const p of confetti) {
        p.mesh.visible = true
        p.mesh.position.set(
          (Math.random() - 0.5) * 3.4,
          2.6 + Math.random() * 1.2,
          archMidZ + (Math.random() - 0.5) * 2.2,
        )
        p.vel.set(
          (Math.random() - 0.5) * 3.8,
          2.4 + Math.random() * 3.2,
          (Math.random() - 0.5) * 3.8,
        )
        p.spin.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
        p.life = p.maxLife * (0.75 + Math.random() * 0.45)
        p.mesh.material.opacity = 1
      }
    }

    applyMoodFn = (nextMood) => {
      const m = moods[nextMood] || moods.day
      scene.background.setHex(m.sky)
      scene.fog.color.setHex(m.fog)
      hemi.color.setHex(m.hemiSky)
      hemi.groundColor.setHex(m.hemiGround)
      hemi.intensity = m.hemiInt
      sun.color.setHex(m.sunColor)
      sun.intensity = m.sunInt
      sun.position.set(...m.sunPos)
      ambient.intensity = m.ambientInt
      lampBulbMat.emissiveIntensity = m.lampGlow
      for (const pl of lampLights) pl.intensity = m.lampLight
      shadowDiskMat.opacity = m.shadowOpacity
    }

    zoomByFn = (factor) => {
      const offset = camera.position.clone().sub(controls.target)
      const nextLen = Math.max(controls.minDistance, Math.min(controls.maxDistance, offset.length() * factor))
      offset.setLength(nextLen)
      camera.position.copy(controls.target).add(offset)
      controls.update()
    }

    // Raycaster tap/click on runner to give turbo boost
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downX = 0
    let downY = 0
    const onPointerDown = (e) => {
      downX = e.clientX
      downY = e.clientY
    }
    const onPointerUp = (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(clickableMeshes, false)
      if (hits.length) {
        const idx = hits[0].object.userData.runnerIdx
        if (runners[idx]) {
          runners[idx].boostTimer = 2.6
          cheerCount.value += 1
          showToast(`นักวิ่งเลน ${idx + 1} เร่งสปีด!`)
        }
      }
    }
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    cleanupPointerFn = () => {
      renderer?.domElement?.removeEventListener('pointerdown', onPointerDown)
      renderer?.domElement?.removeEventListener('pointerup', onPointerUp)
    }

    // Position runners once before first frame
    const updateRunners = (dt) => {
      for (const r of runners) {
        if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt)
        const boostMult = r.boostTimer > 0 ? 1.85 : 1
        r.t = (r.t + r.baseSpeed * speedLevel.value * boostMult * dt) % 1
        const pos = pointOnStadium(r.t, halfS, r.laneRadius)
        r.root.position.set(pos.x, 0.2, pos.z)
        r.root.rotation.y = pos.angle

        r.stridePhase += dt * (11.5 * speedLevel.value * (r.boostTimer > 0 ? 1.5 : 1))
        const swing = Math.sin(r.stridePhase) * 0.68
        r.leftLeg.rotation.x = swing
        r.rightLeg.rotation.x = -swing
        r.leftArm.rotation.x = -swing * 0.85
        r.rightArm.rotation.x = swing * 0.85
        r.root.position.y = 0.2 + Math.abs(Math.sin(r.stridePhase)) * 0.08
        r.root.rotation.x = 0.08 + (r.boostTimer > 0 ? 0.1 : 0)

        r.halo.material.opacity = r.boostTimer > 0 ? 0.4 + Math.sin(r.stridePhase * 1.4) * 0.25 : 0
      }
    }
    updateRunners(0)
    renderer.render(scene, camera)

    // Resize handling
    resizeObserver = new ResizeObserver(() => {
      if (!mountEl.value || !renderer || !camera) return
      const w = Math.max(1, mountEl.value.clientWidth)
      const h = Math.max(1, mountEl.value.clientHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    })
    resizeObserver.observe(container)

    let floatClock = 0
    const animate = (now) => {
      if (disposed) return
      rafId = window.requestAnimationFrame(animate)
      if (!inView || document.hidden) {
        lastTime = now
        return
      }
      const rawDt = lastTime ? (now - lastTime) / 1000 : 0.016
      const dt = Math.min(0.05, Math.max(0, rawDt))
      lastTime = now

      controls.update()
      if (!paused.value) {
        floatClock += dt
        islandGroup.position.y = Math.sin(floatClock * 0.9) * 0.1
        updateRunners(dt)

        if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt)
        for (const sp of spectators) {
          const amp = cheerTimer > 0 ? 0.2 : 0.03
          const freq = cheerTimer > 0 ? 11 : 2.6
          sp.group.position.y = sp.baseY + Math.abs(Math.sin(floatClock * freq + sp.phase)) * amp
        }

        for (const p of confetti) {
          if (p.life <= 0) continue
          p.life -= dt
          if (p.life <= 0) {
            p.mesh.visible = false
            continue
          }
          p.vel.y -= 6.8 * dt
          p.mesh.position.addScaledVector(p.vel, dt)
          p.mesh.rotation.x += p.spin.x * dt
          p.mesh.rotation.y += p.spin.y * dt
          p.mesh.rotation.z += p.spin.z * dt
          p.mesh.material.opacity = Math.min(1, p.life / 0.5)
        }
      }
      renderer.render(scene, camera)
    }

    loadState.value = 'ready'
    rafId = window.requestAnimationFrame(animate)
  } catch (err) {
    console.warn('[diorama] WebGL unavailable, switching to universal 2.5D Canvas engine:', err)
    try {
      renderer?.dispose?.()
      renderer?.domElement?.remove?.()
      renderer = null
      initCanvas2DFallback()
    } catch (fallbackErr) {
      console.error('[diorama] Fallback init failed:', fallbackErr)
      loadState.value = 'error'
    }
  }
}

function initCanvas2DFallback() {
  if (disposed || !mountEl.value) return
  const container = mountEl.value
  const cvs = document.createElement('canvas')
  cvs.style.width = '100%'
  cvs.style.height = '100%'
  cvs.style.display = 'block'
  container.appendChild(cvs)
  fallbackCanvasEl = cvs
  const ctx = cvs.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')

  let w = 1
  let h = 1
  let dpr = 1
  const syncSize = () => {
    if (!mountEl.value) return
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    w = Math.max(1, mountEl.value.clientWidth)
    h = Math.max(1, mountEl.value.clientHeight)
    cvs.width = Math.round(w * dpr)
    cvs.height = Math.round(h * dpr)
  }
  syncSize()
  resizeObserver = new ResizeObserver(syncSize)
  resizeObserver.observe(container)

  // Isometric camera state (draggable 360° yaw + pitch + zoom)
  let yaw = 0.68
  let pitch = 0.56
  let zoomScale = 1
  let dragging = false
  let lastX = 0
  let lastY = 0
  let downX = 0
  let downY = 0

  const halfS = 4.6
  const innerR = 3.6
  const laneCount = 6
  const laneWidth = 0.36
  const outerR = innerR + laneCount * laneWidth

  const jerseyHex = ['#c22133', '#ffffff', '#230f15', '#e76b78', '#f59bb4', '#3b6ea5']
  const runners2D = Array.from({ length: laneCount }, (_, i) => ({
    idx: i,
    laneRadius: innerR + (i + 0.5) * laneWidth,
    t: (i / laneCount) * 0.92 + 0.04,
    baseSpeed: 0.052 + (i % 3) * 0.009,
    phase: i * 1.1,
    boost: 0,
    screenX: 0,
    screenY: 0,
  }))

  const trees2D = [
    [-6.8, -6.4, 1.05, true], [-4.9, -6.8, 0.85, false], [4.7, -6.8, 0.92, true], [6.9, -6.2, 1.08, false],
    [-9.8, -3.5, 0.95, false], [-11.4, -1.3, 1.05, true], [-11.8, 1.2, 0.88, false], [-10.2, 3.6, 0.96, true],
    [9.7, -3.8, 0.95, true], [11.3, -1.5, 1.0, false], [11.7, 1.1, 1.05, true], [10.2, 3.6, 0.9, false],
    [-3.8, 6.9, 0.72, false], [3.9, 6.8, 0.76, true],
  ]

  const confetti2D = []
  let cheerTimer = 0
  let floatClock = 0

  const project = (x, y, z) => {
    const cosY = Math.cos(yaw)
    const sinY = Math.sin(yaw)
    const rx = x * cosY - z * sinY
    const rz = x * sinY + z * cosY
    const unit = Math.min(w, h) * 0.036 * zoomScale
    return {
      sx: w / 2 + rx * unit,
      sy: h * 0.52 + (rz * Math.sin(pitch) - y * Math.cos(pitch)) * unit,
      depth: rz,
      unit,
    }
  }

  const traceStadium = (hs, r, yOff = 0, steps = 48) => {
    ctx.beginPath()
    for (let i = 0; i <= steps; i += 1) {
      const pos = pointOnStadium(i / steps, hs, r)
      const p = project(pos.x, yOff, pos.z)
      if (i === 0) ctx.moveTo(p.sx, p.sy)
      else ctx.lineTo(p.sx, p.sy)
    }
    ctx.closePath()
  }

  triggerCheerFn = () => {
    cheerTimer = 2.6
    for (const r of runners2D) r.boost = Math.max(r.boost, 2.2)
    for (let i = 0; i < 45; i += 1) {
      confetti2D.push({
        x: (Math.random() - 0.5) * 3.4,
        y: 2.5 + Math.random(),
        z: innerR + Math.random() * 2,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 2 + Math.random() * 2.8,
        vz: (Math.random() - 0.5) * 3.4,
        life: 1.6,
        color: ['#c22133', '#ffd166', '#f49bb4', '#ffffff', '#56cfe1'][i % 5],
      })
    }
  }
  applyMoodFn = () => {}
  zoomByFn = (factor) => {
    zoomScale = Math.max(0.65, Math.min(1.85, zoomScale / factor))
  }

  const onDown = (e) => {
    dragging = true
    lastX = downX = e.clientX
    lastY = downY = e.clientY
    cvs.setPointerCapture?.(e.pointerId)
  }
  const onMove = (e) => {
    if (!dragging) return
    const dx = e.clientX - lastX
    const dy = e.clientY - lastY
    lastX = e.clientX
    lastY = e.clientY
    yaw -= dx * 0.007
    pitch = Math.max(0.32, Math.min(1.05, pitch + dy * 0.005))
  }
  const onUp = (e) => {
    dragging = false
    if (Math.hypot(e.clientX - downX, e.clientY - downY) <= 6) {
      const rect = cvs.getBoundingClientRect()
      const cx = e.clientX - rect.left
      const cy = e.clientY - rect.top
      for (const r of runners2D) {
        if (Math.hypot(cx - r.screenX, cy - r.screenY) < 22) {
          r.boost = 2.6
          cheerCount.value += 1
          showToast(`นักวิ่งเลน ${r.idx + 1} เร่งสปีด!`)
          break
        }
      }
    }
  }
  cvs.addEventListener('pointerdown', onDown)
  cvs.addEventListener('pointermove', onMove)
  cvs.addEventListener('pointerup', onUp)
  cvs.addEventListener('pointercancel', () => { dragging = false })
  cleanupPointerFn = () => {
    cvs.removeEventListener('pointerdown', onDown)
    cvs.removeEventListener('pointermove', onMove)
    cvs.removeEventListener('pointerup', onUp)
  }

  const drawFrame = (now) => {
    if (disposed) return
    rafId = window.requestAnimationFrame(drawFrame)
    if (!inView || document.hidden) {
      lastTime = now
      return
    }
    const rawDt = lastTime ? (now - lastTime) / 1000 : 0.016
    const dt = Math.min(0.05, Math.max(0, rawDt))
    lastTime = now

    if (!paused.value) {
      floatClock += dt
      if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt)
      for (const r of runners2D) {
        if (r.boost > 0) r.boost = Math.max(0, r.boost - dt)
        const mult = r.boost > 0 ? 1.85 : 1
        r.t = (r.t + r.baseSpeed * speedLevel.value * mult * dt) % 1
        r.phase += dt * 11 * speedLevel.value * mult
      }
      for (let i = confetti2D.length - 1; i >= 0; i -= 1) {
        const p = confetti2D[i]
        p.life -= dt
        if (p.life <= 0) {
          confetti2D.splice(i, 1)
          continue
        }
        p.vy -= 6.5 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
      }
    }

    const bob = Math.sin(floatClock * 0.9) * 0.1
    ctx.save()
    ctx.scale(dpr, dpr)

    const bgHex = mood.value === 'night' ? '#1d0e15' : (mood.value === 'sunset' ? '#f1d1c4' : '#f4eaec')
    ctx.fillStyle = bgHex
    ctx.fillRect(0, 0, w, h)

    // Ground shadow
    traceStadium(5.4, 9.0, -1.8)
    ctx.fillStyle = mood.value === 'night' ? 'rgba(0,0,0,0.34)' : 'rgba(42,20,28,0.12)'
    ctx.fill()

    // Earth underside + grass island
    traceStadium(5.4, 8.4, bob - 0.55)
    ctx.fillStyle = '#b68166'
    ctx.fill()

    traceStadium(5.4, 8.4, bob)
    ctx.fillStyle = mood.value === 'night' ? '#4d8239' : '#7ac752'
    ctx.fill()

    // Track (MSU wine-red)
    traceStadium(halfS, outerR, bob + 0.05, 64)
    ctx.fillStyle = '#c22133'
    ctx.fill()

    // Lane lines
    ctx.strokeStyle = 'rgba(255,248,249,0.9)'
    ctx.lineWidth = 1.2
    for (let i = 0; i <= laneCount; i += 1) {
      traceStadium(halfS, innerR + i * laneWidth, bob + 0.06, 64)
      ctx.stroke()
    }

    // Center grass infield + white field lines
    traceStadium(halfS, innerR - 0.04, bob + 0.06, 56)
    ctx.fillStyle = mood.value === 'night' ? '#3d7430' : '#5db647'
    ctx.fill()

    const fCorners = [[-4.2, -2.3], [4.2, -2.3], [4.2, 2.3], [-4.2, 2.3]]
    ctx.beginPath()
    fCorners.forEach(([fx, fz], idx) => {
      const p = project(fx, bob + 0.07, fz)
      if (idx === 0) ctx.moveTo(p.sx, p.sy)
      else ctx.lineTo(p.sx, p.sy)
    })
    ctx.closePath()
    ctx.stroke()
    const mid1 = project(0, bob + 0.07, -2.3)
    const mid2 = project(0, bob + 0.07, 2.3)
    ctx.beginPath()
    ctx.moveTo(mid1.sx, mid1.sy)
    ctx.lineTo(mid2.sx, mid2.sy)
    ctx.stroke()

    // Finish line
    const fl1 = project(0, bob + 0.07, innerR)
    const fl2 = project(0, bob + 0.07, outerR)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.moveTo(fl1.sx, fl1.sy)
    ctx.lineTo(fl2.sx, fl2.sy)
    ctx.stroke()

    // Depth-sorted 3D items (trees, grandstand, arch, runners)
    const drawables = []

    for (const [tx, tz, sc, isPink] of trees2D) {
      const p = project(tx, bob, tz)
      drawables.push({
        depth: p.depth,
        draw: () => {
          const r = p.unit * 0.48 * sc
          ctx.fillStyle = '#8b5e46'
          ctx.fillRect(p.sx - r * 0.22, p.sy - r * 0.9, r * 0.44, r * 0.95)
          ctx.fillStyle = isPink ? '#f49bb4' : '#58a846'
          ctx.beginPath()
          ctx.arc(p.sx, p.sy - r * 1.35, r, 0, Math.PI * 2)
          ctx.arc(p.sx + r * 0.55, p.sy - r * 1.05, r * 0.68, 0, Math.PI * 2)
          ctx.arc(p.sx - r * 0.52, p.sy - r * 1.08, r * 0.64, 0, Math.PI * 2)
          ctx.fill()
        },
      })
    }

    // Grandstand
    const gsCenter = project(0, bob, -(outerR + 1.35))
    drawables.push({
      depth: gsCenter.depth,
      draw: () => {
        const g1 = project(-3.1, bob + 0.3, -(outerR + 0.9))
        const g2 = project(3.1, bob + 0.3, -(outerR + 0.9))
        const g3 = project(3.1, bob + 1.5, -(outerR + 1.9))
        const g4 = project(-3.1, bob + 1.5, -(outerR + 1.9))
        ctx.fillStyle = '#f8f3f2'
        ctx.strokeStyle = '#d8cbcd'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(g1.sx, g1.sy)
        ctx.lineTo(g2.sx, g2.sy)
        ctx.lineTo(g3.sx, g3.sy)
        ctx.lineTo(g4.sx, g4.sy)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()

        // Spectators
        for (let i = 0; i < 9; i += 1) {
          const sxWorld = -2.4 + i * 0.6
          const jump = Math.abs(Math.sin(floatClock * (cheerTimer > 0 ? 11 : 2.6) + i)) * (cheerTimer > 0 ? 0.25 : 0.04)
          const sp = project(sxWorld, bob + 0.75 + jump, -(outerR + 1.35))
          ctx.fillStyle = jerseyHex[i % jerseyHex.length]
          ctx.beginPath()
          ctx.arc(sp.sx, sp.sy, Math.max(2.5, sp.unit * 0.16), 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#fad7c2'
          ctx.beginPath()
          ctx.arc(sp.sx, sp.sy - sp.unit * 0.22, Math.max(2, sp.unit * 0.12), 0, Math.PI * 2)
          ctx.fill()
        }

        // Striped canopy
        for (let i = 0; i < 8; i += 1) {
          const xA = -3.2 + i * 0.8
          const xB = xA + 0.8
          const r1 = project(xA, bob + 2.2, -(outerR + 0.8))
          const r2 = project(xB, bob + 2.2, -(outerR + 0.8))
          const r3 = project(xB, bob + 2.4, -(outerR + 2.0))
          const r4 = project(xA, bob + 2.4, -(outerR + 2.0))
          ctx.fillStyle = i % 2 === 0 ? '#c22133' : '#ffffff'
          ctx.beginPath()
          ctx.moveTo(r1.sx, r1.sy)
          ctx.lineTo(r2.sx, r2.sy)
          ctx.lineTo(r3.sx, r3.sy)
          ctx.lineTo(r4.sx, r4.sy)
          ctx.closePath()
          ctx.fill()
        }
      },
    })

    // Finish arch
    const archC = project(0, bob, (innerR + outerR) / 2)
    drawables.push({
      depth: archC.depth + 0.15,
      draw: () => {
        const p1Base = project(0, bob + 0.1, innerR - 0.25)
        const p1Top = project(0, bob + 2.3, innerR - 0.25)
        const p2Base = project(0, bob + 0.1, outerR + 0.25)
        const p2Top = project(0, bob + 2.3, outerR + 0.25)
        ctx.strokeStyle = '#e3b04b'
        ctx.lineWidth = Math.max(3, archC.unit * 0.22)
        ctx.beginPath()
        ctx.moveTo(p1Base.sx, p1Base.sy)
        ctx.lineTo(p1Top.sx, p1Top.sy)
        ctx.moveTo(p2Base.sx, p2Base.sy)
        ctx.lineTo(p2Top.sx, p2Top.sy)
        ctx.stroke()
        ctx.strokeStyle = '#230f15'
        ctx.lineWidth = Math.max(5, archC.unit * 0.42)
        ctx.beginPath()
        ctx.moveTo(p1Top.sx, p1Top.sy)
        ctx.lineTo(p2Top.sx, p2Top.sy)
        ctx.stroke()
      },
    })

    // Runners
    for (const r of runners2D) {
      const pos = pointOnStadium(r.t, halfS, r.laneRadius)
      const bounce = Math.abs(Math.sin(r.phase)) * 0.12
      const p = project(pos.x, bob + 0.1 + bounce, pos.z)
      r.screenX = p.sx
      r.screenY = p.sy - p.unit * 0.45
      drawables.push({
        depth: p.depth,
        draw: () => {
          const u = p.unit
          if (r.boost > 0) {
            ctx.strokeStyle = '#ffd166'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.ellipse(p.sx, p.sy, u * 0.34, u * 0.18, 0, 0, Math.PI * 2)
            ctx.stroke()
          }
          // Legs
          const stride = Math.sin(r.phase) * u * 0.2
          ctx.strokeStyle = '#230f15'
          ctx.lineWidth = Math.max(2, u * 0.11)
          ctx.beginPath()
          ctx.moveTo(p.sx, p.sy - u * 0.28)
          ctx.lineTo(p.sx - stride, p.sy)
          ctx.moveTo(p.sx, p.sy - u * 0.28)
          ctx.lineTo(p.sx + stride, p.sy)
          ctx.stroke()
          // Jersey torso
          ctx.fillStyle = jerseyHex[r.idx]
          ctx.beginPath()
          ctx.arc(p.sx, p.sy - u * 0.46, Math.max(3.5, u * 0.2), 0, Math.PI * 2)
          ctx.fill()
          // Head
          ctx.fillStyle = '#fad7c2'
          ctx.beginPath()
          ctx.arc(p.sx, p.sy - u * 0.78, Math.max(3, u * 0.16), 0, Math.PI * 2)
          ctx.fill()
        },
      })
    }

    drawables.sort((a, b) => a.depth - b.depth)
    for (const d of drawables) d.draw()

    // Confetti
    for (const c of confetti2D) {
      const cp = project(c.x, bob + c.y, c.z)
      ctx.fillStyle = c.color
      ctx.fillRect(cp.sx - 3, cp.sy - 2, 6, 4)
    }

    ctx.restore()
  }

  loadState.value = 'ready'
  rafId = window.requestAnimationFrame(drawFrame)
}

onMounted(() => {
  paused.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (!('IntersectionObserver' in window)) {
    inView = true
    initScene()
    return
  }

  initObserver = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return
      initObserver?.disconnect()
      initScene()
    },
    { rootMargin: '320px 0px' },
  )
  if (sectionEl.value) initObserver.observe(sectionEl.value)

  visObserver = new IntersectionObserver(
    ([entry]) => {
      inView = entry.isIntersecting
    },
    { threshold: 0.02 },
  )
  if (sectionEl.value) visObserver.observe(sectionEl.value)
})

onBeforeUnmount(() => {
  disposed = true
  initObserver?.disconnect()
  visObserver?.disconnect()
  resizeObserver?.disconnect()
  cleanupPointerFn?.()
  if (rafId !== null) window.cancelAnimationFrame(rafId)
  if (toastTimer) window.clearTimeout(toastTimer)
  controls?.dispose()
  if (scene) {
    scene.traverse((obj) => {
      obj.geometry?.dispose?.()
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) m?.dispose?.()
      } else {
        obj.material?.dispose?.()
      }
    })
  }
  renderer?.dispose()
  renderer?.domElement?.remove()
  fallbackCanvasEl?.remove()
})
</script>

<template>
  <section id="track-playground" ref="sectionEl" class="content-band band-diorama" aria-labelledby="diorama-title">
    <div class="wrap">
      <div class="diorama-head">
        <div>
          <p class="eyebrow">RUN &amp; PLAY</p>
          <h2 id="diorama-title">วิ่งไปด้วยกัน</h2>
          <p class="diorama-sub">ลากเพื่อหมุนมุมมอง คลิกที่นักวิ่งเพื่อเร่งสปีด หรือกดปุ่มด้านล่างเพื่อส่งเสียงเชียร์</p>
        </div>
        <div v-if="cheerCount > 0" class="diorama-stat" aria-live="polite">
          <span>แรงเชียร์</span>
          <strong>{{ cheerCount }}</strong>
        </div>
      </div>
    </div>

    <div class="diorama-frame-wrap">
      <div class="diorama-stage" :class="'is-' + mood">
        <div ref="mountEl" class="diorama-canvas-wrap"></div>

        <div v-if="loadState === 'idle' || loadState === 'loading'" class="diorama-overlay" role="status">
          <span>กำลังโหลดฉาก 3 มิติ…</span>
        </div>
        <div v-else-if="loadState === 'error'" class="diorama-overlay" role="alert">
          <span>อุปกรณ์นี้ไม่รองรับการแสดงผล 3 มิติ (WebGL)</span>
        </div>

        <template v-if="loadState === 'ready'">
          <div class="diorama-hint" aria-hidden="true">
            ลากเพื่อหมุน · คลิกนักวิ่งเพื่อเร่งสปีด
          </div>

          <Transition name="diorama-toast">
            <div v-if="boostedToast" class="diorama-toast" role="status">{{ boostedToast }}</div>
          </Transition>

          <div class="diorama-zoom" aria-label="ปรับระยะซูม">
            <button type="button" aria-label="ซูมเข้า" title="ซูมเข้า" @click="zoomIn">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
            </button>
            <button type="button" aria-label="ซูมออก" title="ซูมออก" @click="zoomOut">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14" /></svg>
            </button>
          </div>

          <div class="diorama-dock" role="toolbar" aria-label="ควบคุมฉาก 3 มิติ">
            <button type="button" class="dock-btn is-primary" :aria-pressed="paused" @click="togglePause">
              <svg v-if="paused" width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.5 13 8l-8.5 5.5z" /></svg>
              <svg v-else width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3.5 3h3v10h-3zm6 0h3v10h-3z" /></svg>
              <span>{{ paused ? 'เล่น' : 'พัก' }}</span>
            </button>

            <button type="button" class="dock-btn" @click="cycleSpeed">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
              <span>ความเร็ว {{ speedLevel }}x</span>
            </button>

            <button type="button" class="dock-btn" @click="doCheer">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-5v12L3 13v-2Z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></svg>
              <span>เชียร์!</span>
            </button>

            <button type="button" class="dock-btn" @click="cycleMood">
              <svg v-if="mood === 'day'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
              <svg v-else-if="mood === 'sunset'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M12 10V2M4.9 10.9l1.4 1.4M2 18h2M20 18h2M19.1 10.9l-1.4 1.4M22 22H2M16 18a4 4 0 0 0-8 0" /></svg>
              <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></svg>
              <span>{{ moodLabels[mood] }}</span>
            </button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.band-diorama {
  background: #faf7f6;
  border-top: 1px solid #ede3e1;
}

.diorama-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  margin-bottom: 20px;
}

.diorama-sub {
  margin-top: 6px;
  color: #6b5b5e;
  font-size: 15px !important;
}

.diorama-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid #e7d8db;
  font-size: 12.5px;
  color: #6b5b5e;
}

.diorama-stat strong {
  font-size: 16px;
  font-weight: 800;
  color: #c22133;
  font-variant-numeric: tabular-nums;
}

.diorama-frame-wrap {
  width: min(1440px, calc(100% - 32px));
  margin: 0 auto;
}

.diorama-stage {
  position: relative;
  width: 100%;
  height: clamp(480px, 70vh, 740px);
  min-height: 460px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid #e6dadc;
  background: #f4eaec;
  box-shadow: 0 18px 44px rgba(35, 15, 21, 0.1);
  transition: background-color 300ms ease, border-color 300ms ease;
}

.diorama-stage.is-sunset {
  background: #f1d1c4;
}

.diorama-stage.is-night {
  background: #1d0e15;
  border-color: #3d1d29;
}

.diorama-canvas-wrap {
  position: absolute;
  inset: 0;
  cursor: grab;
  touch-action: pan-y;
}

.diorama-canvas-wrap:active {
  cursor: grabbing;
}

.diorama-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #6b5b5e;
  font-size: 14px;
  font-weight: 600;
  background: #f4eaec;
}

.diorama-hint {
  position: absolute;
  top: 14px;
  left: 14px;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.88);
  color: #3f2f32;
  font-size: 11.5px;
  font-weight: 600;
  border: 1px solid rgba(35, 15, 21, 0.08);
  backdrop-filter: blur(6px);
  pointer-events: none;
}

.diorama-toast {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 14px;
  border-radius: 999px;
  background: #230f15;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  pointer-events: none;
  box-shadow: 0 6px 18px rgba(35, 15, 21, 0.25);
}

.diorama-toast-enter-active,
.diorama-toast-leave-active {
  transition: opacity 200ms ease, transform 200ms ease;
}

.diorama-toast-enter-from,
.diorama-toast-leave-to {
  opacity: 0;
  transform: translate(-50%, -8px);
}

.diorama-zoom {
  position: absolute;
  top: 14px;
  right: 14px;
  display: grid;
  gap: 6px;
}

.diorama-zoom button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 6px;
  border: 1px solid rgba(35, 15, 21, 0.12);
  background: rgba(255, 255, 255, 0.92);
  color: #230f15;
  backdrop-filter: blur(6px);
  transition: background-color 150ms ease, color 150ms ease;
}

.diorama-zoom button:hover {
  background: #c22133;
  border-color: #c22133;
  color: #ffffff;
}

.diorama-dock {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  padding: 6px;
  max-width: calc(100% - 20px);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(35, 15, 21, 0.1);
  box-shadow: 0 10px 26px rgba(35, 15, 21, 0.16);
  backdrop-filter: blur(8px);
  overflow-x: auto;
}

.dock-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 6px 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #2d1e21;
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
  transition: background-color 160ms ease, color 160ms ease;
}

.dock-btn:hover {
  background: #f5ecee;
}

.dock-btn.is-primary {
  background: #c22133;
  color: #ffffff;
}

.dock-btn.is-primary:hover {
  background: #a4192a;
}

@media (max-width: 600px) {
  .diorama-frame-wrap {
    width: calc(100% - 20px);
  }
  .diorama-stage {
    height: 430px;
    min-height: 420px;
  }
  .diorama-hint {
    font-size: 10.5px;
    padding: 4px 10px;
  }
  .dock-btn {
    padding: 5px 11px;
    font-size: 11.5px;
  }
}
</style>
