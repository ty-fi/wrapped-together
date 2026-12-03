// What the page background is dithered from. Pages set it; DitherField draws it.
import { CHAMONIX } from './palette';

export const backdrop = $state({
  /** Artwork URL template, or null for the vinyl-groove fallback. */
  base: null as string | null,
  /** Custom-album seed, used when the featured album has no artwork. */
  seed: '' as string,
  ink: CHAMONIX.sand as string,
  hidden: false,
});

export function setBackdrop(next: { base?: string | null; seed?: string; ink?: string; hidden?: boolean }) {
  backdrop.base = next.base ?? null;
  backdrop.seed = next.seed ?? '';
  backdrop.ink = next.ink ?? CHAMONIX.sand;
  backdrop.hidden = next.hidden ?? false;
}
