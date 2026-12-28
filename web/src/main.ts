// Startup and navigation.
import { startCheck } from "./check";
import { $ } from "./dom";
import { leavePlayer, startPlayer } from "./join";
import { leavePhones, startPhones } from "./phones";
import { leaveSolo, startSolo } from "./solo";
import { countVisits } from "./stats";
import { leaveTv, startTv } from "./tv";

countVisits();

// each screen has its own address, so a reload stays on it and the browser's back button works
let view = "", leave = (): void => { /* nothing is running */ };
function open(hash: string, start: () => void, onLeave: () => void): void {
  view = hash;
  if (location.hash !== hash) location.hash = hash;
  leave = onLeave;
  start();
}
$("goHost").onclick = () => open("#tv", startTv, leaveTv);
$("goPhone").onclick = () => open("#telefon", () => startPhones(false), leavePhones);
$("goSolo").onclick = () => open("#singur", () => startSolo(false), leaveSolo);
$("goPlayer").onclick = () => open("#jucator", () => startPlayer(null, false), leavePlayer);

function goHome(): void {
  leave();
  // a moment for the goodbye to be sent before the page reloads
  setTimeout(() => { if (location.hash) location.hash = ""; else location.reload(); }, 150);
}
$("hBack").onclick = goHome;
$("pHome").onclick = goHome;
window.addEventListener("hashchange", () => { if (location.hash !== view) location.reload(); });

// if an external photo fails to load, hide the alt text
document.addEventListener("error", (e) => {
  if (e.target instanceof HTMLImageElement && view !== "#verifica"){ e.target.alt = ""; e.target.style.opacity = "0"; }
}, true);

// invite link: #joc=ABCD (links from before the server also had a key after the code)
const hash = location.hash, invite = /^#joc=([a-z]{4})(?:-[\w-]*)?$/i.exec(hash)?.[1];
if (invite) open(hash, () => startPlayer(invite.toUpperCase(), true), leavePlayer);
else if (hash === "#tv") open(hash, startTv, leaveTv);
else if (hash === "#telefon") open(hash, () => startPhones(true), leavePhones);
else if (hash === "#singur") open(hash, () => startSolo(true), leaveSolo);
else if (hash === "#jucator") open(hash, () => startPlayer(null, true), leavePlayer);
else if (hash === "#verifica") open(hash, () => void startCheck(), () => { /* no game */ });
