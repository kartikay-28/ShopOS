/**
 * Event-driven shopper queue simulation (zero three.js imports, zero per-frame allocations).
 * - Each store owns ONE counter slot (beside the laptop at local x = -0.34, z = 0.62)
 *   and ONE waiting slot (local x = -0.95, z = 1.24).
 * - Passers-by stay on separate outer depth lanes so bodies never intersect.
 * - Shoppers never stand between the camera and the laptop screen / shopkeeper face.
 */
export type ShopperPhase =
  | 'pass'
  | 'toWait'
  | 'wait'
  | 'toCounter'
  | 'checkout'
  | 'paid'
  | 'exit'
  | 'leave';

export interface ShopperAgent {
  id: number;
  shopIndex: 0 | 1 | 2;
  /** Target store center X in world coordinates */
  storeX: number;
  /** +1 walks left->right, -1 walks right->left */
  dir: 1 | -1;
  laneZ: number;
  x: number;
  z: number;
  yaw: number;
  phase: ShopperPhase;
  timer: number;
  walking: boolean;
  hasBag: boolean;
  distance: number;
  delay: number;
  isRegisterPool: boolean;
}

export interface ShopperEvent {
  type: 'arrive' | 'paid';
  shopIndex: 0 | 1 | 2;
}

export const QUEUE = {
  edgeX: 10.6,
  laneNear: 2.42, // left-to-right outer lane
  laneFar: 1.66, // right-to-left lane
  counterOffsetX: -0.36, // beside laptop/keeper on / and /login
  counterZ: 0.62,
  waitOffsetX: -0.96,
  waitZ: 1.22,
  // On /register keep shoppers strictly left so shopkeeper, laptop & doorway stay unobstructed
  regCounterOffsetX: -0.98,
  regCounterZ: 1.08,
  regWaitOffsetX: -1.56,
  regWaitZ: 1.56,
  speed: 1.55,
  checkoutSec: 2.0,
  paidPauseSec: 0.45,
} as const;

interface StoreSlots {
  counterOwner: number | null;
  waitOwner: number | null;
}

function moveToward(a: ShopperAgent, tx: number, tz: number, dt: number, speed = QUEUE.speed): boolean {
  const dx = tx - a.x;
  const dz = tz - a.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.03) {
    a.x = tx;
    a.z = tz;
    a.walking = false;
    return true;
  }
  const step = Math.min(dist, speed * dt);
  a.x += (dx / dist) * step;
  a.z += (dz / dist) * step;
  a.distance += step;
  a.yaw = Math.atan2(dx, dz);
  a.walking = true;
  return step >= dist - 0.001;
}

function lerpYaw(current: number, target: number, dt: number): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * Math.min(1, dt * 10);
}

