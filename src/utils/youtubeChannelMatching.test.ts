import test from 'node:test';
import assert from 'node:assert/strict';
import type { YouTubeChannel } from '../types/omnigrid';
import {
  findSimilarChannelNameGroups,
  matchFolderToChannel,
  rankChannelsForQuery,
  resolveFolderMatchedChannel,
  resolveVideoChannel,
} from './youtubeChannelMatching';

const makeChannel = (partial: Partial<YouTubeChannel> & { channelId: string; title: string; handle: string }): YouTubeChannel => ({
  url: `https://www.youtube.com/channel/${partial.channelId}`,
  avatarUrl: '',
  bannerUrl: '',
  subscriberText: '100K subscribers',
  description: '',
  isLive: false,
  videos: [],
  updatedAt: '2026-01-01T00:00:00Z',
  ...partial,
});

const CHANNELS: YouTubeChannel[] = [
  makeChannel({ channelId: 'UC1111111111111111111111', title: 'Apex Gaming', handle: '@ApexGaming' }),
  makeChannel({ channelId: 'UC2222222222222222222222', title: 'Apex Gaming Clips', handle: '@ApexGamingClips' }),
  makeChannel({ channelId: 'UC3333333333333333333333', title: 'Gaming', handle: '@GamingOfficial' }),
];

test('matchFolderToChannel does NOT confuse similarly named channels via substring matching', () => {
  // Folder "Gaming" must match exact "Gaming", NOT "Apex Gaming"
  const exact = matchFolderToChannel('Gaming', CHANNELS);
  assert.equal(exact?.channelId, 'UC3333333333333333333333');

  // Folder "Apex" has no exact match and must NOT arbitrarily link to "Apex Gaming"
  const partial = matchFolderToChannel('Apex', CHANNELS);
  assert.equal(partial, undefined);

  // Embedded channel ID disambiguates even if title changed
  const byId = matchFolderToChannel('Apex Gaming [UC2222222222222222222222]', CHANNELS);
  assert.equal(byId?.channelId, 'UC2222222222222222222222');
});

test('findSimilarChannelNameGroups flags channels with similar names for UI disambiguation', () => {
  const similar = findSimilarChannelNameGroups(CHANNELS);
  assert.equal(similar.has('UC1111111111111111111111'), true);
  assert.equal(similar.has('UC2222222222222222222222'), true);
  assert.equal(similar.has('UC3333333333333333333333'), true);
});

test('rankChannelsForQuery ranks exact matches above similar names', () => {
  const ranked = rankChannelsForQuery('Apex Gaming', CHANNELS);
  assert.equal(ranked[0].channel.channelId, 'UC1111111111111111111111');
  assert.equal(ranked[0].matchReason, 'exact-title');
  assert.equal(ranked[1].channel.channelId, 'UC2222222222222222222222');
  assert.equal(ranked[1].matchReason, 'similar-name');
});

test('resolveVideoChannel respects manual overrides and __unlinked__', () => {
  const byId = new Map(CHANNELS.map((c) => [c.channelId, c]));
  const folderByVideo = new Map([
    ['vid_1', CHANNELS[0]],
    ['vid_2', CHANNELS[0]],
    ['vid_3', CHANNELS[0]],
  ]);
  const overrides = {
    vid_1: 'UC2222222222222222222222',
    vid_2: '__unlinked__',
  };

  assert.equal(
    resolveVideoChannel({ id: 'vid_1' }, { channelById: byId, folderChannelByVideoId: folderByVideo, videoChannelOverrides: overrides })?.channelId,
    'UC2222222222222222222222'
  );
  assert.equal(
    resolveVideoChannel({ id: 'vid_2' }, { channelById: byId, folderChannelByVideoId: folderByVideo, videoChannelOverrides: overrides }),
    null
  );
  assert.equal(
    resolveVideoChannel({ id: 'vid_3' }, { channelById: byId, folderChannelByVideoId: folderByVideo, videoChannelOverrides: overrides })?.channelId,
    'UC1111111111111111111111'
  );
});

test('resolveFolderMatchedChannel pins manual override even when same-named channel exists and override channel is not yet hydrated', () => {
  const wrongChannel = makeChannel({
    channelId: 'UC5rd6RBInFaUrILDaFRl-2g',
    title: 'Nicktendo',
    handle: '@Nicktendo',
  });
  const rightChannel = makeChannel({
    channelId: 'UCSK-enY0osHs43nB_qVNIVg',
    title: 'NICKtendo',
    handle: '@NICKtendoReviews',
  });

  // Override points to UCSK..., while only wrongChannel is loaded so far: must NEVER fall back to wrongChannel
  const pendingHydration = resolveFolderMatchedChannel('NICKtendo', {
    channels: [wrongChannel],
    channelById: new Map([[wrongChannel.channelId, wrongChannel]]),
    folderChannelOverrides: { nicktendo: rightChannel.channelId },
  });
  assert.equal(pendingHydration.isManualOverride, true);
  assert.equal(pendingHydration.channel, undefined);

  // Once both or rightChannel load, override resolves strictly to UCSK...
  const hydrated = resolveFolderMatchedChannel('NICKtendo', {
    channels: [wrongChannel, rightChannel],
    channelById: new Map([
      [wrongChannel.channelId, wrongChannel],
      [rightChannel.channelId, rightChannel],
    ]),
    folderChannelOverrides: { nicktendo: rightChannel.channelId },
  });
  assert.equal(hydrated.isManualOverride, true);
  assert.equal(hydrated.channel?.channelId, rightChannel.channelId);
});
