// The host's list of players: who is in, who has answered, and the buttons to remove someone or lock the game.
import { esc } from "./dom";
import type { Host } from "./host";

export const kickHTML = (id: string, name: string): string =>
  `<button type="button" class="kick" data-kick="${esc(id)}" aria-label="Scoate pe ${esc(name)} din joc">Scoate</button>`;

/** The first tap asks, the second one removes. */
export function bindKicks(root: Element, host: Host): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("[data-kick]")) {
    b.onclick = () => {
      if (b.classList.contains("sure")) {
        host.send({ type: "remove", id: b.dataset.kick ?? "" });
        return;
      }
      b.classList.add("sure");
      b.textContent = "Sigur?";
      setTimeout(() => { b.classList.remove("sure"); b.textContent = "Scoate"; }, 3000);
    };
  }
}
export const lockText = (locked: boolean): string => (locked ? "Primește din nou jucători" : "Nu mai primi jucători");
