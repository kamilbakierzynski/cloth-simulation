import GUI from 'lil-gui';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  LineBasicMaterial,
  LineSegments,
  LoadingManager,
  Mesh,
  MeshBasicMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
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
  showTensionColors: false, // Enable/disable tension-based coloring
  enableTensionBreaking: true, // Enable/disable automatic tension breaking
  ballImpactStrength: 1.2, // Increased from 0.8 for stronger impact
  ballBreakThreshold: 0.1, // Reduced from 0.15 to break easier
  enableBallColorChange: false, // Enable/disable ball color change on collision
  holeCreationRadius: 0.15, // Radius for hole creation (smaller = more precise holes)
  // Wind simulation parameters
  enableWind: true, // Enable/disable wind simulation
  windStrength: 0.2, // Base wind strength
  windDirectionX: 0.0, // Wind direction X component
  windDirectionZ: 0.2, // Wind direction Z component
  windVariability: 0.1, // How much the wind varies (0 = constant, 1 = very variable)
  windGusts: true, // Enable/disable wind gusts
  // Ground collision parameters
  enableGroundCollision: true, // Enable/disable ground collision
  groundHeight: 0.4, // Height of the ground plane
  groundBounce: 0.1, // Bounce factor when hitting ground (0 = no bounce, 1 = perfect bounce)
  groundFriction: 0.4, // Friction factor for horizontal movement on ground
};

// Scissors mode
let scissorsMode = true;
let isMouseDown = false;
let mouse = { x: 0, y: 0 };
let raycaster: Raycaster;

// Ball interaction mode
let ballMode = false;

// Global ball management
interface Ball {
  position: Vector3;
  velocity: Vector3;
  radius: number;
  mesh: Mesh;
  hasHitCloth: boolean; // Track if ball has already created a hole
  lastCollisionFrame: number; // Track when last collision occurred
}

const balls: Ball[] = [];
const maxBalls = 10; // Maximum number of balls allowed at once
let currentFrame = 0; // Global frame counter for collision tracking

// Wind simulation variables
let windTime = 0; // Time accumulator for wind patterns
let windPhase = 'calm'; // Current wind phase: 'calm', 'building', 'gust', 'dying'
let windPhaseTimer = 0; // Timer for current wind phase
let currentWindMultiplier = 0; // Current wind strength multiplier

// Global ground plane management
let groundPlane: Mesh | null = null;

function createGroundPlane() {
  // Remove existing ground plane if it exists
  if (groundPlane) {
    scene.remove(groundPlane);
  }
  
  const groundGeometry = new PlaneGeometry(8, 8);
  const groundMaterial = new MeshBasicMaterial({ 
    color: 0x444444, 
    transparent: true, 
    opacity: 0.3,
    side: DoubleSide
  });
  groundPlane = new Mesh(groundGeometry, groundMaterial);
  groundPlane.rotation.x = -Math.PI / 2; // Rotate to be horizontal
  groundPlane.position.y = clothParams.groundHeight;
  groundPlane.name = 'groundPlane';
  scene.add(groundPlane);
  
  return groundPlane;
}

function updateGroundPlane() {
  if (groundPlane) {
    groundPlane.position.y = clothParams.groundHeight;
    groundPlane.visible = clothParams.enableGroundCollision;
  }
}
function createBall(position: Vector3): Ball {
  const ball: Ball = {
    position: position.clone(),
    velocity: new Vector3(0, 0, 0),
    radius: 0.08,
    mesh: new Mesh(
      new SphereGeometry(0.08, 16, 16),
      new MeshBasicMaterial({ color: 0xff4444 })
    ),
    hasHitCloth: false,
    lastCollisionFrame: -1
  };
  ball.mesh.position.copy(position);
  scene.add(ball.mesh);
  
  // Add new ball to the queue
  balls.push(ball);
  
  // Remove oldest balls if we exceed the limit (FIFO queue)
  while (balls.length > maxBalls) {
    const oldestBall = balls.shift(); // Remove from front of array (oldest)
    if (oldestBall) {
      scene.remove(oldestBall.mesh);
    }
  }
  
  return ball;
}

