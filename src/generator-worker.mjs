import { generateWith } from './generator.mjs';
import { loadExact } from './exact.mjs';

self.onmessage = async ({ data: { size, seeds, version } }) => {
  try {
    const module = await loadExact();
    for (const seed of seeds) {
      const { puzzle } = generateWith(module, size, seed, { version });
      if (puzzle) {
        self.postMessage({ type: 'puzzle', puzzle });
        return;
      }
    }
    self.postMessage({ type: 'exhausted' });
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
