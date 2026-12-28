import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Guards the Netlify security headers (docs/01 §13) against accidental weakening. */
// Vitest runs from apps/web.
const toml = readFileSync(resolve(process.cwd(), '../../netlify.toml'), 'utf8');
const header = (name: string) => toml.match(new RegExp(`^\\s+${name} = "(.*)"$`, 'm'))?.[1] ?? '';

describe('web security headers', () => {
  it('sends a strict Content-Security-Policy', () => {
    const csp = header('Content-Security-Policy');
    const directive = (d: string) =>
      csp
        .split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith(`${d} `));
    expect(directive('default-src')).toBe("default-src 'self'");
    expect(directive('script-src')).toBe("script-src 'self'");
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe-eval|unsafe-inline|\*/);
  });

  it('blocks framing, MIME sniffing and unused browser features', () => {
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('Strict-Transport-Security')).toMatch(/max-age=\d{7,}/);
    expect(header('Permissions-Policy')).toContain('camera=()');
  });
});
