/**
 * Logique de flux du chat, volontairement hors de React pour être testable.
 *
 * Le flux NVIDIA arrive fragment par fragment. Redessiner tout le fil à
 * chaque fragment faisait ramer le navigateur : on accumule donc les
 * fragments dans un tampon, et on ne vide le tampon qu'une fois par image
 * d'animation. Seule la dernière bulle est ainsi re-rendue.
 */

export type Scheduler = (callback: () => void) => number;
export type Canceller = (handle: number) => void;

export interface Batcher {
  /** Ajoute un fragment au tampon. */
  push: (text: string) => void;
  /** Vide le tampon immédiatement (fin de tour). */
  flush: () => void;
  /** Annule la frame en attente sans vider le tampon. */
  cancel: () => void;
  /** Vrai si une frame est en attente. */
  readonly pending: boolean;
}

/**
 * Regroupe les fragments : une seule écriture par image d'animation, quel
 * que soit le nombre de fragments reçus.
 */
export function createBatcher(
  onText: (text: string) => void,
  schedule: Scheduler = (cb) => window.requestAnimationFrame(cb),
  cancel: Canceller = (handle) => window.cancelAnimationFrame(handle),
): Batcher {
  let buffer = '';
  let handle: number | null = null;

  const flush = () => {
    if (handle !== null) {
      cancel(handle);
      handle = null;
    }
    if (!buffer) return;
    const text = buffer;
    buffer = '';
    onText(text);
  };

  return {
    push(text: string) {
      if (!text) return;
      buffer += text;
      if (handle === null) {
        handle = schedule(() => {
          handle = null;
          flush();
        });
      }
    },
    flush,
    cancel() {
      if (handle !== null) {
        cancel(handle);
        handle = null;
      }
    },
    get pending() {
      return handle !== null;
    },
  };
}

/**
 * Décide si le fil doit suivre l'élève. Dès que l'élève remonte la page, on
 * cesse de descendre tout seul : le défilement forcé est la première chose
 * qui rend un fil de discussion pénible à lire.
 */
export function shouldFollow(
  distanceFromBottom: number,
  tolerance = 80,
): boolean {
  return distanceFromBottom <= tolerance;
}

/** Un jeton d'incrément : ignoré dès qu'un appel plus récent a eu lieu. */
export function createTicket(): { next: () => number; current: () => number } {
  let value = 0;
  return {
    next: () => ++value,
    current: () => value,
  };
}
