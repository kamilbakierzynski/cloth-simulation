import {
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  PCFSoftShadowMap,
  ACESFilmicToneMapping,
  AmbientLight,
  DirectionalLight,
  SpotLight,
  PointLight,
  Color,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import Stats from 'stats.js';
import { resizeRendererToDisplaySize } from './helpers/responsiveness';
import { ClothSimulation } from './cloth';
import { InteractionHandler } from './interaction';
import { GUIManager } from './gui';
import { CANVAS_ID } from './config';
import './style.css';

let canvas: HTMLElement;
let renderer: WebGLRenderer;
let scene: Scene;
let camera: PerspectiveCamera;
let cameraControls: OrbitControls;
let stats: Stats;

let clothSimulation: ClothSimulation;
let interactionHandler: InteractionHandler;

let accentLight1: PointLight;
let accentLight2: PointLight;
let spotLight1: SpotLight;

let lastTime = 0;
const targetFPS = 60;
const targetFrameTime = 1000 / targetFPS;
let frameTimeAccumulator = 0;

init();
animate();

function init(): void {
  canvas = document.querySelector(`canvas#${CANVAS_ID}`)!;
  canvas.style.cursor = 'crosshair';
  
  renderer = new WebGLRenderer({ 
    canvas, 
    antialias: true, 
    alpha: true,
    powerPreference: "high-performance",
    logarithmicDepthBuffer: true,
    precision: "highp"
  });
  
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  
  renderer.setClearColor(0x0a0a0a, 1);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  scene = new Scene();
  
  const ambientLight = new AmbientLight(new Color(0.1, 0.15, 0.2), 0.15);
  scene.add(ambientLight);
  
  const keyLight = new DirectionalLight(new Color(1.0, 0.95, 0.8), 1.5);
  keyLight.position.set(15, 20, 10);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 4096;
  keyLight.shadow.mapSize.height = 4096;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 100;
  keyLight.shadow.camera.left = -15;
  keyLight.shadow.camera.right = 15;
  keyLight.shadow.camera.top = 15;
  keyLight.shadow.camera.bottom = -15;
  keyLight.shadow.bias = -0.0001;
  scene.add(keyLight);
  
  const fillLight = new DirectionalLight(new Color(0.7, 0.8, 1.0), 0.4);
  fillLight.position.set(-10, 8, 5);
  scene.add(fillLight);
  
  const rimLight = new DirectionalLight(new Color(1.0, 0.7, 0.4), 0.8);
  rimLight.position.set(-5, 5, -10);
  scene.add(rimLight);
  
  spotLight1 = new SpotLight(new Color(1.0, 0.3, 0.1), 2.0, 30, Math.PI / 6, 0.5, 2);
  spotLight1.position.set(8, 12, 8);
  spotLight1.target.position.set(0, 2, 0);
  spotLight1.castShadow = true;
  spotLight1.shadow.mapSize.width = 2048;
  spotLight1.shadow.mapSize.height = 2048;
  scene.add(spotLight1);
  scene.add(spotLight1.target);
  
  const spotLight2 = new SpotLight(new Color(0.2, 0.4, 1.0), 1.5, 25, Math.PI / 8, 0.3, 2);
  spotLight2.position.set(-6, 10, 6);
  spotLight2.target.position.set(0, 1, 0);
  scene.add(spotLight2);
  scene.add(spotLight2.target);
  
  accentLight1 = new PointLight(new Color(1.0, 0.1, 0.8), 1.0, 20, 2);
  accentLight1.position.set(5, 8, -3);
  scene.add(accentLight1);
  
  accentLight2 = new PointLight(new Color(0.1, 1.0, 0.3), 0.8, 15, 2);
  accentLight2.position.set(-3, 6, 4);
  scene.add(accentLight2);

  camera = new PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
  camera.position.set(1.5, 2, 2);
  camera.lookAt(0, 8, 0);

  cameraControls = new OrbitControls(camera, canvas);
  cameraControls.target.set(0.5, 2, 0);
  cameraControls.enableDamping = true;
  cameraControls.autoRotate = false;
  cameraControls.enabled = false;
  cameraControls.update();

  stats = new Stats();
  document.body.appendChild(stats.dom);

  clothSimulation = new ClothSimulation(scene);
  
  interactionHandler = new InteractionHandler(canvas, camera, clothSimulation);
  
  new GUIManager(clothSimulation, interactionHandler, cameraControls);
}

function animate(currentTime: number = 0): void {
  requestAnimationFrame(animate);

  stats.begin();

  // Calculate frame-rate independent delta time
  const deltaTime = lastTime ? currentTime - lastTime : 16.67; // Default to 60fps on first frame
  lastTime = currentTime;
  
  // Clamp deltaTime to prevent simulation instability
  const clampedDeltaTime = Math.min(deltaTime, 33.33); // Cap at 30fps minimum
  
  // Fixed timestep approach: accumulate real time and run simulation steps
  frameTimeAccumulator += clampedDeltaTime;
  
  // Run physics simulation at consistent 60fps
  let simulationSteps = 0;
  while (frameTimeAccumulator >= targetFrameTime && simulationSteps < 4) { // Max 4 steps to prevent spiral of death
    const fixedDt = targetFrameTime / 1000; // 16.67ms = 0.01667 seconds
    clothSimulation.update(fixedDt);
    frameTimeAccumulator -= targetFrameTime;
    simulationSteps++;
  }

  // Always render for smooth visuals
  if (resizeRendererToDisplaySize(renderer)) {
    const canvas = renderer.domElement;
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
  }

  cameraControls.update();
  renderer.render(scene, camera);
  
  stats.end();
}
