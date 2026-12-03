/** In-memory editor state; only the explicit Save action sends a write. */
export class Draft {
  constructor(saved) {
    this.base = saved;
    this.text = saved.text;
    this.external = null;
  }
  get dirty() { return this.text !== this.base.text; }

  observe(disk) {
    if (disk.path !== this.base.path) throw new Error('Document mismatch.');
    if (!this.dirty) {
      this.base = disk;
      this.text = disk.text;
      this.external = null;
    } else {
      this.external = disk.revision === this.base.revision ? null : disk;
    }
  }

  // The author has compared the versions. Keep the draft and require another Save.
  acceptDiskBase() {
    if (!this.external) return;
    this.base = this.external;
    this.external = null;
  }
}
