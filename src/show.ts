/* What the page needs from the picture behind it. Two things can give it: the live 3D (world/stage) or ready-made pictures (light). */
export interface Point { x: number; y: number; ok: boolean }
export interface Hand { held: boolean; vy: number; vp: number; ty: number; tp: number; tz: number; idle: number; drag(dx: number, dy: number, h: number): void; wheel(f: number): void }
export interface Show {
  readonly light: boolean; paused: boolean; rig: Hand; readonly compass: number;
  /** called whenever things on the page may have to move with the picture */
  tick: ((dt: number) => void)[];
  /** the camera has arrived */
  readonly still: boolean;
  pickFloor(x: number, y: number): string | null; hover(id: string | null): void;
  /** where the card of a floor goes, and on which side of the building */
  tipAt(id: string): Point & { side: number };
  dotAt(room: number): Point; markAt(room: number): Point; spotAt(spot: number): Point; stop(): void;
}
