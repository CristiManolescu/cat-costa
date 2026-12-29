// Words that change with the kind of game.
import { isEur } from "./money";
import type { State } from "./protocol";

export const isBasket = (s: State): boolean => s.items.length > 1;
export const isHome = (s: State): boolean => isEur(s.currency);
export const isRent = (s: State): boolean => s.currency === "rent";
export const unit = (s: State): string => (isHome(s) ? "Proprietatea" : isBasket(s) ? "Coșul" : "Produsul");
const nextUnit = (s: State): string => (isHome(s) ? "Următoarea proprietate" : isBasket(s) ? "Următorul coș" : "Următorul produs");
/** on the button that ends a round */
export const nextLabel = (s: State): string =>
  s.round < s.rounds ? nextUnit(s) : s.screen === "solo" ? "Vezi rezultatul" : "Vezi clasamentul";
/** in the countdown on the phones */
export const nextUp = (s: State): string => (s.round < s.rounds ? nextUnit(s) : "Clasamentul");
