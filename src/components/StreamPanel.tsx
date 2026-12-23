import { useMemo, useRef, useState } from 'react';
import { EVENT_STARTS_AT, IS_MATCH, STREAM_PRESETS, type StreamPreset } from '../config';
import { useEvent } from '../eventStore';
import { useT } from '../hooks';
import { youtubeChannel, youtubeVideo, type Embed } from '../lib/streamLinks';
import { isPlayingTime, nextEventVideo, pickRecording, pickVideo, type EventVideo } from '../lib/streams';
import { selectRoundNo, useStore } from '../store';
import { CatchUpBar } from './CatchUpBar';

/**
 * What an event shows: a recording between the days, else the channel's live stream. `waiting`: neither, and YouTube
 * would only say that the video is unavailable. `asked`: the viewer wants the channel's stream all the same.
 */
const useEventVideo = (preset: StreamPreset, asked: boolean): { video?: string; waiting: boolean } => {
  const recording = useStore(s => (IS_MATCH ? undefined : pickRecording(s.streamFeeds[preset.channelId], EVENT_STARTS_AT, preset.exclude)));
  const playing = useEvent(s => Object.values(s.tours).some(t => isPlayingTime(t.rounds, Date.now())));
  // Until the rounds are known it cannot be told whether the channel is on the air.
  const ready = useEvent(s => s.ready);
  const paused = useStore(s => s.paused);
  const shown = useRef<EventVideo>(undefined);
  shown.current = nextEventVideo(shown.current, { channelId: preset.channelId, playing: playing || asked, recording: ready ? recording : undefined, paused });
  const { video, live } = shown.current;
  return { video, waiting: !IS_MATCH && !live && !video && (ready || Date.now() < EVENT_STARTS_AT) };
};

/** `live` is false in the views without the board: the video stays, the controls that act on the board go. */
export function StreamPanel({ live = true }: { live?: boolean }) {
  const t = useT();
  const streamId = useStore(s => s.settings.streamId);
  const hidden = useStore(s => s.settings.streamHidden);
  const paused = useStore(s => s.paused);
  const roundNo = useStore(selectRoundNo);
  const round = useStore(s => s.rounds.find(r => r.id === s.roundId));
  const feeds = useStore(s => s.streamFeeds);
  const setSetting = useStore(s => s.setSetting);
  const uncovered = useStore(s => s.streamUncovered);
  const setUncovered = useStore(s => s.setStreamUncovered);

  // A channel that is no longer listed (or a link of the viewer's own from an earlier version) falls back to the first one.
  const preset = STREAM_PRESETS.find(x => x.id === streamId) ?? STREAM_PRESETS[0];
  // The channel whose stream was opened by hand outside playing time.
  const [askedFor, setAskedFor] = useState<string>();
  const { video: eventVideo, waiting } = useEventVideo(preset, askedFor === preset.id);
  const embed = useMemo<Embed>(() => {
    const p = preset;
    // The exact video for this game when it is known or can be found, else whatever the channel is streaming live.
    const video = IS_MATCH ? (p.videos?.[roundNo] ?? pickVideo(feeds[p.channelId], roundNo, round, p.exclude)) : eventVideo;
    return video
      ? { src: youtubeVideo(video), url: `https://www.youtube.com/watch?v=${video}` }
      : { src: youtubeChannel(p.channelId), url: p.url };
  }, [preset, roundNo, round, feeds, eventVideo]);

  const covered = paused && !uncovered;

  return (
    <section className={`stream ${hidden ? 'is-hidden' : ''}`}>
      <div className="stream-top">
        <label className="stream-pick">
          <span className="eyebrow">{t.stream}</span>
          <select
            value={preset.id}
            onChange={e => {
              setSetting('streamId', e.target.value);
              if (hidden) setSetting('streamHidden', false);
            }}
          >
            {STREAM_PRESETS.map(p => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <button className="icon-btn" onClick={() => setSetting('streamHidden', !hidden)}>
          {hidden ? t.showStream : t.hideStream}
        </button>
      </div>

      {!hidden && (
        <div className={`player ${covered ? 'covered' : ''}`}>
          {covered ? (
            <div className="cover">
              {live && <CatchUpBar embedded />}
              <p className="cover-note">
                {t.streamCovered}{' '}
                <button className="link" onClick={() => setUncovered(true)}>
                  {t.showStreamAnyway}
                </button>
              </p>
            </div>
          ) : waiting ? (
            <div className="player-frame stream-wait">
              <p>{t.streamWaits.replace('{channel}', preset.label)}</p>
              <button className="btn" onClick={() => setAskedFor(preset.id)}>
                {t.openStreamNow}
              </button>
            </div>
          ) : (
            // The frame keeps the video 16:9 and rounds its corners; the video inside it is a plain rectangle.
            <div className="player-frame">
              <iframe
                key={embed.src}
                src={embed.src}
                title={t.stream}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
        </div>
      )}

    </section>
  );
}
