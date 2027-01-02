import { samples } from './collaboration.ts';

// The original artwork occupies the first quadrant of the bundled room sprite.
export function Media({ src, alt = '' }: { src: string; alt?: string }) {
  return src === samples[0]
    ? <span role={alt ? 'img' : undefined} aria-label={alt || undefined} className="crew-art straw-sprite-painting" />
    : <img src={src} alt={alt}/>;
}
