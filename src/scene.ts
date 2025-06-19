import GUI from 'lil-gui';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LineBasicMaterial,
  LineSegments,
  LoadingManager,
  Mesh,
  MeshBasicMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import Stats from 'stats.js';
import { toggleFullScreen } from './helpers/fullscreen';
import { resizeRendererToDisplaySize } from './helpers/responsiveness';
import './style.css';

const CANVAS_ID = 'scene';

let canvas: HTMLElement;
let renderer: WebGLRenderer;
let scene: Scene;
let loadingManager: LoadingManager;
let camera: PerspectiveCamera;
let cameraControls: OrbitControls;
let stats: Stats;
let gui: GUI;

// Cloth parameters
const clothParams = {
  width: 2,
  height: 2,
  segmentsX: 50,
  segmentsY: 50,
  breakingTension: 0.7, // Tension threshold for breaking constraints
  reinforcementStrength: 6, // How much stronger reinforced areas are
  showTensionColors: true, // Enable/disable tension-based coloring
  enableTensionBreaking: true, // Enable/disable automatic tension breaking
};

// Scissors mode
let scissorsMode = false;
let isMouseDown = false;
let mouse = { x: 0, y: 0 };
let raycaster: Raycaster;

// Ball interaction mode
let ballMode = false;
let heldBall: any = null; // Ball being held by cursor
let holdOffset = new Vector3(); // Offset from mouse to ball center

// Global function for cutting cloth
function cutClothAtMouse() {
  if ((window as any).cutClothAtMouseInternal) {
    (window as any).cutClothAtMouseInternal();
  }
}

// Global function for creating balls
function createBallAtMouse() {
  if ((window as any).createBallAtMouseInternal) {
    (window as any).createBallAtMouseInternal();
  }
}

// Global function for updating held ball position
function updateHeldBallPosition() {
  if ((window as any).updateHeldBallPositionInternal) {
    (window as any).updateHeldBallPositionInternal();
  }
}

// Global function for releasing held ball
function releaseHeldBall() {
  if ((window as any).releaseHeldBallInternal) {
    (window as any).releaseHeldBallInternal();
  }
}

// Global function for releasing held ball (alternative name for GUI)
function releaseHeldBallGlobal() {
  releaseHeldBall();
}

init();
animate();

// Expose global ball release function
(window as any).releaseHeldBallGlobal = releaseHeldBallGlobal;

