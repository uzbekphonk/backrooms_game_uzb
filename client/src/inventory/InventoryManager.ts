import { MAX_INVENTORY_SLOTS, type InventoryItem } from '@backrooms/shared';

export class InventoryManager {
  public slots: Array<InventoryItem | null> = Array.from(
    { length: MAX_INVENTORY_SLOTS },
    () => null
  );
  public selectedSlot = 0;

  addItem(item: Omit<InventoryItem, 'quantity'>): boolean {
    // Stack batteries and medkits if already present
    if (item.itemType === 'battery' || item.itemType === 'medkit') {
      for (const slot of this.slots) {
        if (slot && slot.itemType === item.itemType && slot.quantity < 3) {
          slot.quantity += 1;
          return true;
        }
      }
    }

    const emptyIdx = this.slots.findIndex((s) => s === null);
    if (emptyIdx === -1) return false;

    this.slots[emptyIdx] = { ...item, quantity: 1 };
    return true;
  }

  hasItemKey(itemKey: string): boolean {
    return this.slots.some((s) => s !== null && s.itemKey === itemKey && s.quantity > 0);
  }

  consumeItemKey(itemKey: string): boolean {
    const idx = this.slots.findIndex((s) => s !== null && s.itemKey === itemKey);
    if (idx === -1) return false;
    const slot = this.slots[idx]!;
    slot.quantity -= 1;
    if (slot.quantity <= 0) {
      this.slots[idx] = null;
    }
    return true;
  }

  consumeAtSlot(idx: number): InventoryItem | null {
    if (idx < 0 || idx >= MAX_INVENTORY_SLOTS) return null;
    const item = this.slots[idx];
    if (!item) return null;
    const copy = { ...item };
    item.quantity -= 1;
    if (item.quantity <= 0) {
      this.slots[idx] = null;
    }
    return copy;
  }

  dropAtSlot(idx: number): InventoryItem | null {
    if (idx < 0 || idx >= MAX_INVENTORY_SLOTS) return null;
    const item = this.slots[idx];
    this.slots[idx] = null;
    return item;
  }

  getAllItems(): Array<InventoryItem | null> {
    return this.slots.map((s) => (s ? { ...s } : null));
  }

  clear(): void {
    this.slots.fill(null);
  }
}
