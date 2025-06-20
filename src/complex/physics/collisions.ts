import { clothParams, physicsConfig } from '../config';
import type { Particle } from './particle';

interface SpatialCell {
  particles: { particle: Particle; gridX: number; gridY: number }[];
}

let spatialGrid: Map<string, SpatialCell> = new Map();
let gridCellSize = 0.1;

const frictionVel1 = { x: 0, y: 0, z: 0 };
const frictionVel2 = { x: 0, y: 0, z: 0 };
const frictionRelVel = { x: 0, y: 0, z: 0 };
const frictionTangential = { x: 0, y: 0, z: 0 };
const frictionForce = { x: 0, y: 0, z: 0 };

let tempVelX = 0,
  tempVelY = 0,
  tempVelZ = 0;

let cachedParticleFriction = 0;
let cachedGroundFriction = 0;
let cachedGroundBounce = 0;

let frictionUpdateCounter = 0;

export function enforceGroundCollisions(
  particles: Particle[][],
  segmentsX: number,
  segmentsY: number
): void {
  if (!clothParams.enableGroundCollision) return;

  cachedGroundFriction = clothParams.groundFriction;
  cachedGroundBounce = clothParams.groundBounce;

  const groundMargin = 0.001;
  const effectiveGroundHeight = clothParams.groundHeight + groundMargin;

  for (let y = 0; y < segmentsY; y++) {
    for (let x = 0; x < segmentsX; x++) {
      const particle = particles[y][x];

      if (particle.position.y < effectiveGroundHeight) {
        tempVelX = particle.position.x - particle.previous.x;
        tempVelY = particle.position.y - particle.previous.y;
        tempVelZ = particle.position.z - particle.previous.z;

        particle.position.y = effectiveGroundHeight;
        tempVelY = Math.abs(tempVelY) * cachedGroundBounce;

        const horizontalSpeedSquared = tempVelX * tempVelX + tempVelZ * tempVelZ;
        const staticFrictionThreshold = 0.0001;

        if (horizontalSpeedSquared < staticFrictionThreshold) {
          tempVelX = 0;
          tempVelZ = 0;
        } else {
          tempVelX *= cachedGroundFriction;
          tempVelZ *= cachedGroundFriction;
        }
        particle.previous.x = particle.position.x - tempVelX;
        particle.previous.y = particle.position.y - tempVelY;
        particle.previous.z = particle.position.z - tempVelZ;
      }
    }
  }
}

export function enforceSelfCollisions(
  particles: Particle[][],
  segmentsX: number,
  segmentsY: number
): void {
  if (!physicsConfig.enableSelfCollision) return;

  frictionUpdateCounter++;
  if (frictionUpdateCounter % 2 !== 0) return;

  cachedParticleFriction = physicsConfig.particleFriction;

  const collisionDistance = physicsConfig.selfCollisionDistance;
  const collisionDistanceSquared = collisionDistance * collisionDistance;
  const stiffness = physicsConfig.selfCollisionStiffness;
  const skipDistance = physicsConfig.selfCollisionSkipDistance;

  gridCellSize = collisionDistance * 3;
  spatialGrid.clear();

  for (let y = 0; y < segmentsY; y++) {
    for (let x = 0; x < segmentsX; x++) {
      const particle = particles[y][x];
      const cellX = Math.floor(particle.position.x / gridCellSize);
      const cellY = Math.floor(particle.position.y / gridCellSize);
      const cellZ = Math.floor(particle.position.z / gridCellSize);
      const cellKey = `${cellX},${cellY},${cellZ}`;

      if (!spatialGrid.has(cellKey)) {
        spatialGrid.set(cellKey, { particles: [] });
      }
      spatialGrid.get(cellKey)!.particles.push({ particle, gridX: x, gridY: y });
    }
  }
  for (const [cellKey, cell] of spatialGrid) {
    const [cellX, cellY, cellZ] = cellKey.split(',').map(Number);

    for (let i = 0; i < cell.particles.length; i++) {
      const p1Data = cell.particles[i];
      const particle1 = p1Data.particle;

      for (let j = i + 1; j < cell.particles.length; j++) {
        const p2Data = cell.particles[j];
        const particle2 = p2Data.particle;
        const gridDistance =
          Math.abs(p2Data.gridX - p1Data.gridX) + Math.abs(p2Data.gridY - p1Data.gridY);

        if (gridDistance <= skipDistance) continue;

        checkAndResolveCollision(
          particle1,
          particle2,
          collisionDistanceSquared,
          collisionDistance,
          stiffness
        );
      }
    }
    const neighborOffsets = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 1, 0],
      [1, -1, 0],
      [1, 0, 1],
      [0, 1, 1],
      [1, 1, 1],
      [1, -1, 1],
    ];
    for (const [dx, dy, dz] of neighborOffsets) {
      const neighborKey = `${cellX + dx},${cellY + dy},${cellZ + dz}`;
      const neighborCell = spatialGrid.get(neighborKey);

      if (!neighborCell) continue;

      for (const p1Data of cell.particles) {
        const particle1 = p1Data.particle;
        for (const p2Data of neighborCell.particles) {
          const particle2 = p2Data.particle;
          const gridDistance =
            Math.abs(p2Data.gridX - p1Data.gridX) + Math.abs(p2Data.gridY - p1Data.gridY);

          if (gridDistance <= skipDistance) continue;

          checkAndResolveCollision(
            particle1,
            particle2,
            collisionDistanceSquared,
            collisionDistance,
            stiffness
          );
        }
      }
    }
  }
}

