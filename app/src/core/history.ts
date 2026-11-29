/** Undo/redo stack of serialized snapshots. Generic so it can be unit-tested. */
export class History<T> {
  private undoStack: T[] = [];
  private redoStack: T[] = [];

  constructor(private readonly limit = 100) {}

  /** Records the state *before* a change. Clears the redo stack. */
  push(snapshot: T): void {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }

  /**
   * Returns the state to restore, given the current one, or null when there is nothing to undo.
   * `carry` makes what is kept for redo from the current state and the one restored (so a step
   * keeps its name both ways).
   */
  undo(current: T, carry: (current: T, restored: T) => T = (c) => c): T | null {
    const prev = this.undoStack.pop();
    if (prev === undefined) return null;
    this.redoStack.push(carry(current, prev));
    return prev;
  }

  redo(current: T, carry: (current: T, restored: T) => T = (c) => c): T | null {
    const next = this.redoStack.pop();
    if (next === undefined) return null;
    this.undoStack.push(carry(current, next));
    return next;
  }

  /** The steps that can be undone, oldest first, and those that can be redone, next first. */
  get steps(): { readonly undo: readonly T[]; readonly redo: readonly T[] } {
    return { undo: this.undoStack, redo: [...this.redoStack].reverse() };
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
