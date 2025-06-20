import GUI from 'lil-gui';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TextureLoader, RepeatWrapping } from 'three';
import { clothParams, ballConfig, physicsConfig, textureConfig, windConfig } from './config';
import { ClothSimulation } from './cloth';
import { InteractionHandler } from './interaction';

export class GUIManager {
  private gui: GUI;
  private clothSimulation: ClothSimulation;
  private interactionHandler: InteractionHandler;
  private cameraControls: OrbitControls;

  constructor(clothSimulation: ClothSimulation, interactionHandler: InteractionHandler, cameraControls: OrbitControls) {
    this.clothSimulation = clothSimulation;
    this.interactionHandler = interactionHandler;
    this.cameraControls = cameraControls;
    this.gui = new GUI({ title: '🐞 Config', width: 300 });
    this.setupGUI();
  }

  private setupGUI(): void {
    this.setupCameraControls();
    this.setupClothControls();
    this.setupInteractionControls();
    this.setupPersistence();
    this.setupResetButtons();
  }

  private setupCameraControls(): void {
    const cameraFolder = this.gui.addFolder('Camera');
    cameraFolder.add(this.cameraControls, 'enabled').name('Enable Controls');
    cameraFolder.add(this.cameraControls, 'autoRotate');
  }

  private setupClothControls(): void {
    const clothFolder = this.gui.addFolder('Cloth');
    
    clothFolder
      .add(clothParams, 'segmentsX', 2, 100, 1)
      .name('Segments X')
      .onFinishChange(() => this.clothSimulation.recreate());
      
    clothFolder
      .add(clothParams, 'segmentsY', 2, 100, 1)
      .name('Segments Y')
      .onFinishChange(() => this.clothSimulation.recreate());
      
    clothFolder
      .add(clothParams, 'ballImpactStrength', 0.1, 2.0, 0.1)
      .name('Ball Impact Strength');
      
    clothFolder
      .add(clothParams, 'ballBreakThreshold', 1.0, 20.0, 0.5)
      .name('Ball Break Threshold');
      
    clothFolder
      .add(clothParams, 'holeCreationRadius', 0.05, 0.3, 0.01)
      .name('Hole Creation Radius');

    this.setupTextureControls(clothFolder);
    this.setupPhysicsControls(clothFolder);
    this.setupGroundControls(clothFolder);
    
    clothFolder.open();
  }

  private setupTextureControls(clothFolder: GUI): void {
    const textureFolder = clothFolder.addFolder('Texture');
    
    textureFolder
      .add(textureConfig, 'useCustomTexture')
      .name('Use Custom Texture')
      .onChange(() => this.clothSimulation.updateTexture());

    const uploadButton = { 
      uploadTexture: () => this.createTextureUploader() 
    };
    
    textureFolder
      .add(uploadButton, 'uploadTexture')
      .name('📁 Upload Texture');

    const clearButton = {
      clearTexture: () => {
        textureConfig.useCustomTexture = false;
        textureConfig.customTexture = null;
        this.clothSimulation.updateTexture();
        this.gui.controllers.forEach(controller => {
          if (controller.property === 'useCustomTexture') {
            controller.updateDisplay();
          }
        });
      }
    };

    textureFolder
      .add(clearButton, 'clearTexture')
      .name('🗑️ Clear Texture');

    textureFolder
      .add(textureConfig, 'textureRepeatU', 0.1, 5, 0.1)
      .name('Repeat U')
      .onChange(() => this.clothSimulation.updateTexture());

    textureFolder
      .add(textureConfig, 'textureRepeatV', 0.1, 5, 0.1)
      .name('Repeat V')
      .onChange(() => this.clothSimulation.updateTexture());

    textureFolder
      .add(textureConfig, 'textureOffsetU', 0, 1, 0.01)
      .name('Offset U')
      .onChange(() => this.clothSimulation.updateTexture());

    textureFolder
      .add(textureConfig, 'textureOffsetV', 0, 1, 0.01)
      .name('Offset V')
      .onChange(() => this.clothSimulation.updateTexture());
  }

