import { describe, expect, it } from 'vitest';
import { CHAT_MAX_LENGTH, cleanChatText } from '@card-arena/shared-types';

describe('chat text', () => {
  it('trims, collapses whitespace and drops control / bidi characters', () => {
    expect(cleanChatText('  salom \n\t hammaga  ')).toBe('salom hammaga');
    expect(cleanChatText('a‮b\u0000c')).toBe('a b c');
    expect(cleanChatText('<b>hi</b>')).toBe('<b>hi</b>'); // kept as plain text, rendered escaped
  });
  it('refuses empty and non-string input, caps the length by characters', () => {
    expect(cleanChatText('   ')).toBeNull();
    expect(cleanChatText(42)).toBeNull();
    expect(cleanChatText(null)).toBeNull();
    expect(Array.from(cleanChatText('🃏'.repeat(500))!)).toHaveLength(CHAT_MAX_LENGTH);
  });
});
