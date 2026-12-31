// Känner av när ett finger drar i sidled. onDrag får hur långt, i bildpunkter.
// onEnd får "höger" eller "vänster" om draget räcker för att byta sida, annars null.
const DISTANCE = 60, TIME = 700;   // ett snabbt svep: minst så många bildpunkter, inom så många millisekunder
const DECIDE = 8;                  // så långt måste fingret röra sig innan riktningen avgörs

export function watchSwipes(node, { canSwipe, onDrag, onEnd }) {
  let start = null, sideways = false;
  const distance = touch => ({ x: touch.clientX - start.x, y: touch.clientY - start.y });
  const stop = direction => {
    if (sideways) onEnd(direction);
    start = null;
    sideways = false;
  };
  node.addEventListener("touchstart", e => {
    if (e.touches.length > 1) return stop(null);
    const zoomed = window.visualViewport?.scale > 1.05;   // inzoomad flyttar man bilden med fingret
    if (!zoomed && canSwipe()) start = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: e.timeStamp };
  }, { passive: true });
  node.addEventListener("touchmove", e => {
    if (!start) return;
    const { x, y } = distance(e.touches[0]);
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
    const { x } = distance(e.changedTouches[0]), fast = e.timeStamp - start.time < TIME;
    const enough = Math.abs(x) > (fast ? DISTANCE : node.offsetWidth / 3);
    stop(enough ? (x > 0 ? "höger" : "vänster") : null);
  });
}