function clearBallsInternal() {
  for (const ball of balls) {
    scene.remove(ball.mesh);
  }
  balls.length = 0; // Clear the array
}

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

init();
animate();

function init() {
  // ===== 🖼️ CANVAS, RENDERER, & SCENE =====
  {
    canvas = document.querySelector(`canvas#${CANVAS_ID}`)!;
    canvas.style.cursor = 'crosshair';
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
          // Fire a projectile towards the clicked position on cloth
          createBallAtMouse();
        }
      }
    });

    canvas.addEventListener('mouseup', (event) => {
      if (event.button === 0) { // Left mouse button
        isMouseDown = false;
        // Re-enable controls if not in scissors mode
        if (!scissorsMode) {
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
      // Re-enable controls if not in scissors mode
      if (!scissorsMode) {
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
    clothFolder
      .add(clothParams, 'ballImpactStrength', 0.1, 2.0, 0.1)
      .name('Ball Impact Strength')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    clothFolder
      .add(clothParams, 'ballBreakThreshold', 0.05, 0.5, 0.01)
      .name('Ball Break Threshold')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    clothFolder
      .add(clothParams, 'enableBallColorChange')
      .name('Ball Color Change on Hit')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    clothFolder
      .add(clothParams, 'holeCreationRadius', 0.05, 0.3, 0.01)
      .name('Hole Creation Radius')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    
    // Wind simulation controls
    const windFolder = clothFolder.addFolder('Wind Simulation');
    windFolder
      .add(clothParams, 'enableWind')
      .name('Enable Wind')
      .onChange(() => {
        // Reset wind state when toggling
        windTime = 0;
        windPhase = 'calm';
        windPhaseTimer = 0;
        currentWindMultiplier = 0;
      });
    windFolder
      .add(clothParams, 'windStrength', 0.0, 2.0, 0.1)
      .name('Wind Strength')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    windFolder
      .add(clothParams, 'windDirectionX', -1.0, 1.0, 0.1)
      .name('Wind Direction X')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    windFolder
      .add(clothParams, 'windDirectionZ', -1.0, 1.0, 0.1)
      .name('Wind Direction Z')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    windFolder
      .add(clothParams, 'windVariability', 0.0, 1.0, 0.1)
      .name('Wind Variability')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    windFolder
      .add(clothParams, 'windGusts')
      .name('Enable Wind Gusts')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    
    // Ground collision controls
    const groundFolder = clothFolder.addFolder('Ground Collision');
    groundFolder
      .add(clothParams, 'enableGroundCollision')
      .name('Enable Ground Collision')
      .onChange(() => {
        updateGroundPlane();
      });
    groundFolder
      .add(clothParams, 'groundHeight', -2.0, 2.0, 0.1)
      .name('Ground Height')
      .onChange(() => {
        updateGroundPlane();
      });
    groundFolder
      .add(clothParams, 'groundBounce', 0.0, 1.0, 0.01)
      .name('Ground Bounce')
      .onChange(() => {
        // No need to recreate cloth, this affects runtime behavior
      });
    groundFolder
      .add(clothParams, 'groundFriction', 0.0, 1.0, 0.01)
      .name('Ground Friction')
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
        canvas.style.cursor = 'crosshair';
      } else {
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

    // Keep GUI open by default (remove gui.close())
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
        if (!this.pinned) {
          this.position.add(force);
          // Add momentum to previous position for more realistic physics
          this.previous.sub(force.clone().multiplyScalar(0.1));
        }
      }
      integrate() {
        if (this.pinned) return;
        const temp = this.position.clone();
        // Verlet integration with increased damping for more tension
        this.position.add(this.position.clone().sub(this.previous).multiplyScalar(0.995));
        this.position.y -= 0.0005; // reduced gravity for less sagging
        this.previous.copy(temp);
        
        // Ground collision
        if (clothParams.enableGroundCollision && this.position.y < clothParams.groundHeight) {
          // Calculate velocity from Verlet integration
          const velocity = this.position.clone().sub(this.previous);
          
          // Position correction - place particle on ground
          this.position.y = clothParams.groundHeight;
          
          // Apply bounce to vertical velocity
          velocity.y *= -clothParams.groundBounce;
          
          // Apply friction to horizontal velocities
          velocity.x *= clothParams.groundFriction;
          velocity.z *= clothParams.groundFriction;
          
          // Update previous position based on modified velocity
          this.previous.copy(this.position.clone().sub(velocity));
        }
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

    // Create ground plane
    createGroundPlane();

    function updateBalls() {
      currentFrame++; // Increment frame counter
      
      for (const ball of balls) {
        // Store previous position for swept collision detection
        const prevPosition = ball.position.clone();
        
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
        
        // Advanced collision detection with cloth particles
        let hasCollided = false;
        const ballMovement = ball.position.clone().sub(prevPosition);
        const movementLength = ballMovement.length();
        
        // Skip collision detection if ball has recently collided (prevent multiple holes)
        const frameCooldown = 10; // Frames to wait before allowing another hole-creating collision
        const canCreateHole = !ball.hasHitCloth || (currentFrame - ball.lastCollisionFrame) > frameCooldown;
        
        if (movementLength > 0) {
          // Swept sphere collision detection
          let closestCollisionDistance = Infinity;
          let closestCollisionParticle: any = null;
          let closestCollisionData: any = null;
          
          // First pass: find the closest collision
          for (let y = 0; y < segmentsY && !hasCollided; y++) {
            for (let x = 0; x < segmentsX && !hasCollided; x++) {
              const particle = particles[y][x];
              
              // Calculate collision using swept sphere method
              const particleToStart = prevPosition.clone().sub(particle.position);
              const a = ballMovement.dot(ballMovement);
              const b = 2 * ballMovement.dot(particleToStart);
              const c = particleToStart.dot(particleToStart) - Math.pow(ball.radius + 0.05, 2);
              
              const discriminant = b * b - 4 * a * c;
              
              if (discriminant >= 0 && a !== 0) {
                const t1 = (-b - Math.sqrt(discriminant)) / (2 * a);
                const t2 = (-b + Math.sqrt(discriminant)) / (2 * a);
                
                // Check if collision occurs within this frame's movement
                const t = Math.min(t1, t2);
                if (t >= 0 && t <= 1) {
                  const collisionDistance = t * movementLength;
                  if (collisionDistance < closestCollisionDistance) {
                    closestCollisionDistance = collisionDistance;
                    closestCollisionParticle = particle;
                    closestCollisionData = {
                      t, x, y, ballMovement: ballMovement.clone(), 
                      prevPosition: prevPosition.clone()
                    };
                  }
                }
              }
            }
          }
          
          // Process only the closest collision
          if (closestCollisionParticle && closestCollisionData) {
            const { t, x, y, ballMovement: origBallMovement, prevPosition: origPrevPos } = closestCollisionData;
            const particle = closestCollisionParticle;
            
            // Collision detected - calculate exact collision point
            const collisionPoint = origPrevPos.clone().add(origBallMovement.clone().multiplyScalar(t));
            const collisionNormal = collisionPoint.clone().sub(particle.position).normalize();
            
            // Calculate impact force
            const impactForce = ball.velocity.length();
            
            // Position ball at collision point with separation
            const separation = ball.radius + 0.05;
            ball.position.copy(particle.position.clone().add(collisionNormal.multiplyScalar(separation)));
            
            if (!particle.pinned) {
              // Apply stronger impulse for more dramatic effect
              const impulse = ball.velocity.clone().multiplyScalar(clothParams.ballImpactStrength);
              particle.addForce(impulse);
              
              // Enhanced area-of-effect impact (only for visual effect, not constraint breaking)
              const forceRadius = 0.4;
              const maxNeighbors = 3;
              
              for (let ny = Math.max(0, y - maxNeighbors); ny < Math.min(segmentsY, y + maxNeighbors + 1); ny++) {
                for (let nx = Math.max(0, x - maxNeighbors); nx < Math.min(segmentsX, x + maxNeighbors + 1); nx++) {
                  if (ny === y && nx === x) continue;
                  
                  const nearbyParticle = particles[ny][nx];
                  if (nearbyParticle.pinned) continue;
                  
                  const nearbyDistance = particle.position.distanceTo(nearbyParticle.position);
                  if (nearbyDistance < forceRadius) {
                    const falloff = Math.pow(1 - (nearbyDistance / forceRadius), 2);
                    const nearbyImpulse = impulse.clone().multiplyScalar(falloff * 0.4);
                    nearbyParticle.addForce(nearbyImpulse);
                  }
                }
              }
              
              // Enhanced constraint breaking - only if ball can create holes and impact is strong enough
              if (canCreateHole && impactForce > clothParams.ballBreakThreshold) {
                ball.hasHitCloth = true;
                ball.lastCollisionFrame = currentFrame;
                
                // More controlled constraint breaking - smaller radius for more precise holes
                const breakRadius = clothParams.holeCreationRadius; // Use configurable radius
                const brokenConstraints = [];
                
                for (const constraint of constraints) {
                  if (!constraint.active) continue;
                  
                  // Check if constraint is within break radius of the collision point
                  const constraintCenter = constraint.p1.position.clone().add(constraint.p2.position).multiplyScalar(0.5);
                  const distanceToImpact = constraintCenter.distanceTo(collisionPoint);
                  
                  if (distanceToImpact < breakRadius) {
                    const breakThreshold = constraint.reinforced 
                      ? clothParams.ballBreakThreshold * 1.5 
                      : clothParams.ballBreakThreshold;
                    
                    // More deterministic breaking - closer constraints break more easily
                    const breakChance = Math.max(0, 1 - (distanceToImpact / breakRadius));
                    const effectiveImpact = impactForce * breakChance;
                    
                    if (effectiveImpact > breakThreshold) {
                      constraint.active = false;
                      brokenConstraints.push(constraint);
                    }
                  }
                }
                
                // Apply displacement only to particles connected to broken constraints
                for (const constraint of brokenConstraints) {
                  if (!constraint.p1.pinned) {
                    const randomForce1 = new Vector3(
                      (Math.random() - 0.5) * 0.1,
                      (Math.random() - 0.5) * 0.1,
                      (Math.random() - 0.5) * 0.1
                    );
                    constraint.p1.addForce(randomForce1);
                  }
                  
                  if (!constraint.p2.pinned) {
                    const randomForce2 = new Vector3(
                      (Math.random() - 0.5) * 0.1,
                      (Math.random() - 0.5) * 0.1,
                      (Math.random() - 0.5) * 0.1
                    );
                    constraint.p2.addForce(randomForce2);
                  }
                }
              }
            }
            
            // Reflect ball velocity with proper physics
            const velocityDotNormal = ball.velocity.dot(collisionNormal);
            ball.velocity.sub(collisionNormal.clone().multiplyScalar(2 * velocityDotNormal));
            ball.velocity.multiplyScalar(0.7); // Energy loss
            
            // Visual feedback - only if enabled
            if (clothParams.enableBallColorChange) {
              (ball.mesh.material as MeshBasicMaterial).color.setHex(0xff4444); // Red on strong impact
              setTimeout(() => {
                (ball.mesh.material as MeshBasicMaterial).color.setHex(0x4488ff);
              }, 150);
            }
            
            hasCollided = true;
          }
          
          // Fallback: Simple distance-based collision for very close particles (no hole creation)
          if (!hasCollided) {
            for (let y = 0; y < segmentsY && !hasCollided; y++) {
              for (let x = 0; x < segmentsX && !hasCollided; x++) {
                const particle = particles[y][x];
                const currentDistance = ball.position.distanceTo(particle.position);
                
                if (currentDistance < ball.radius + 0.03) {
                  const collisionNormal = ball.position.clone().sub(particle.position).normalize();
                  const separation = ball.radius + 0.03 - currentDistance;
                  
                  ball.position.add(collisionNormal.clone().multiplyScalar(separation));
                  
                  if (!particle.pinned) {
                    const impulse = ball.velocity.clone().multiplyScalar(clothParams.ballImpactStrength * 0.3);
                    particle.addForce(impulse);
                  }
                  
                  ball.velocity.reflect(collisionNormal).multiplyScalar(0.6);
                  
                  // Visual feedback for fallback collision - only if enabled
                  if (clothParams.enableBallColorChange) {
                    (ball.mesh.material as MeshBasicMaterial).color.setHex(0xff4444);
                    setTimeout(() => {
                      (ball.mesh.material as MeshBasicMaterial).color.setHex(0x4488ff);
                    }, 150);
                  }
                  
                  hasCollided = true;
                  break;
                }
              }
            }
          }
        }
        
        // Update mesh position after all collision handling
        ball.mesh.position.copy(ball.position);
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

    // Wind simulation functions
    function updateWindSimulation() {
      windTime += 0.016; // Assuming 60fps, increment by ~1/60 second
      windPhaseTimer += 0.016;
      
      // Wind phase management for realistic wind patterns
      switch (windPhase) {
        case 'calm':
          currentWindMultiplier = Math.max(0, currentWindMultiplier - 0.01); // Slowly reduce to calm
          if (windPhaseTimer > 1.0 + Math.random() * 2.0) { // 1-3 seconds of calm
            if (clothParams.windGusts && Math.random() < 0.7) {
              windPhase = 'building';
            } else {
              windPhase = 'gentle';
            }
            windPhaseTimer = 0;
          }
          break;
          
        case 'gentle':
          // Gentle continuous wind with small variations
          const gentleBase = 0.2 + 0.1 * Math.sin(windTime * 2);
          const gentleNoise = 0.05 * (Math.random() - 0.5);
          currentWindMultiplier = gentleBase + gentleNoise;
          if (windPhaseTimer > 3.0 + Math.random() * 4.0) { // 3-7 seconds of gentle wind
            windPhase = Math.random() < 0.5 ? 'calm' : 'building';
            windPhaseTimer = 0;
          }
          break;
          
        case 'building':
          // Build up to a gust
          const buildProgress = Math.min(windPhaseTimer / 0.5, 1.0); // 0.5 second build-up
          currentWindMultiplier = 0.2 + buildProgress * 0.6; // Build from 0.2 to 0.8
          if (windPhaseTimer > 0.5) {
            windPhase = 'gust';
            windPhaseTimer = 0;
          }
          break;
          
        case 'gust':
          // Strong wind with turbulence
          const gustBase = 0.8 + 0.3 * Math.sin(windTime * 8);
          const turbulence = 0.2 * (Math.random() - 0.5);
          currentWindMultiplier = Math.max(0.5, gustBase + turbulence);
          if (windPhaseTimer > 0.3 + Math.random() * 0.7) { // 0.3-1.0 seconds of gusting
            windPhase = 'dying';
            windPhaseTimer = 0;
          }
          break;
          
        case 'dying':
          // Wind dies down
          const dieProgress = Math.min(windPhaseTimer / 1.0, 1.0); // 1 second to die down
          currentWindMultiplier = 0.8 * (1 - dieProgress);
          if (windPhaseTimer > 1.0) {
            windPhase = 'calm';
            windPhaseTimer = 0;
          }
          break;
      }
      
      // Apply variability if enabled
      if (clothParams.windVariability > 0) {
        const variabilityNoise = clothParams.windVariability * 0.1 * (Math.random() - 0.5);
        currentWindMultiplier += variabilityNoise;
      }
      
      // Clamp wind multiplier to reasonable bounds
      currentWindMultiplier = Math.max(0, Math.min(currentWindMultiplier, 1.5));
    }

    function applyWindForce(particle: Particle) {
      if (particle.pinned) return;
      
      // Base wind direction (normalized)
      const windDirection = new Vector3(
        clothParams.windDirectionX,
        0, // Wind primarily horizontal
        clothParams.windDirectionZ
      ).normalize();
      
      // Calculate wind force with some spatial variation for more realism
      const spatialVariation = 1.0 + 0.3 * Math.sin(particle.position.x * 3 + windTime) * Math.cos(particle.position.z * 2 + windTime * 0.7);
      
      // Calculate final wind force
      const windForce = windDirection
        .clone()
        .multiplyScalar(clothParams.windStrength * currentWindMultiplier * spatialVariation * 0.001);
      
      // Add some upward component for more dramatic effect during gusts
      if (currentWindMultiplier > 0.6) {
        windForce.y += clothParams.windStrength * currentWindMultiplier * 0.0005;
      }
      
      // Apply the wind force
      particle.addForce(windForce);
    }

    function updateCloth() {
      // Update wind simulation
      updateWindSimulation();
      
      // Update ground plane position and visibility
      updateGroundPlane();
      
      // Integrate
      for (let y = 0; y < segmentsY; y++)
        for (let x = 0; x < segmentsX; x++) {
          // Apply wind forces before integration
          if (clothParams.enableWind) {
            applyWindForce(particles[y][x]);
          }
          particles[y][x].integrate();
        }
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

    // Ball creation function - fires projectile from camera towards clicked position
    function createBallAtMouseInternal() {
      // First, raycast to find the clicked position on the cloth
      const mouseVector = new Vector2(mouse.x, mouse.y);
      raycaster.setFromCamera(mouseVector, camera);
      
      // Find the closest cloth particle to the ray
      let closestParticle: Particle | null = null;
      let closestDistance = Infinity;
      let targetPosition = new Vector3();
      
      // Check all particles for intersection
      for (let y = 0; y < segmentsY; y++) {
        for (let x = 0; x < segmentsX; x++) {
          const particle = particles[y][x];
          const distance = raycaster.ray.distanceToPoint(particle.position);
          
          if (distance < closestDistance && distance < 0.2) { // Within reasonable range
            closestDistance = distance;
            closestParticle = particle;
            // Get the closest point on the ray to this particle
            raycaster.ray.closestPointToPoint(particle.position, targetPosition);
          }
        }
      }
      
      // If no particle was found, use a default target position along the ray
      if (!closestParticle) {
        // Project the ray to a reasonable distance to create target position
        const rayDistance = 5.0; // Distance along the ray
        targetPosition = raycaster.ray.origin.clone().add(
          raycaster.ray.direction.clone().multiplyScalar(rayDistance)
        );
      }
      
      // Calculate launch position from far behind the camera
      // Use camera's world direction to ensure proper trajectory
      const cameraDirection = new Vector3();
      camera.getWorldDirection(cameraDirection);
      
      // Launch from much further behind to ensure proper trajectory
      const launchDistance = 3.0; // Increased distance
      const launchPosition = camera.position.clone().sub(cameraDirection.multiplyScalar(launchDistance));
      
      // Create the projectile ball
      const ball = createBall(launchPosition);
      
      // Calculate velocity towards target using proper direction
      const direction = targetPosition.clone().sub(launchPosition).normalize();
      const launchSpeed = 0.6; // Slightly increased speed to compensate for longer distance
      ball.velocity.copy(direction.multiplyScalar(launchSpeed));
      
      // Set projectile color to indicate it's a fired projectile
      (ball.mesh.material as MeshBasicMaterial).color.setHex(0x4488ff); // Blue for projectiles
      
      // Reset collision tracking for new projectile
      ball.hasHitCloth = false;
      ball.lastCollisionFrame = -1;
    }

    // Expose functions and variables for animation loop and GUI
    (window as any).updateCloth = updateCloth;
    (window as any).clothMesh = clothMesh;
    (window as any).cutClothAtMouseInternal = cutClothAtMouseInternal;
    (window as any).createBallAtMouseInternal = createBallAtMouseInternal;
  }

  // Initial cloth creation
  createCloth();
  
  // Expose global ball functions
  (window as any).clearBallsInternal = clearBallsInternal;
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
