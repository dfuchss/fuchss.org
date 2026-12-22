import { getImage } from 'astro:assets';
import me from '../assets/me.jpg';
import { SITE } from '../consts.ts';

/**
 * The portrait as link previews and structured data want it: a square JPEG at
 * an absolute URL.
 */
export async function portraitImage() {
  const size = 600;
  const image = await getImage({ src: me, width: size, height: size, format: 'jpg' });
  return { url: new URL(image.src, SITE.url).href, width: size, height: size };
}
