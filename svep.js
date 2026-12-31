// Känner av ett svep i sidled med ett finger. onSwipe får "höger" eller "vänster", dit fingret drogs.
const DISTANCE = 60, TIME = 700;   // minst så många bildpunkter, inom så många millisekunder

export function watchSwipes(node, onSwipe) {
  let start = null;
  node.addEventListener("touchstart", e => {
    const zoomed = window.visualViewport?.scale > 1.05;   // inzoomad flyttar man bilden med fingret
    start = e.touches.length === 1 && !zoomed ? { x: e.touches[0].clientX, y: e.touches[0].clientY, time: e.timeStamp } : null;
  }, { passive: true });
  node.addEventListener("touchcancel", () => { start = null; });
  node.addEventListener("touchend", e => {
    if (!start) return;
    const x = e.changedTouches[0].clientX - start.x, y = e.changedTouches[0].clientY - start.y;
    const sideways = Math.abs(x) > DISTANCE && Math.abs(x) > 2 * Math.abs(y);   // annars rullar man sidan
    if (sideways && e.timeStamp - start.time < TIME) onSwipe(x > 0 ? "höger" : "vänster");
    start = null;
  });
}
