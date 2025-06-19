// Main scene setup and application entry point
import {
  LoadingManager,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  PCFSoftShadowMap,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import Stats from 'stats.js';
import { toggleFullScreen } from './helpers/fullscreen';
import { resizeRendererToDisplaySize } from './helpers/responsiveness';
import { ClothSimulation } from './cloth';
import { InteractionHandler } from './interaction';
import { GUIManager } from './gui';
import { CANVAS_ID } from './config';
import './style.css';

// Core Three.js components
let canvas: HTMLElement;
let renderer: WebGLRenderer;
let scene: Scene;
let loadingManager: LoadingManager;
let camera: PerspectiveCamera;
let cameraControls: OrbitControls;
let stats: Stats;

// Application systems
let clothSimulation: ClothSimulation;
let interactionHandler: InteractionHandler;
let guiManager: GUIManager;

// Initialize and start the application
init();
animate();

function init(): void {
  // ===== 🖼️ CANVAS, RENDERER, & SCENE =====
  canvas = document.querySelector(`canvas#${CANVAS_ID}`)!;
  canvas.style.cursor = 'crosshair';
  renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 1);
  scene = new Scene();

  // ===== 👨🏻‍💼 LOADING MANAGER =====
  loadingManager = new LoadingManager();
  loadingManager.onStart = () => console.log('loading started');
  loadingManager.onProgress = (url, loaded, total) => {
    console.log('loading in progress:');
    console.log(`${url} -> ${loaded} / ${total}`);
  };
  loadingManager.onLoad = () => console.log('loaded!');
  loadingManager.onError = () => console.log('❌ error while loading');

  // ===== 🎥 CAMERA =====
  camera = new PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
  camera.position.set(1.5, 2, 2);
  camera.lookAt(0, 8, 0);

  // ===== 🕹️ CONTROLS =====
  cameraControls = new OrbitControls(camera, canvas);
  cameraControls.target.set(0.5, 2, 0);
  cameraControls.enableDamping = true;
  cameraControls.autoRotate = false;
  cameraControls.enabled = false;
  cameraControls.update();

  // Full screen support
  window.addEventListener('dblclick', event => {
    if (event.target === canvas) {
      toggleFullScreen(canvas);
    }
  });

  // ===== 📈 STATS =====
  stats = new Stats();
  document.body.appendChild(stats.dom);

  // ===== 🏗️ APPLICATION SYSTEMS =====
  // Initialize cloth simulation
  clothSimulation = new ClothSimulation(scene);
  
  // Initialize interaction handler
  interactionHandler = new InteractionHandler(canvas, camera, clothSimulation);
  
  // Initialize GUI
  guiManager = new GUIManager(clothSimulation, interactionHandler, cameraControls);
}

function animate(): void {
  requestAnimationFrame(animate);

  stats.begin();

  // Handle responsive rendering
  if (resizeRendererToDisplaySize(renderer)) {
    const canvas = renderer.domElement;
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
  }

  // Update camera controls
  cameraControls.update();

  // Update cloth simulation
  clothSimulation.update();

  // Render the scene
  renderer.render(scene, camera);
  
  stats.end();
}
