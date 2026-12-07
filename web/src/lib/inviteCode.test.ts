import { describe, expect, it } from 'vitest';
import { inviteCodeFrom } from './inviteCode';

describe('inviteCodeFrom', () => {
  it('takes a bare code', () => expect(inviteCodeFrom('  ab12cd34 ')).toBe('AB12CD34'));
  it('takes a pasted invite link', () => {
    expect(inviteCodeFrom('https://wrapped-together.pages.dev/i/AB12CD34')).toBe('AB12CD34');
    expect(inviteCodeFrom('wrapped-together.pages.dev/i/ab12cd34?utm=x')).toBe('AB12CD34');
  });
  it('is empty for nothing', () => expect(inviteCodeFrom('  ')).toBe(''));
});
