import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeThemePreference, resolveEffectiveTheme } from './theme';
import {
  cleanMediaTitle,
  downsampleAudioChannels,
  encodeWavFromPcm,
  isAudioFile,
  isVideoFile,
} from './audioExtractor';
import { normalizeSongLabCategory, normalizeSongLabQuery } from './songLab';
import { normalizePhotoCategory, sanitizePhotoQuery } from './photoLab';

test('theme preference defaults to system and tracks OS dark/light cleanly', () => {
  assert.equal(normalizeThemePreference(null), 'system');
  assert.equal(normalizeThemePreference(undefined), 'system');
  assert.equal(normalizeThemePreference('unexpected'), 'system');
  assert.equal(normalizeThemePreference('DARK'), 'dark');
  assert.equal(normalizeThemePreference('light'), 'light');

  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('light', true), 'light');
});

test('encodeWavFromPcm emits a valid 16-bit RIFF WAVE buffer with clamped PCM samples', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 2.5, -2.5]);
  const bytes = encodeWavFromPcm([samples], 22050);
  const view = new DataView(bytes.buffer);
  const header = String.fromCharCode(...bytes.slice(0, 4));
  const format = String.fromCharCode(...bytes.slice(8, 12));

  assert.equal(header, 'RIFF');
  assert.equal(format, 'WAVE');
  assert.equal(bytes.length, 44 + samples.length * 2);
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), 1); // mono
  assert.equal(view.getUint32(24, true), 22050);
  assert.equal(view.getInt16(44 + 6, true), 32767); // clamped +2.5
  assert.equal(view.getInt16(44 + 8, true), -32768); // clamped -2.5
});

test('downsampleAudioChannels reduces sample rate cleanly and preserves silence/length', () => {
  const src = new Float32Array(48000);
  for (let i = 0; i < src.length; i += 1) {
    src[i] = Math.sin((2 * Math.PI * 440 * i) / 48000);
  }
  const { channels, sampleRate } = downsampleAudioChannels([src], 48000, 24000);
  assert.equal(sampleRate, 24000);
  assert.equal(channels.length, 1);
  assert.equal(channels[0].length, 24000);
});

test('media file classifiers and title cleaners handle audio and video extensions', () => {
  assert.equal(isVideoFile({ name: 'clip.mp4', type: '' }), true);
  assert.equal(isVideoFile({ name: 'song.mp3', type: 'audio/mpeg' }), false);
  assert.equal(isAudioFile({ name: 'track.wav', type: '' }), true);
  assert.equal(isAudioFile({ name: 'photo.jpg', type: 'image/jpeg' }), false);
  assert.equal(cleanMediaTitle('dhaka_rain-v2.mp4'), 'dhaka rain v2');
});

test('Song Lab and Photo Lab normalizers sanitize unsafe characters', () => {
  assert.equal(normalizeSongLabCategory('BANGLA'), 'bangla');
  assert.equal(normalizeSongLabCategory('invalid'), 'all');
  assert.equal(normalizeSongLabQuery('  Tahsan <script>  '), 'Tahsan script');
  assert.equal(normalizePhotoCategory('BANGLADESH'), 'bangladesh');
  assert.equal(sanitizePhotoQuery('  Dhaka   rain [hd] '), 'Dhaka rain hd');
});
