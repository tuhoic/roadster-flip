// Inline src/*.js into a single self-contained index.html (Three.js itself is loaded from a CDN at runtime).
import { readFileSync, writeFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL(`./src/${f}`, import.meta.url), 'utf8');
const app = ['shaders.js', 'world.js', 'car.js', 'fx.js', 'hud.js', 'main.js'].map((f) => `// ===== ${f} =====\n${src(f)}`).join('\n');
const html = src('shell.html').replace('/*@@SIM@@*/', () => src('sim.js')).replace('/*@@APP@@*/', () => app);
writeFileSync(new URL('./index.html', import.meta.url), html);
console.log(`index.html written: ${(html.length / 1024).toFixed(1)} KB`);
