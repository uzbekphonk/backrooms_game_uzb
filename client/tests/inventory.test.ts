import { describe, expect, it } from 'vitest';
import { InventoryManager } from '../src/inventory/InventoryManager.js';
import { UZ } from '../src/localization/uz.js';

describe('InventoryManager and Uzbek Localization', () => {
  it('supports 6 slots, stacks consumables up to 3, and consumes keys cleanly', () => {
    const inv = new InventoryManager();
    expect(inv.slots).toHaveLength(6);

    expect(
      inv.addItem({
        id: 'b1',
        itemType: 'battery',
        itemKey: 'bat_1',
        nameUz: 'Batareya',
        descriptionUz: 'Quvvat',
      })
    ).toBe(true);
    expect(
      inv.addItem({
        id: 'b2',
        itemType: 'battery',
        itemKey: 'bat_2',
        nameUz: 'Batareya',
        descriptionUz: 'Quvvat',
      })
    ).toBe(true);
    expect(inv.slots[0]?.quantity).toBe(2);

    for (let i = 0; i < 5; i++) {
      inv.addItem({
        id: `k_${i}`,
        itemType: 'key',
        itemKey: `key_${i}`,
        nameUz: `Kalit ${i}`,
        descriptionUz: 'Kalit',
      });
    }
    // 6th slot is now filled -> 7th unique item fails
    expect(
      inv.addItem({
        id: 'extra',
        itemType: 'document',
        itemKey: 'doc_x',
        nameUz: 'Hujjat',
        descriptionUz: 'Xat',
      })
    ).toBe(false);

    expect(inv.hasItemKey('key_2')).toBe(true);
    expect(inv.consumeItemKey('key_2')).toBe(true);
    expect(inv.hasItemKey('key_2')).toBe(false);
  });

  it('provides required Uzbek menu strings', () => {
    expect(UZ.menu.newGame).toBe("YANGI O'YIN");
    expect(UZ.menu.singleplayer).toBe("YAKKA O'YIN");
    expect(UZ.menu.multiplayer).toBe("DO'STLAR BILAN O'YNASH");
    expect(UZ.menu.createRoom).toBe('XONA YARATISH');
    expect(UZ.menu.joinRoom).toBe("XONAGA QO'SHILISH");
    expect(UZ.menu.settings).toBe('SOZLAMALAR');
    expect(UZ.menu.exit).toBe("O'YINDAN CHIQISH");
  });
});
