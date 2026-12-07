import { describe, expect, it } from 'vitest';
import { parse } from './router.svelte';

const r = (p: string) => parse(new URL(p, 'https://x.test'));

describe('parse', () => {
  it('matches the routes', () => {
    expect(r('/')).toEqual({ name: 'home' });
    expect(r('/i/K7Q2MX9A')).toEqual({ name: 'invite', code: 'K7Q2MX9A' });
    expect(r('/u/Sam')).toEqual({ name: 'person', handle: 'sam' });
    expect(r('/me/')).toEqual({ name: 'me' });
    expect(r('/chart')).toEqual({ name: 'home' }); // the chart moved to the home page
    expect(r('/about')).toEqual({ name: 'about' });
    expect(r('/admin')).toEqual({ name: 'admin' });
    expect(r('/beta')).toEqual({ name: 'beta' });
    expect(r('/graph?center=sam&n=2').name).toBe('graph');
    expect(r('/auth/callback')).toEqual({ name: 'callback', invite: null });
    expect(r('/auth/callback/AB12CD34')).toEqual({ name: 'callback', invite: 'AB12CD34' });
    expect(r('/auth/callback/AB12CD34/x')).toEqual({ name: 'not-found' });
  });
  it('rejects unknown and over-long paths', () => {
    expect(r('/nope').name).toBe('not-found');
    expect(r('/u/sam/extra').name).toBe('not-found');
    expect(r('/me/extra').name).toBe('not-found');
    expect(r('/i').name).toBe('not-found');
  });
});
