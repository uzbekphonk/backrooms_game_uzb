import { describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { LEVEL_01_YELLOW_MAZE } from '@backrooms/shared';
import { PhysicsWorld, ensureRapierInit } from '../src/physics/PhysicsWorld.js';

describe('PhysicsWorld door & locker collision pass-through', () => {
  it('blocks player while door_l1_exit is closed and allows walking through after opening', async () => {
    await ensureRapierInit();
    const physics = new PhysicsWorld();
    physics.buildLevelColliders(LEVEL_01_YELLOW_MAZE);

    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(17, 0.92, 18.8);
    const body = physics.world.createRigidBody(bodyDesc);
    const collider = physics.world.createCollider(RAPIER.ColliderDesc.capsule(0.56, 0.34), body);
    const controller = physics.world.createCharacterController(0.025);

    // Closed door should stop forward movement before z = 20
    for (let i = 0; i < 40; i++) {
      controller.computeColliderMovement(
        collider,
        { x: 0, y: 0, z: 0.1 },
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
      );
      const m = controller.computedMovement();
      const t = body.translation();
      body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
      physics.step(0.016);
    }
    expect(body.translation().z).toBeLessThan(19.9);

    // Open door -> collider becomes disabled & sensor -> player walks cleanly past z = 20 into exitZone
    physics.setDoorOpenState('door_l1_exit', true);
    for (let i = 0; i < 40; i++) {
      controller.computeColliderMovement(
        collider,
        { x: 0, y: 0, z: 0.1 },
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
      );
      const m = controller.computedMovement();
      const t = body.translation();
      body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
      physics.step(0.016);
    }
    expect(body.translation().z).toBeGreaterThan(21.0);

    physics.dispose();
  });
});
