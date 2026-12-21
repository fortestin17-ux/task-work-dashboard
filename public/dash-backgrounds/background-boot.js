import { createBackgroundSetting } from './background-engine.js';
import entries from './backgrounds.js';
const bg = createBackgroundSetting({ entries, prefix: "/dash-backgrounds/", storageKey: "LUVIA_TOUR:work:bg" });
window.BG = bg; bg.restore();
bg.load().then(() => window.dispatchEvent(new Event('bg-ready')));
setInterval(bg.refreshPhase, 600000);
export default bg;
