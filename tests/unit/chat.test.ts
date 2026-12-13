import { describe, expect, it } from 'vitest';
import { CHAT_MAX_LENGTH, checkVoice, cleanChatText, VOICE_MAX_BYTES, VOICE_MAX_MS } from '@card-arena/shared-types';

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

describe('voice messages', () => {
  const data = 'A'.repeat(4000);
  it('accepts short recordings in common browser formats', () => {
    expect(checkVoice('audio/webm;codecs=opus', data, 2500)).toEqual({ mime: 'audio/webm;codecs=opus', data, ms: 2500 });
    expect(checkVoice('audio/mp4', data, 900.4)?.ms).toBe(900);
    expect(checkVoice('audio/mp4;codecs="mp4a.40.2"', data, 1000)).not.toBeNull();
  });
  it('refuses other types, bad data, and too long or too big clips', () => {
    expect(checkVoice('text/html', data, 1000)).toBeNull();
    expect(checkVoice('audio/webm<script>', data, 1000)).toBeNull();
    expect(checkVoice('audio/webm', data + '<', 1000)).toBeNull();
    expect(checkVoice('audio/webm', data, VOICE_MAX_MS + 5000)).toBeNull();
    expect(checkVoice('audio/webm', data, 100)).toBeNull();
    expect(checkVoice('audio/webm', 'A'.repeat(Math.ceil((VOICE_MAX_BYTES * 4) / 3) + 100), 1000)).toBeNull();
    expect(checkVoice('audio/webm', data, '1000')).toBeNull();
  });
});
