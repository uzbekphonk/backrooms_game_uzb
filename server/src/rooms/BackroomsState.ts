import { Schema, MapSchema, ArraySchema, type } from '@colyseus/schema';

export class PlayerSchema extends Schema {
  @type('string') id = '';
  @type('string') name = '';
  @type('boolean') ready = false;
  @type('boolean') isHost = false;
  @type('number') x = 0;
  @type('number') y = 0;
  @type('number') z = 0;
  @type('number') yaw = 0;
  @type('number') pitch = 0;
  @type('number') health = 100;
  @type('number') stamina = 100;
  @type('number') battery = 100;
  @type('boolean') flashlightOn = true;
  @type('boolean') crouching = false;
  @type('boolean') sprinting = false;
  @type('boolean') swimming = false;
  @type('boolean') hiding = false;
  @type('string') hidingSpotId = '';
  @type('boolean') downed = false;
  @type('number') reviveProgress = 0;
  @type('boolean') dead = false;
  @type('boolean') escaped = false;
  @type('string') animState = 'idle';
}

export class MonsterSchema extends Schema {
  @type('string') id = '';
  @type('string') archetype = 'crawler_01';
  @type('string') nameUz = '';
  @type('number') x = 0;
  @type('number') y = 0;
  @type('number') z = 0;
  @type('number') yaw = 0;
  @type('string') state = 'patrol';
  @type('number') alertLevel = 0;
  @type('string') targetPlayerId = '';
  @type('number') speed = 2.2;
}

export class DoorSchema extends Schema {
  @type('string') id = '';
  @type('boolean') isOpen = false;
  @type('boolean') locked = false;
}

export class ChatMessageSchema extends Schema {
  @type('string') sender = '';
  @type('string') text = '';
  @type('number') timestamp = 0;
}

export class BackroomsRoomState extends Schema {
  @type('string') roomCode = '';
  @type('boolean') isPrivate = false;
  @type('string') levelId = 'level01_yellow_maze';
  @type('string') difficulty = 'normal';
  @type('string') phase = 'lobby'; // 'lobby' | 'playing' | 'ended'
  @type('string') endResult = ''; // 'escaped' | 'dead'
  @type('number') elapsedSeconds = 0;
  @type({ map: PlayerSchema }) players = new MapSchema<PlayerSchema>();
  @type(MonsterSchema) monster = new MonsterSchema();
  @type({ map: DoorSchema }) doors = new MapSchema<DoorSchema>();
  @type(['string']) collectedItems = new ArraySchema<string>();
  @type(['string']) solvedPuzzles = new ArraySchema<string>();
  @type(['string']) sharedKeys = new ArraySchema<string>();
  @type([ChatMessageSchema]) chat = new ArraySchema<ChatMessageSchema>();
}