function checkAndResolveCollision(
  particle1: Particle,
  particle2: Particle,
  collisionDistanceSquared: number,
  collisionDistance: number,
  stiffness: number
): void {
  const dx = particle2.position.x - particle1.position.x;
  const dy = particle2.position.y - particle1.position.y;
  const dz = particle2.position.z - particle1.position.z;

  const distanceSquared = dx * dx + dy * dy + dz * dz;
  if (distanceSquared < collisionDistanceSquared && distanceSquared > 0.000001) {
    const distance = Math.sqrt(distanceSquared);
    const pushDistance = (collisionDistance - distance) * 0.3 * stiffness;
    const invDistance = 1.0 / distance;

    const dirX = dx * invDistance;
    const dirY = dy * invDistance;
    const dirZ = dz * invDistance;

    if (!particle1.pinned) {
      particle1.position.x -= dirX * pushDistance;
      particle1.position.y -= dirY * pushDistance;
      particle1.position.z -= dirZ * pushDistance;
    }
    if (!particle2.pinned) {
      particle2.position.x += dirX * pushDistance;
      particle2.position.y += dirY * pushDistance;
      particle2.position.z += dirZ * pushDistance;
    }
    if (physicsConfig.enableParticleFriction) {
      frictionVel1.x = particle1.position.x - particle1.previous.x;
      frictionVel1.y = particle1.position.y - particle1.previous.y;
      frictionVel1.z = particle1.position.z - particle1.previous.z;

      frictionVel2.x = particle2.position.x - particle2.previous.x;
      frictionVel2.y = particle2.position.y - particle2.previous.y;
      frictionVel2.z = particle2.position.z - particle2.previous.z;

      frictionRelVel.x = frictionVel1.x - frictionVel2.x;
      frictionRelVel.y = frictionVel1.y - frictionVel2.y;
      frictionRelVel.z = frictionVel1.z - frictionVel2.z;

      const normalVelComponent =
        frictionRelVel.x * dirX + frictionRelVel.y * dirY + frictionRelVel.z * dirZ;
      frictionTangential.x = frictionRelVel.x - dirX * normalVelComponent;
      frictionTangential.y = frictionRelVel.y - dirY * normalVelComponent;
      frictionTangential.z = frictionRelVel.z - dirZ * normalVelComponent;

      const tangentialSpeedSquared =
        frictionTangential.x * frictionTangential.x +
        frictionTangential.y * frictionTangential.y +
        frictionTangential.z * frictionTangential.z;

      if (tangentialSpeedSquared > 0.0000001) {
        const tangentialSpeed = Math.sqrt(tangentialSpeedSquared);
        const frictionMagnitude = cachedParticleFriction * Math.abs(normalVelComponent) * 1.0;

        if (frictionMagnitude > 0.00001) {
          const frictionScale = -frictionMagnitude / tangentialSpeed;
          frictionForce.x = frictionTangential.x * frictionScale;
          frictionForce.y = frictionTangential.y * frictionScale;
          frictionForce.z = frictionTangential.z * frictionScale;

          if (!particle1.pinned) {
            particle1.previous.x -= frictionForce.x;
            particle1.previous.y -= frictionForce.y;
            particle1.previous.z -= frictionForce.z;
          }

          if (!particle2.pinned) {
            particle2.previous.x += frictionForce.x;
            particle2.previous.y += frictionForce.y;
            particle2.previous.z += frictionForce.z;
          }
        }
      }
    }
  }
}
