import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldPauseSongForVideo } from './songPlayerStore';

test('shouldPauseSongForVideo pauses background song for audible videos or Reels route', () => {
  assert.equal(
    shouldPauseSongForVideo({ songPlaying: false, videoMuted: false, isReelsOrMediaRoute: true }),
    false
  );
  assert.equal(
    shouldPauseSongForVideo({ songPlaying: true, videoMuted: true, isReelsOrMediaRoute: true }),
    true
  );
  assert.equal(
    shouldPauseSongForVideo({ songPlaying: true, videoMuted: false, isReelsOrMediaRoute: false }),
    true
  );
  assert.equal(
    shouldPauseSongForVideo({ songPlaying: true, videoMuted: true, isReelsOrMediaRoute: false }),
    false
  );
});