function init() {
  // ===== 🖼️ CANVAS, RENDERER, & SCENE =====
  {
    canvas = document.querySelector(`canvas#${CANVAS_ID}`)!;
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 1); // Set background to black
    scene = new Scene();
  }

  // ===== 👨🏻‍💼 LOADING MANAGER =====
  {
    loadingManager = new LoadingManager();

    loadingManager.onStart = () => {
      console.log('loading started');
    };
    loadingManager.onProgress = (url, loaded, total) => {
      console.log('loading in progress:');
      console.log(`${url} -> ${loaded} / ${total}`);
    };
    loadingManager.onLoad = () => {
      console.log('loaded!');
    };
    loadingManager.onError = () => {
      console.log('❌ error while loading');
    };
  }

  // ===== 🎥 CAMERA =====
  {
    camera = new PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    camera.position.set(1.5, 2, 2);
    camera.lookAt(0, 8, 0)
  }

  // ===== 🕹️ CONTROLS =====
  {
    cameraControls = new OrbitControls(camera, canvas);
    cameraControls.target.set(0.5, 2, 0); // Center on cloth center
    cameraControls.enableDamping = true;
    cameraControls.autoRotate = false;
    cameraControls.enabled = false; // Default to disabled
    cameraControls.update();

    // Full screen
    window.addEventListener('dblclick', event => {
      if (event.target === canvas) {
        toggleFullScreen(canvas);
      }
    });

    // Mouse events for scissors functionality
    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      
      if (scissorsMode && isMouseDown) {
        cutClothAtMouse();
      } else if (ballMode && heldBall) {
        // Move held ball to follow cursor
        updateHeldBallPosition();
      }
    });

    canvas.addEventListener('mousedown', (event) => {
      if (event.button === 0) { // Left mouse button
        if (scissorsMode) {
          isMouseDown = true;
          if (cameraControls.enabled) {
            cameraControls.enabled = false; // Disable orbit controls while cutting
          }
          cutClothAtMouse();
        } else if (ballMode) {
          if (heldBall) {
            // Release the held ball
            releaseHeldBall();
          } else {
            // Create and hold a new ball
            if (cameraControls.enabled) {
              cameraControls.enabled = false; // Disable orbit controls while holding ball
            }
            createBallAtMouse();
          }
        }
      }
    });

    canvas.addEventListener('mouseup', (event) => {
      if (event.button === 0) { // Left mouse button
        isMouseDown = false;
        // Only re-enable controls if not holding a ball and controls were enabled in GUI
        if (!heldBall && !scissorsMode) {
          // Check if controls should be enabled (based on GUI setting)
          const enableControls = gui.controllers.find(c => c.property === 'enabled' && c.object === cameraControls);
          if (enableControls && enableControls.getValue()) {
            cameraControls.enabled = true;
          }
        }
      }
    });

    canvas.addEventListener('mouseleave', () => {
      isMouseDown = false;
      // Only re-enable controls if not holding a ball and controls were enabled in GUI
      if (!heldBall && !scissorsMode) {
        // Check if controls should be enabled (based on GUI setting)
        const enableControls = gui.controllers.find(c => c.property === 'enabled' && c.object === cameraControls);
        if (enableControls && enableControls.getValue()) {
          cameraControls.enabled = true;
        }
      }
    });
  }

  // ===== 🪄 HELPERS =====
  {
    // Initialize raycaster for scissors functionality
    raycaster = new Raycaster();
  }

  // ===== 📈 STATS & CLOCK =====
  {
    stats = new Stats();
    document.body.appendChild(stats.dom);
  }

  // ==== 🐞 DEBUG GUI ====
  {
    gui = new GUI({ title: '🐞 Debug GUI', width: 300 });

    const cameraFolder = gui.addFolder('Camera');
    cameraFolder.add(cameraControls, 'enabled').name('Enable Controls');
    cameraFolder.add(cameraControls, 'autoRotate');

    const clothFolder = gui.addFolder('Cloth');
    clothFolder
      .add(clothParams, 'segmentsX', 2, 100, 1)
      .name('Segments X')
      .onFinishChange(() => {
        if ((window as any).clothMesh) scene.remove((window as any).clothMesh);
        createCloth();
      });
    clothFolder
      .add(clothParams, 'segmentsY', 2, 100, 1)
      .name('Segments Y')
      .onFinishChange(() => {
        if ((window as any).clothMesh) scene.remove((window as any).clothMesh);
        createCloth();
      });
    clothFolder
      .add(clothParams, 'breakingTension', 0.1, 1.0, 0.01)
      .name('Breaking Tension')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    clothFolder
      .add(clothParams, 'reinforcementStrength', 1.0, 10.0, 0.1)
      .name('Seam Strength')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    clothFolder
      .add(clothParams, 'showTensionColors')
      .name('Show Tension Colors')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    clothFolder
      .add(clothParams, 'enableTensionBreaking')
      .name('Enable Tension Breaking')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    clothFolder.open();

    const interactionFolder = gui.addFolder('Interaction');
    interactionFolder.add({ scissorsMode }, 'scissorsMode').name('Scissors Mode').onChange((value: boolean) => {
      scissorsMode = value;
      if (value) ballMode = false; // Disable ball mode when scissors is enabled
      // Change cursor when scissors mode is active
      canvas.style.cursor = value ? 'crosshair' : 'default';
    });
    interactionFolder.add({ ballMode }, 'ballMode').name('Ball Mode').onChange((value: boolean) => {
      ballMode = value;
      if (value) {
        scissorsMode = false; // Disable scissors mode when ball is enabled
        // Change cursor when ball mode is active
        canvas.style.cursor = 'pointer';
      } else {
        // Release any held ball when ball mode is disabled
        if ((window as any).releaseHeldBallGlobal) {
          (window as any).releaseHeldBallGlobal();
        }
        canvas.style.cursor = 'default';
        // Check if controls should be enabled (based on GUI setting)
        const enableControls = gui.controllers.find(c => c.property === 'enabled' && c.object === cameraControls);
        if (enableControls && enableControls.getValue()) {
          cameraControls.enabled = true;
        }
      }
    });
    
    // Clear balls button
    const clearBalls = () => {
      if ((window as any).clearBallsInternal) {
        (window as any).clearBallsInternal();
      }
    };
    interactionFolder.add({ clearBalls }, 'clearBalls').name('Clear Balls');
    
    interactionFolder.open();

    // persist GUI state in local storage on changes
    gui.onFinishChange(() => {
      const guiState = gui.save();
      localStorage.setItem('guiState', JSON.stringify(guiState));
    });

    // load GUI state if available in local storage
    const guiState = localStorage.getItem('guiState');
    if (guiState) gui.load(JSON.parse(guiState));

    // reset GUI state button
    const resetGui = () => {
      localStorage.removeItem('guiState');
      gui.reset();
    };
    gui.add({ resetGui }, 'resetGui').name('RESET');

    // reset cloth button
    const resetCloth = () => {
      if ((window as any).clothMesh) scene.remove((window as any).clothMesh);
      createCloth();
    };
    gui.add({ resetCloth }, 'resetCloth').name('RESET CLOTH');

    gui.close();
  }

  function createCloth() {
    const { width, height, segmentsX, segmentsY } = clothParams;
    const restDistanceX = width / (segmentsX - 1);
    const restDistanceY = height / (segmentsY - 1);

    // Particle class
    class Particle {
      position: Vector3;
      previous: Vector3;
      original: Vector3;
      mass: number = 1;
      pinned: boolean = false;
      constructor(x: number, y: number, z: number) {
        this.position = new Vector3(x, y, z);
        this.previous = this.position.clone();
        this.original = this.position.clone();
      }
      addForce(force: Vector3) {
        if (!this.pinned) this.position.add(force);
      }
      integrate() {
        if (this.pinned) return;
        const temp = this.position.clone();
        // Verlet integration with increased damping for more tension
        this.position.add(this.position.clone().sub(this.previous).multiplyScalar(0.995));
        this.position.y -= 0.0005; // reduced gravity for less sagging
        this.previous.copy(temp);
      }
    }

    // Create particles grid
    const particles: Particle[][] = [];
    for (let y = 0; y < segmentsY; y++) {
      particles[y] = [];
      for (let x = 0; x < segmentsX; x++) {
        particles[y][x] = new Particle(
          (x / (segmentsX - 1) - 0.5) * width,
          3.0,
          (y / (segmentsY - 1) - 0.5) * height
        );
      }
    }

    // Pin all top row points
    for (let x = 0; x < segmentsX; x++) {
      particles[0][x].pinned = true;
    }

    // Constraints with active state for cutting
    interface Constraint {
      p1: Particle;
      p2: Particle;
      restDistance: number;
      active: boolean;
      tension: number;
      reinforced: boolean; // For stronger seams/hems
    }

    const constraints: Constraint[] = [];
    for (let y = 0; y < segmentsY; y++) {
      for (let x = 0; x < segmentsX; x++) {
        if (x < segmentsX - 1) {
          // Reinforce the top edge (like a hem or seam)
          const isTopEdge = y === 0;
          constraints.push({ 
            p1: particles[y][x], 
            p2: particles[y][x + 1], 
            restDistance: restDistanceX, 
            active: true,
            tension: 0,
            reinforced: isTopEdge
          });
        }
        if (y < segmentsY - 1) {
          // Reinforce connections from top row (like stitching)
          const isFromTopRow = y === 0;
          constraints.push({ 
            p1: particles[y][x], 
            p2: particles[y + 1][x], 
            restDistance: restDistanceY, 
            active: true,
            tension: 0,
            reinforced: isFromTopRow
          });
        }
      }
    }

    // Geometry for rendering
    const clothGeometry = new BufferGeometry();
    const clothMaterial = new LineBasicMaterial({ vertexColors: true });
    const clothMesh = new LineSegments(clothGeometry, clothMaterial);
    scene.add(clothMesh);

    // Ball physics system
    interface Ball {
      position: Vector3;
      velocity: Vector3;
      radius: number;
      mesh: Mesh;
    }

    const balls: Ball[] = [];

    function createBall(position: Vector3): Ball {
      const ball: Ball = {
        position: position.clone(),
        velocity: new Vector3(0, 0, 0),
        radius: 0.1,
        mesh: new Mesh(
          new SphereGeometry(0.1, 16, 16),
          new MeshBasicMaterial({ color: 0xff4444 })
        )
      };
      ball.mesh.position.copy(position);
      scene.add(ball.mesh);
      balls.push(ball);
      return ball;
    }

    function updateBalls() {
      for (const ball of balls) {
        // Skip physics for held ball
        if (ball === heldBall) continue;
        
        // Apply gravity
        ball.velocity.y -= 0.001;
        
        // Update position
        ball.position.add(ball.velocity);
        ball.mesh.position.copy(ball.position);
        
        // Ground collision (simple)
        if (ball.position.y < 0.5) {
          ball.position.y = 0.5;
          ball.velocity.y *= -0.8; // Bounce with energy loss
        }
        
        // Check collision with cloth particles
        for (let y = 0; y < segmentsY; y++) {
          for (let x = 0; x < segmentsX; x++) {
            const particle = particles[y][x];
            const distance = ball.position.distanceTo(particle.position);
            
            if (distance < ball.radius + 0.02) { // 0.02 is particle "radius"
              // Calculate collision response
              const collisionNormal = particle.position.clone().sub(ball.position).normalize();
              const separation = ball.radius + 0.02 - distance;
              
              // Separate ball and particle
              ball.position.sub(collisionNormal.clone().multiplyScalar(separation * 0.5));
              if (!particle.pinned) {
                particle.position.add(collisionNormal.clone().multiplyScalar(separation * 0.5));
                
                // Apply impulse to particle
                const impulse = ball.velocity.clone().multiplyScalar(0.1);
                particle.addForce(impulse);
              }
              
              // Reflect ball velocity
              ball.velocity.reflect(collisionNormal).multiplyScalar(0.8);
              ball.mesh.position.copy(ball.position);
            }
          }
        }
      }
      
      // Update held ball collision with cloth (but no physics)
      if (heldBall) {
        for (let y = 0; y < segmentsY; y++) {
          for (let x = 0; x < segmentsX; x++) {
            const particle = particles[y][x];
            const distance = heldBall.position.distanceTo(particle.position);
            
            if (distance < heldBall.radius + 0.02) {
              // Only push particles away from held ball
              const collisionNormal = particle.position.clone().sub(heldBall.position).normalize();
              const separation = heldBall.radius + 0.02 - distance;
              
              if (!particle.pinned) {
                particle.position.add(collisionNormal.clone().multiplyScalar(separation));
                // Apply small force to make it more interactive
                const force = collisionNormal.clone().multiplyScalar(0.01);
                particle.addForce(force);
              }
            }
          }
        }
      }
    }

    function satisfyConstraints() {
      for (const constraint of constraints) {
        if (!constraint.active) continue;
        const { p1, p2, restDistance } = constraint;
        const diff = p2.position.clone().sub(p1.position);
        const currentDist = diff.length();
        if (currentDist === 0) continue;
        
        // Calculate tension (how much the constraint is stretched)
        constraint.tension = Math.abs(currentDist - restDistance) / restDistance;
        
        // Break constraint if tension is too high (red zone)
        // Only break if tension breaking is enabled
        if (clothParams.enableTensionBreaking) {
          // Reinforced constraints (seams/hems) are much stronger
          const breakingTension = constraint.reinforced 
            ? clothParams.breakingTension * clothParams.reinforcementStrength 
            : clothParams.breakingTension;
            
          if (constraint.tension > breakingTension) {
            constraint.active = false;
            continue; // Skip applying forces to broken constraint
          }
        }
        
        // Increased correction factor for more tension
        const correction = diff.multiplyScalar(0.8 * (1 - restDistance / currentDist));
        if (!p1.pinned) p1.position.add(correction);
        if (!p2.pinned) p2.position.sub(correction);
      }
    }

    function updateCloth() {
      // Integrate
      for (let y = 0; y < segmentsY; y++)
        for (let x = 0; x < segmentsX; x++) particles[y][x].integrate();
      // Satisfy constraints with more iterations for better stability
      for (let i = 0; i < 5; i++) satisfyConstraints();
      // Update balls
      updateBalls();
      
      // Helper function to get color based on tension
      function getTensionColor(tension: number, isReinforced: boolean): Color {
        // If tension colors are disabled, use a neutral white/gray color
        if (!clothParams.showTensionColors) {
          return isReinforced ? new Color(0.9, 0.9, 1.0) : new Color(0.8, 0.8, 0.8);
        }
        
        // Clamp tension to reasonable range (0 to 0.5 for visualization)
        const normalizedTension = Math.min(tension, 0.5) / 0.5;
        
        let color: Color;
        if (normalizedTension < 0.5) {
          // Green to Yellow (low to medium tension)
          color = new Color(normalizedTension * 2, 1, 0);
        } else {
          // Yellow to Red (medium to high tension)
          color = new Color(1, 2 - normalizedTension * 2, 0);
        }
        
        // Make reinforced constraints slightly brighter/more saturated
        if (isReinforced) {
          color.multiplyScalar(1.2); // Increase brightness
          color.r = Math.min(color.r, 1); // Clamp to valid range
          color.g = Math.min(color.g, 1);
          color.b = Math.min(color.b, 1);
        }
        
        return color;
      }
      
      // Create line geometry with colors
      const linePositions: number[] = [];
      const lineColors: number[] = [];
      
      for (const constraint of constraints) {
        if (!constraint.active) continue;
        
        const color = getTensionColor(constraint.tension, constraint.reinforced);
        
        // Add line segment positions
        linePositions.push(
          constraint.p1.position.x, constraint.p1.position.y, constraint.p1.position.z,
          constraint.p2.position.x, constraint.p2.position.y, constraint.p2.position.z
        );
        
        // Add colors for both vertices (same color for the line)
        lineColors.push(
          color.r, color.g, color.b,
          color.r, color.g, color.b
        );
      }
      
      // Update geometry
      clothGeometry.setAttribute('position', new BufferAttribute(new Float32Array(linePositions), 3));
      clothGeometry.setAttribute('color', new BufferAttribute(new Float32Array(lineColors), 3));
      clothGeometry.setIndex(null); // Remove index to use direct vertex pairs
    }

    // Cutting function
    function cutClothAtMouseInternal() {
      const mouseVector = new Vector2(mouse.x, mouse.y);
      raycaster.setFromCamera(mouseVector, camera);
      
      // Check each active constraint for intersection with mouse ray
      const cutDistance = 0.01; // Very small distance - only cuts at mouse tip
      
      for (const constraint of constraints) {
        if (!constraint.active) continue;
        
        // Get world positions of constraint endpoints
        const p1World = constraint.p1.position;
        const p2World = constraint.p2.position;
        
        // Project both points to screen space to check if mouse is near the line
        const p1Screen = p1World.clone().project(camera);
        const p2Screen = p2World.clone().project(camera);
        
        // Convert to screen coordinates (same space as mouse)
        const mousePoint = new Vector2(mouse.x, mouse.y);
        const line1 = new Vector2(p1Screen.x, p1Screen.y);
        const line2 = new Vector2(p2Screen.x, p2Screen.y);
        
        // Calculate distance from mouse to line segment in screen space
        const lineDir = line2.clone().sub(line1);
        const lineLength = lineDir.length();
        
        if (lineLength === 0) continue;
        
        const t = Math.max(0, Math.min(1, mousePoint.clone().sub(line1).dot(lineDir) / (lineLength * lineLength)));
        const closestPoint = line1.clone().add(lineDir.multiplyScalar(t));
        const distance = mousePoint.distanceTo(closestPoint);
        
        // Cut if mouse is close enough to the line segment
        if (distance < cutDistance) {
          constraint.active = false;
        }
      }
    }

    // Ball creation function
    function createBallAtMouseInternal() {
      const mouseVector = new Vector2(mouse.x, mouse.y);
      raycaster.setFromCamera(mouseVector, camera);
      
      // Create ball at a position in front of the camera
      const cameraDirection = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const ballPosition = camera.position.clone().add(cameraDirection.multiplyScalar(2));
      
      const ball = createBall(ballPosition);
      
      // Hold the ball immediately after creation
      heldBall = ball;
      holdOffset.set(0, 0, 0); // No offset needed for new balls
      
      // Set ball color to indicate it's being held
      (ball.mesh.material as MeshBasicMaterial).color.setHex(0x44ff44); // Green when held
    }
    
    // Update held ball position to follow mouse
    function updateHeldBallPositionInternal() {
      if (!heldBall) return;
      
      const mouseVector = new Vector2(mouse.x, mouse.y);
      raycaster.setFromCamera(mouseVector, camera);
      
      // Project mouse position to 3D space at a fixed distance from camera
      const cameraDirection = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const newPosition = camera.position.clone().add(cameraDirection.multiplyScalar(2));
      
      // Add mouse offset
      const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      
      newPosition.add(right.multiplyScalar(mouse.x * 2));
      newPosition.add(up.multiplyScalar(mouse.y * 2));
      
      heldBall.position.copy(newPosition);
      heldBall.mesh.position.copy(newPosition);
      
      // Reset velocity while holding
      heldBall.velocity.set(0, 0, 0);
    }
    
    // Release held ball
    function releaseHeldBallInternal() {
      if (!heldBall) return;
      
      // Change color back to normal
      (heldBall.mesh.material as MeshBasicMaterial).color.setHex(0xff4444); // Red when released
      
      // Give ball some initial velocity based on camera direction
      const cameraDirection = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      heldBall.velocity.copy(cameraDirection.multiplyScalar(0.05));
      
      heldBall = null;
      
      // Check if controls should be enabled (based on GUI setting)
      const enableControls = gui.controllers.find(c => c.property === 'enabled' && c.object === cameraControls);
      if (enableControls && enableControls.getValue()) {
        cameraControls.enabled = true;
      }
    }

    // Clear balls function
    function clearBallsInternal() {
      for (const ball of balls) {
        scene.remove(ball.mesh);
      }
      balls.length = 0; // Clear the array
    }

    // Expose functions and variables for animation loop and GUI
    (window as any).updateCloth = updateCloth;
    (window as any).clothMesh = clothMesh;
    (window as any).cutClothAtMouseInternal = cutClothAtMouseInternal;
    (window as any).createBallAtMouseInternal = createBallAtMouseInternal;
    (window as any).updateHeldBallPositionInternal = updateHeldBallPositionInternal;
    (window as any).releaseHeldBallInternal = releaseHeldBallInternal;
    (window as any).clearBallsInternal = clearBallsInternal;
  }

  // Initial cloth creation
  createCloth();
}

function animate() {
  requestAnimationFrame(animate);

  stats.begin();

  if (resizeRendererToDisplaySize(renderer)) {
    const canvas = renderer.domElement;
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
  }

  cameraControls.update();

  // Update cloth simulation if available
  if ((window as any).updateCloth) {
    (window as any).updateCloth();
  }

  renderer.render(scene, camera);
  stats.end();
}
