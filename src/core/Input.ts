export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  private released = new Set<string>();
  private bound = false;

  attach(): void {
    if (this.bound) return;
    this.bound = true;
    window.addEventListener('keydown', (e) => {
      const block = [
        'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab',
      ];
      if (block.includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) {
        this.pressed.add(e.code);
      }
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.released.add(e.code);
    });
    window.addEventListener('blur', () => {
      this.down.clear();
    });
  }

  isDown(...codes: string[]): boolean {
    for (const c of codes) if (this.down.has(c)) return true;
    return false;
  }
  wasPressed(...codes: string[]): boolean {
    for (const c of codes) if (this.pressed.has(c)) return true;
    return false;
  }
  wasReleased(...codes: string[]): boolean {
    for (const c of codes) if (this.released.has(c)) return true;
    return false;
  }
  endFrame(): void {
    this.pressed.clear();
    this.released.clear();
  }
  reset(): void {
    this.down.clear();
    this.pressed.clear();
    this.released.clear();
  }
}
