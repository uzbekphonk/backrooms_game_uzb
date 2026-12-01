import { describe, expect, it } from 'vitest';
import { Encoder } from '@colyseus/schema';
import { BackroomsRoomState, DoorSchema, PlayerSchema } from '../src/rooms/BackroomsState.js';

describe('BackroomsRoomState Colyseus Schema Encoding', () => {
  it('encodes players, monster, and doors without undefined childType errors', () => {
    const state = new BackroomsRoomState();
    state.roomCode = 'ABC123';

    const door = new DoorSchema();
    door.id = 'door_l1_exit';
    door.locked = true;
    state.doors.set(door.id, door);

    const player = new PlayerSchema();
    player.id = 'sess_1';
    player.name = 'Aziz';
    state.players.set(player.id, player);

    const encoder = new Encoder(state);
    const bytes = encoder.encodeAll();
    expect(bytes.length).toBeGreaterThan(10);
  });
});
