import GUI from 'lil-gui'
import {
  AmbientLight,
  AxesHelper,
  BufferAttribute,
  BufferGeometry,
  Clock,
  GridHelper,
  LineBasicMaterial,
  LineSegments,
  LoadingManager,
  Mesh,
  MeshLambertMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  PointLightHelper,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import Stats from 'stats.js'
import * as animations from './helpers/animations'
import { toggleFullScreen } from './helpers/fullscreen'
import { resizeRendererToDisplaySize } from './helpers/responsiveness'
import './style.css'

const CANVAS_ID = 'scene'

let canvas: HTMLElement
let renderer: WebGLRenderer
let scene: Scene
let loadingManager: LoadingManager
let ambientLight: AmbientLight
let pointLight: PointLight
let camera: PerspectiveCamera
let cameraControls: OrbitControls
let axesHelper: AxesHelper
let pointLightHelper: PointLightHelper
let clock: Clock
let stats: Stats
let gui: GUI

const animation = { enabled: true, play: true }

// Cloth parameters
const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 20,
  segmentsY: 20,
}

init()
animate()

function init() {
  // ===== 🖼️ CANVAS, RENDERER, & SCENE =====
  {
    canvas = document.querySelector(`canvas#${CANVAS_ID}`)!
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFSoftShadowMap
    scene = new Scene()
  }

  // ===== 👨🏻‍💼 LOADING MANAGER =====
  {
    loadingManager = new LoadingManager()

    loadingManager.onStart = () => {
      console.log('loading started')
    }
    loadingManager.onProgress = (url, loaded, total) => {
      console.log('loading in progress:')
      console.log(`${url} -> ${loaded} / ${total}`)
    }
    loadingManager.onLoad = () => {
      console.log('loaded!')
    }
    loadingManager.onError = () => {
      console.log('❌ error while loading')
    }
  }

  // ===== 💡 LIGHTS =====
  {
    ambientLight = new AmbientLight('white', 0.4)
    pointLight = new PointLight('white', 20, 100)
    pointLight.position.set(-2, 2, 2)
    pointLight.castShadow = true
    pointLight.shadow.radius = 4
    pointLight.shadow.camera.near = 0.1
    pointLight.shadow.camera.far = 1000
    pointLight.shadow.mapSize.width = 2048
    pointLight.shadow.mapSize.height = 2048
    scene.add(ambientLight)
    scene.add(pointLight)
  }

  // ===== 📦 OBJECTS =====
  {
    const planeGeometry = new PlaneGeometry(3, 3)
    const planeMaterial = new MeshLambertMaterial({
      color: 'gray',
      emissive: 'teal',
      emissiveIntensity: 0.2,
      side: 2,
      transparent: true,
      opacity: 0.4,
    })
    const plane = new Mesh(planeGeometry, planeMaterial)
    plane.rotateX(Math.PI / 2)
    plane.receiveShadow = true

    scene.add(plane)
  }

  // ===== 🎥 CAMERA =====
  {
    camera = new PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000)
    camera.position.set(2, 2, 5)
  }

  // ===== 🕹️ CONTROLS =====
  {
    cameraControls = new OrbitControls(camera, canvas)
    cameraControls.target.set(0, 0, 0)
    cameraControls.enableDamping = true
    cameraControls.autoRotate = false
    cameraControls.update()

    // Full screen
    window.addEventListener('dblclick', (event) => {
      if (event.target === canvas) {
        toggleFullScreen(canvas)
      }
    })
  }

  // ===== 🪄 HELPERS =====
  {
    axesHelper = new AxesHelper(4)
    axesHelper.visible = false
    scene.add(axesHelper)

    pointLightHelper = new PointLightHelper(pointLight, undefined, 'orange')
    pointLightHelper.visible = false
    scene.add(pointLightHelper)

    const gridHelper = new GridHelper(20, 20, 'teal', 'darkgray')
    gridHelper.position.y = -0.01
    scene.add(gridHelper)
  }

  // ===== 📈 STATS & CLOCK =====
  {
    clock = new Clock()
    stats = new Stats()
    document.body.appendChild(stats.dom)
  }

  // ==== 🐞 DEBUG GUI ====
  {
    gui = new GUI({ title: '🐞 Debug GUI', width: 300 })

    const controlsFolder = gui.addFolder('Controls')

    const lightsFolder = gui.addFolder('Lights')
    lightsFolder.add(pointLight, 'visible').name('point light')
    lightsFolder.add(ambientLight, 'visible').name('ambient light')

    const helpersFolder = gui.addFolder('Helpers')
    helpersFolder.add(axesHelper, 'visible').name('axes')
    helpersFolder.add(pointLightHelper, 'visible').name('pointLight')

    const cameraFolder = gui.addFolder('Camera')
    cameraFolder.add(cameraControls, 'autoRotate')

    const clothFolder = gui.addFolder('Cloth')
    clothFolder.add(clothParams, 'segmentsX', 2, 50, 1).name('Segments X').onFinishChange(() => {
      if ((window as any).clothMesh) scene.remove((window as any).clothMesh)
      createCloth()
    })
    clothFolder.add(clothParams, 'segmentsY', 2, 50, 1).name('Segments Y').onFinishChange(() => {
      if ((window as any).clothMesh) scene.remove((window as any).clothMesh)
      createCloth()
    })
    clothFolder.open()

    // persist GUI state in local storage on changes
    gui.onFinishChange(() => {
      const guiState = gui.save()
      localStorage.setItem('guiState', JSON.stringify(guiState))
    })

    // load GUI state if available in local storage
    const guiState = localStorage.getItem('guiState')
    if (guiState) gui.load(JSON.parse(guiState))

    // reset GUI state button
    const resetGui = () => {
      localStorage.removeItem('guiState')
      gui.reset()
    }
    gui.add({ resetGui }, 'resetGui').name('RESET')

    gui.close()
  }

  function createCloth() {
    const { width, height, segmentsX, segmentsY } = clothParams
    const restDistanceX = width / (segmentsX - 1)
    const restDistanceY = height / (segmentsY - 1)

    // Particle class
    class Particle {
      position: Vector3
      previous: Vector3
      original: Vector3
      mass: number = 1
      pinned: boolean = false
      constructor(x: number, y: number, z: number) {
        this.position = new Vector3(x, y, z)
        this.previous = this.position.clone()
        this.original = this.position.clone()
      }
      addForce(force: Vector3) {
        if (!this.pinned) this.position.add(force)
      }
      integrate() {
        if (this.pinned) return
        const temp = this.position.clone()
        // Verlet integration
        this.position.add(this.position.clone().sub(this.previous).multiplyScalar(0.98))
        this.position.y -= 0.002 // gravity
        this.previous.copy(temp)
      }
    }

    // Create particles grid
    const particles: Particle[][] = []
    for (let y = 0; y < segmentsY; y++) {
      particles[y] = []
      for (let x = 0; x < segmentsX; x++) {
        particles[y][x] = new Particle(
          (x / (segmentsX - 1) - 0.5) * width,
          1.5,
          (y / (segmentsY - 1) - 0.5) * height
        )
      }
    }

    // Pin top corners
    particles[0][0].pinned = true
    particles[0][segmentsX - 1].pinned = true

    // Constraints
    const constraints: [Particle, Particle, number][] = []
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX; x++) {
        if (x < segmentsX - 1)
          constraints.push([particles[y][x], particles[y][x + 1], restDistanceX])
        if (y < segmentsY - 1)
          constraints.push([particles[y][x], particles[y + 1][x], restDistanceY])
      }
    }

    // Geometry for rendering
    const clothGeometry = new BufferGeometry()
    const positions = new Float32Array(segmentsX * segmentsY * 3)
    clothGeometry.setAttribute('position', new BufferAttribute(positions, 3))
    const clothMaterial = new LineBasicMaterial({ color: 0x00bfff })
    const clothMesh = new LineSegments(clothGeometry, clothMaterial)
    scene.add(clothMesh)

    function satisfyConstraints() {
      for (const [p1, p2, dist] of constraints) {
        const diff = p2.position.clone().sub(p1.position)
        const currentDist = diff.length()
        if (currentDist === 0) continue
        const correction = diff.multiplyScalar(0.5 * (1 - dist / currentDist))
        if (!p1.pinned) p1.position.add(correction)
        if (!p2.pinned) p2.position.sub(correction)
      }
    }

    function updateCloth() {
      // Integrate
      for (let y = 0; y < segmentsY; y++)
        for (let x = 0; x < segmentsX; x++)
          particles[y][x].integrate()
      // Satisfy constraints
      for (let i = 0; i < 3; i++) satisfyConstraints()
      // Update geometry
      let idx = 0
      for (let y = 0; y < segmentsY; y++) {
        for (let x = 0; x < segmentsX; x++) {
          const p = particles[y][x].position
          positions[idx++] = p.x
          positions[idx++] = p.y
          positions[idx++] = p.z
        }
      }
      clothGeometry.attributes.position.needsUpdate = true
      // Update line segments
      const lines: number[] = []
      for (let y = 0; y < segmentsY; y++) {
        for (let x = 0; x < segmentsX; x++) {
          if (x < segmentsX - 1) {
            lines.push(y * segmentsX + x, y * segmentsX + x + 1)
          }
          if (y < segmentsY - 1) {
            lines.push(y * segmentsX + x, (y + 1) * segmentsX + x)
          }
        }
      }
      clothGeometry.setIndex(lines)
    }

    // Expose updateCloth for animation loop
    ;(window as any).updateCloth = updateCloth
    // Expose mesh for removal
    ;(window as any).clothMesh = clothMesh
  }

  // Initial cloth creation
  createCloth()
}

function animate() {
  requestAnimationFrame(animate)

  stats.begin()

  if (resizeRendererToDisplaySize(renderer)) {
    const canvas = renderer.domElement
    camera.aspect = canvas.clientWidth / canvas.clientHeight
    camera.updateProjectionMatrix()
  }

  cameraControls.update()

  // Update cloth simulation if available
  if ((window as any).updateCloth) {
    (window as any).updateCloth();
  }

  renderer.render(scene, camera)
  stats.end()
}
