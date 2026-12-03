export { EventBus } from './EventBus';
export { InputManager } from './InputManager';
export { CameraController } from './CameraController';
export type { CameraUpdateContext } from './CameraController';
export { CombatPhysics } from './CombatPhysics';
export type { AdhesionOptions, CircleCollisionResult, TruckCollisionResult } from './CombatPhysics';
export { buildProceduralCat, createCatFaceTexture } from './ProceduralCatBuilder';
export type {
  CatAccessoryType,
  CatFaceExpression,
  CatPoseParams,
  ProceduralCatOptions,
  ProceduralCatRig,
} from './ProceduralCatBuilder';
export { GameApp } from './GameApp';
export {
  DEFAULT_ARENA,
  StubAudioEngine,
  StubBossRegistry,
  StubPlayerController,
  StubUIManager,
  StubVfxManager,
} from './DefaultStubs';
