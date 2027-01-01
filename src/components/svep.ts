// Känner av när ett finger drar i sidled. onDrag får hur långt, i bildpunkter.
// onEnd får "höger" eller "vänster" om draget räcker för att byta sida, annars null.
export type Direction = "höger" | "vänster";
interface SwipeOptions {
  canSwipe(): boolean;
  onDrag(x: number): void;
  onEnd(direction: Direction | null): void;
}
const DISTANCE = 60, TIME = 700;   // ett snabbt svep: minst så många bildpunkter, inom så många millisekunder
const DECIDE = 8;                  // så långt måste fingret röra sig innan riktningen avgörs

export function watchSwipes(node: HTMLElement, { canSwipe, onDrag, onEnd }: SwipeOptions) {
  interface Start { x: number; y: number; time: number }
  let start: Start | null = null, sideways = false;
  const distance = (from: Start, touch: Touch) => ({ x: touch.clientX - from.x, y: touch.clientY - from.y });
  const stop = (direction: Direction | null) => {
    if (sideways) onEnd(direction);
    start = null;
    sideways = false;
  };
  node.addEventListener("touchstart", e => {
    if (e.touches.length > 1) return stop(null);
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.05;   // inzoomad flyttar man bilden med fingret
    if (!zoomed && canSwipe()) start = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: e.timeStamp };
  }, { passive: true });
  node.addEventListener("touchmove", e => {
    if (!start) return;
    const { x, y } = distance(start, e.touches[0]);
    if (!sideways) {
      if (Math.max(Math.abs(x), Math.abs(y)) < DECIDE) return;
      if (Math.abs(y) >= Math.abs(x)) return stop(null);   // man rullar sidan
      sideways = true;
    }
    if (e.cancelable) e.preventDefault();   // annars rullar sidan samtidigt
    onDrag(x);
  }, { passive: false });
  node.addEventListener("touchcancel", () => stop(null));
  node.addEventListener("touchend", e => {
    if (!start) return;
    const { x } = distance(start, e.changedTouches[0]), fast = e.timeStamp - start.time < TIME;
    const enough = Math.abs(x) > (fast ? DISTANCE : node.offsetWidth / 3);
    stop(enough ? (x > 0 ? "höger" : "vänster") : null);
  });
}
