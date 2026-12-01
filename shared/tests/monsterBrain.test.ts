import { describe, expect, it } from 'vitest';
import { LEVEL_01_YELLOW_MAZE, MonsterBrain, type PlayerSnapshot } from '../src/index.js';

function makePlayer(overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot {
  return {
    id: 'p1',
    name: 'Sinov',
    x: 4,
    y: 0,
    z: 19,
    yaw: 0,
    pitch: 0,
    health: 100,
    stamina: 100,
    battery: 100,
    flashlightOn: false,
    crouching: false,
    sprinting: false,
    swimming: false,
    hiding: false,
    hidingSpotId: null,
    downed: false,
    reviveProgress: 0,
    dead: false,
    escaped: false,
    animState: 'idle',
    ...overrides,
  };
}

describe('MonsterBrain 7-State AI', () => {
  it('gives players a grace period on normal difficulty before hunting', () => {
    const brain = new MonsterBrain(LEVEL_01_YELLOW_MAZE, 'normal');
    const closed = new Set<string>(['door_l1_maint', 'door_l1_exit']);
    const visiblePlayer = makePlayer({ x: 4, z: 22, flashlightOn: true });
    brain.step(1.0, [visiblePlayer], closed);
    expect(brain.snapshot.state).toBe('patrol');
  });

  it('transitions from patrol -> hearing -> investigating -> detecting -> chasing -> attacking -> searching', () => {
    const brain = new MonsterBrain(LEVEL_01_YELLOW_MAZE, 'nightmare');
    const closed = new Set<string>(['door_l1_maint', 'door_l1_exit']);

    // Starts in patrol
    expect(brain.snapshot.state).toBe('patrol');

    // Noise nearby triggers hearing -> investigating
    brain.notifyNoise(4, 0, 12, 1.0);
    expect(brain.snapshot.state).toBe('hearing');
    brain.step(0.8, [], closed);
    expect(brain.snapshot.state).toBe('investigating');

    // Player visible in front triggers detecting -> chasing
    const visiblePlayer = makePlayer({ x: 4, z: 22, flashlightOn: true });
    let reachedChase = false;
    for (let i = 0; i < 20; i++) {
      brain.step(0.1, [visiblePlayer], closed);
      if (brain.snapshot.state === 'chasing') {
        reachedChase = true;
        break;
      }
    }
    expect(reachedChase).toBe(true);

    // Player within attack distance triggers attacking and deals damage
    const closePlayer = makePlayer({ x: brain.snapshot.x, z: brain.snapshot.z + 1.0 });
    const ev = brain.step(0.1, [closePlayer], closed);
    expect(brain.snapshot.state).toBe('attacking');
    expect(ev.attackedPlayerId).toBe('p1');
    expect(ev.attackDamage).toBeGreaterThan(0);

    // Player hides / breaks sight -> searching
    const hiddenPlayer = makePlayer({ x: -20, z: -20, hiding: true });
    brain.step(0.1, [hiddenPlayer], closed);
    expect(brain.snapshot.state).toBe('searching');
  });
});