  private createTextureUploader(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    
    input.onchange = (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) {
        this.loadTextureFromFile(file);
      }
    };
    
    document.body.appendChild(input);
    input.click();
    document.body.removeChild(input);
  }

  private loadTextureFromFile(file: File): void {
    const reader = new FileReader();
    reader.onload = (event) => {
      const imageUrl = event.target?.result as string;
      if (imageUrl) {
        const loader = new TextureLoader();
        loader.load(imageUrl, (texture) => {
          texture.wrapS = texture.wrapT = RepeatWrapping;
          texture.needsUpdate = true;
          
          textureConfig.customTexture = texture;
          textureConfig.useCustomTexture = true;
          
          this.clothSimulation.updateTexture();
          
          this.gui.controllers.forEach(controller => {
            if (controller.property === 'useCustomTexture') {
              controller.updateDisplay();
            }
          });
        });
      }
    };
    reader.readAsDataURL(file);
  }

  private setupPhysicsControls(clothFolder: GUI): void {
    const physicsFolder = clothFolder.addFolder('Physics');
    
    physicsFolder
      .add(physicsConfig, 'gravity', 0.01, 0.2, 0.01)
      .name('Gravity');
      
    physicsFolder
      .add(physicsConfig, 'damping', 0.1, 1.0, 0.1)
      .name('Damping');
      
    physicsFolder
      .add(physicsConfig, 'constraintIterations', 1, 15, 1)
      .name('Constraint Iterations');
      
    physicsFolder
      .add(physicsConfig, 'constraintCorrectionFactor', 0.1, 1.0, 0.05)
      .name('Constraint Correction');
      
    // Tension/Stiffness Controls
    const tensionFolder = physicsFolder.addFolder('Particle Tension');
    
    tensionFolder
      .add(physicsConfig, 'structuralStiffness', 0.1, 2.0, 0.05)
      .name('Structural Stiffness')
      .onChange(() => this.onTensionChange());
    
    tensionFolder
      .add(physicsConfig, 'shearStiffness', 0.1, 2.0, 0.05)
      .name('Shear Stiffness')
      .onChange(() => this.onTensionChange());
      
    tensionFolder
      .add(physicsConfig, 'bendingStiffness', 0.1, 2.0, 0.05)
      .name('Bending Stiffness')
      .onChange(() => this.onTensionChange());
      
    // Tension Breaking Controls
    const breakingFolder = tensionFolder.addFolder('Breaking Behavior');
    
    breakingFolder
      .add(clothParams, 'enableTensionBreaking')
      .name('Enable Tension Breaking');
      
    breakingFolder
      .add(clothParams, 'breakingTension', 0.1, 10.0, 0.1)
      .name('Breaking Tension Threshold');
      
    breakingFolder
      .add(clothParams, 'reinforcementStrength', 1.0, 15.0, 0.5)
      .name('Seam Reinforcement');
      
    tensionFolder.open();
      
    // Self-Collision Controls
    const selfCollisionFolder = physicsFolder.addFolder('Self Collision');
    
    selfCollisionFolder
      .add(physicsConfig, 'enableSelfCollision')
      .name('Enable Self Collision (may be slow)');
      
    selfCollisionFolder
      .add(physicsConfig, 'selfCollisionDistance', 0.01, 0.15, 0.01)
      .name('Collision Distance');
      
    selfCollisionFolder
      .add(physicsConfig, 'selfCollisionStiffness', 0.1, 1.0, 0.05)
      .name('Collision Stiffness');
      
    // Particle Friction Controls
    const frictionFolder = physicsFolder.addFolder('Particle Friction');
    
    frictionFolder
      .add(physicsConfig, 'enableParticleFriction')
      .name('Enable Particle Friction');
      
    frictionFolder
      .add(physicsConfig, 'particleFriction', 0.0, 2.0, 0.1)
      .name('Friction Coefficient');
    
    // Wind Controls
    const windFolder = physicsFolder.addFolder('Wind Simulation');
    
    windFolder
      .add(windConfig, 'enabled')
      .name('Enable Wind');
    
    windFolder
      .add(windConfig, 'strength', 0.0, 2.0, 0.1)
      .name('Wind Strength');
    
    windFolder
      .add(windConfig, 'directionX', -1.0, 1.0, 0.1)
      .name('Wind Direction X');
    
    windFolder
      .add(windConfig, 'directionY', -1.0, 1.0, 0.1)
      .name('Wind Direction Y');
    
    windFolder
      .add(windConfig, 'directionZ', -1.0, 1.0, 0.1)
      .name('Wind Direction Z');
    
    windFolder
      .add(windConfig, 'turbulence', 0.0, 1.0, 0.05)
      .name('Turbulence');
    
    windFolder
      .add(windConfig, 'frequency', 0.1, 3.0, 0.1)
      .name('Wind Frequency');
  }

  private setupGroundControls(clothFolder: GUI): void {
    const groundFolder = clothFolder.addFolder('Ground Collision');
    
    groundFolder
      .add(clothParams, 'enableGroundCollision')
      .name('Enable Ground Collision');
      
    groundFolder
      .add(clothParams, 'groundHeight', -2.0, 2.0, 0.1)
      .name('Ground Height');
      
    groundFolder
      .add(clothParams, 'groundBounce', 0.0, 1.0, 0.01)
      .name('Ground Bounce');
      
    groundFolder
      .add(clothParams, 'groundFriction', 0.0, 1.0, 0.01)
      .name('Ground Friction');
  }

  private setupInteractionControls(): void {
    const interactionFolder = this.gui.addFolder('Interaction');
    
    const state = this.interactionHandler.getState();
    
    interactionFolder
      .add({ scissorsMode: state.scissorsMode }, 'scissorsMode')
      .name('Scissors Mode')
      .onChange((value: boolean) => {
        this.interactionHandler.setScissorsMode(value);
        this.updateCameraControls();
      });
      
    interactionFolder
      .add({ ballMode: state.ballMode }, 'ballMode')
      .name('Ball Mode')
      .onChange((value: boolean) => {
        this.interactionHandler.setBallMode(value);
        this.updateCameraControls();
      });
    
    interactionFolder
      .add(ballConfig, 'ballSpeed', 1, 30.0, 1)
      .name('Ball Speed');
    
    interactionFolder
      .add({ clearBalls: () => this.clothSimulation.clearBalls() }, 'clearBalls')
      .name('REMOVE BALLS');
    
    interactionFolder.open();
  }

  private setupPersistence(): void {
    this.gui.onFinishChange(() => {
      const guiState = this.gui.save();
      localStorage.setItem('guiState', JSON.stringify(guiState));
    });

    const guiState = localStorage.getItem('guiState');
    if (guiState) {
      this.gui.load(JSON.parse(guiState));
    }
  }

  private setupResetButtons(): void {
    const resetGui = () => {
      localStorage.removeItem('guiState');
      this.gui.reset();
    };
    this.gui.add({ resetGui }, 'resetGui').name('RESET GUI');

    const resetCloth = () => this.clothSimulation.recreate();
    this.gui.add({ resetCloth }, 'resetCloth').name('RESET CLOTH');
  }

  private updateCameraControls(): void {
    const state = this.interactionHandler.getState();
    if (!state.scissorsMode && !state.ballMode) {
      const enableControls = this.gui.controllers.find(
        c => c.property === 'enabled' && c.object === this.cameraControls
      );
      if (enableControls && enableControls.getValue()) {
        this.cameraControls.enabled = true;
      }
    }
  }

  private onTensionChange(): void {
    // This method is called when tension/stiffness parameters change
    // The physics engine will automatically use the updated values in the next frame
    // No need to recreate the cloth, just let the existing constraints use new stiffness values
  }

  getGUI(): GUI {
    return this.gui;
  }
}
