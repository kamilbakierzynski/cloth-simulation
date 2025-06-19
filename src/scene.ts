import {
  LoadingManager,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  PCFSoftShadowMap,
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
let loadingManager: LoadingManager;
let camera: PerspectiveCamera;
let cameraControls: OrbitControls;
let stats: Stats;

let clothSimulation: ClothSimulation;
let interactionHandler: InteractionHandler;

init();
animate();

function init(): void {
  canvas = document.querySelector(`canvas#${CANVAS_ID}`)!;
  canvas.style.cursor = 'crosshair';
  renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 1);
  scene = new Scene();

  loadingManager = new LoadingManager();
  loadingManager.onStart = () => console.log('loading started');
  loadingManager.onProgress = (url, loaded, total) => {
    console.log('loading in progress:');
    console.log(`${url} -> ${loaded} / ${total}`);
  };
  loadingManager.onLoad = () => console.log('loaded!');
  loadingManager.onError = () => console.log('❌ error while loading');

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

function animate(): void {
  requestAnimationFrame(animate);

  stats.begin();

  if (resizeRendererToDisplaySize(renderer)) {
    const canvas = renderer.domElement;
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
  }

  cameraControls.update();

  clothSimulation.update();

  renderer.render(scene, camera);
  
  stats.end();
}