export function createQueueSimulation(storeXs: [number, number, number]) {
  const landingSlots: [StoreSlots, StoreSlots, StoreSlots] = [
    { counterOwner: null, waitOwner: null },
    { counterOwner: null, waitOwner: null },
    { counterOwner: null, waitOwner: null },
  ];

  // 6 staggered shoppers for / and /login (2 per store, opposite lanes, staggered arrival)
  const landingAgents: ShopperAgent[] = [
    { id: 0, shopIndex: 0, storeX: storeXs[0], dir: 1, laneZ: QUEUE.laneNear, x: storeXs[0] - 2.2, z: QUEUE.laneNear, yaw: Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: false },
    { id: 1, shopIndex: 1, storeX: storeXs[1], dir: -1, laneZ: QUEUE.laneFar, x: storeXs[1] + 3.4, z: QUEUE.laneFar, yaw: -Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: false },
    { id: 2, shopIndex: 2, storeX: storeXs[2], dir: 1, laneZ: QUEUE.laneNear, x: storeXs[2] - 5.2, z: QUEUE.laneNear, yaw: Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: false },
    { id: 3, shopIndex: 0, storeX: storeXs[0], dir: -1, laneZ: QUEUE.laneFar, x: storeXs[0] + 6.4, z: QUEUE.laneFar, yaw: -Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: false },
    { id: 4, shopIndex: 1, storeX: storeXs[1], dir: 1, laneZ: QUEUE.laneNear, x: storeXs[1] - 7.8, z: QUEUE.laneNear, yaw: Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: false },
    { id: 5, shopIndex: 2, storeX: storeXs[2], dir: -1, laneZ: QUEUE.laneFar, x: storeXs[2] + 8.6, z: QUEUE.laneFar, yaw: -Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: false },
  ];

  // Pooled 3 staggered shoppers for /register visiting "Your Shop" (counter empty <= 1.5s after first arrival!)
  const regSlot: StoreSlots = { counterOwner: null, waitOwner: null };
  const registerAgents: ShopperAgent[] = [
    { id: 10, shopIndex: 1, storeX: storeXs[1], dir: 1, laneZ: QUEUE.laneNear, x: storeXs[1] - 1.2, z: QUEUE.laneNear, yaw: Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: true },
    { id: 11, shopIndex: 1, storeX: storeXs[1], dir: -1, laneZ: QUEUE.laneFar, x: storeXs[1] + 2.5, z: QUEUE.laneFar, yaw: -Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: true },
    { id: 12, shopIndex: 1, storeX: storeXs[1], dir: 1, laneZ: QUEUE.laneNear, x: storeXs[1] - 3.6, z: QUEUE.laneNear, yaw: Math.PI / 2, phase: 'pass', timer: 0, walking: true, hasBag: false, distance: 0, delay: 0, isRegisterPool: true },
  ];

  const events: ShopperEvent[] = [];

  const stepPool = (agents: ShopperAgent[], slotsFor: (idx: 0 | 1 | 2) => StoreSlots, dt: number, isReg: boolean) => {
    for (const a of agents) {
      if (a.delay > 0) {
        a.delay = Math.max(0, a.delay - dt);
        a.walking = false;
        continue;
      }

      const s = slotsFor(a.shopIndex);
      const doorX = a.storeX + (isReg ? QUEUE.regCounterOffsetX : QUEUE.counterOffsetX);
      const counterTargetZ = isReg ? QUEUE.regCounterZ : QUEUE.counterZ;
      const waitX = a.storeX + (isReg ? QUEUE.regWaitOffsetX : QUEUE.waitOffsetX);
      const waitTargetZ = isReg ? QUEUE.regWaitZ : QUEUE.waitZ;
      const edgeSpawn = isReg ? a.storeX - 3.8 : -a.dir * QUEUE.edgeX;
      const edgeExit = isReg ? a.storeX - 3.8 : a.dir * QUEUE.edgeX;

      switch (a.phase) {
        case 'pass': {
          // Walk along lane toward store entry X, claim slot before approaching
          const arrivedX = moveToward(a, doorX, a.laneZ, dt);
          if (arrivedX) {
            if (s.counterOwner === null) {
              s.counterOwner = a.id;
              a.phase = 'toCounter';
            } else if (s.waitOwner === null) {
              s.waitOwner = a.id;
              a.phase = 'toWait';
            } else {
              // Both slots occupied — keep passing out cleanly then loop
              a.phase = 'leave';
            }
          }
          break;
        }
        case 'toWait': {
          if (s.counterOwner === null) {
            s.waitOwner = null;
            s.counterOwner = a.id;
            a.phase = 'toCounter';
            break;
          }
          if (moveToward(a, waitX, waitTargetZ, dt)) {
            a.phase = 'wait';
          }
          break;
        }
        case 'wait': {
          a.walking = false;
          a.yaw = lerpYaw(a.yaw, Math.PI, dt);
          if (s.counterOwner === null) {
            s.waitOwner = null;
            s.counterOwner = a.id;
            a.phase = 'toCounter';
          }
          break;
        }
        case 'toCounter': {
          if (moveToward(a, doorX, counterTargetZ, dt)) {
            a.phase = 'checkout';
            a.timer = 0;
            a.walking = false;
            events.push({ type: 'arrive', shopIndex: a.shopIndex });
          }
          break;
        }
        case 'checkout': {
          a.walking = false;
          // Angle slightly right toward counter/laptop/keeper without blocking camera view
          a.yaw = lerpYaw(a.yaw, Math.PI - 0.52, dt);
          a.timer += dt;
          if (a.timer >= QUEUE.checkoutSec) {
            a.phase = 'paid';
            a.timer = 0;
            a.hasBag = true;
            events.push({ type: 'paid', shopIndex: a.shopIndex });
          }
          break;
        }
        case 'paid': {
          a.walking = false;
          a.timer += dt;
          if (a.timer >= QUEUE.paidPauseSec) {
            if (s.counterOwner === a.id) s.counterOwner = null;
            a.phase = 'exit';
          }
          break;
        }
        case 'exit': {
          if (moveToward(a, doorX, a.laneZ, dt)) {
            a.phase = 'leave';
          }
          break;
        }
        case 'leave': {
          if (moveToward(a, edgeExit, a.laneZ, dt)) {
            // Re-spawn cleanly for next visit
            a.x = edgeSpawn;
            a.z = a.laneZ;
            a.hasBag = false;
            a.phase = 'pass';
            a.yaw = a.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
            a.delay = isReg ? 0.1 : 0.6;
          }
          break;
        }
      }
    }
  };

  return {
    landingAgents,
    registerAgents,
    step(dt: number, isRegister: boolean): ShopperEvent[] {
      events.length = 0;
      if (isRegister) {
        stepPool(registerAgents, () => regSlot, dt, true);
      } else {
        stepPool(landingAgents, (idx) => landingSlots[idx], dt, false);
      }
      return events;
    },
  };
}
