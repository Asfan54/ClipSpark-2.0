
import React, { useEffect, useRef, useState } from 'react';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import {
  Scissors, Video, Upload, Sparkles, Link,
  Captions, Download, Settings, Zap, Film,
  MonitorPlay
} from 'lucide-react';

import './style.css';

let engine = null;
let engineLoading = null;

async function loadEngine(setStatus) {
  if (engine) return engine;
  if (engineLoading) return engineLoading;

  engineLoading = (async () => {
    setStatus('Loading video engine...');

    const ffmpeg = new FFmpeg();

    ffmpeg.on('log', ({ message }) => {
      console.log('FFmpeg:', message);
    });

    const baseURL =
      'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';

    await ffmpeg.load({
      coreURL: await toBlobURL(
        `${baseURL}/ffmpeg-core.js`,
        'text/javascript'
      ),
      wasmURL: await toBlobURL(
        `${baseURL}/ffmpeg-core.wasm`,
        'application/wasm'
      )
    });

    engine = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await engineLoading;
  } catch (error) {
    engineLoading = null;
    throw error;
  }
}

async function makeClips({
  file,
  duration,
  count,
  clipLength,
  format,
  setProgress,
  setStatus
}) {
  const ffmpeg = await loadEngine(setStatus);

  setStatus('Loading your video...');
  await ffmpeg.writeFile('input.mp4', await fetchFile(file));

  const actualLength = Math.min(clipLength, duration);

  // Avoid producing duplicate clips.
  const actualCount = Math.min(
    count,
    Math.max(1, Math.floor(duration / actualLength))
  );

  const maxStart = Math.max(0, duration - actualLength);

  const dimensions = {
    '9:16': '720:1280',
    '16:9': '1280:720',
    '1:1': '1080:1080'
  };

  const [width, height] = dimensions[format].split(':');

  const output = [];

  try {
    for (let i = 0; i < actualCount; i++) {
      const start = actualCount === 1
        ? 0
        : maxStart * i / (actualCount - 1);

      const filename = `clip-${i + 1}.mp4`;

      setStatus(`Creating clip ${i + 1} of ${actualCount}...`);

      const filter =
        `scale=${width}:${height}:force_original_aspect_ratio=increase,` +
        `crop=${width}:${height}`;

      await ffmpeg.exec([
        '-ss', start.toFixed(2),
        '-i', 'input.mp4',
        '-t', actualLength.toString(),
        '-map', '0:v:0',
        '-map', '0:a:0?',
        '-vf', filter,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '23',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-movflags', '+faststart',
        '-y', filename
      ]);

      const data = await ffmpeg.readFile(filename);

      const blob = new Blob([data], {
        type: 'video/mp4'
      });

      output.push({
        name: `ClipSpark-${i + 1}.mp4`,
        blob,
        url: URL.createObjectURL(blob)
      });

      await ffmpeg.deleteFile(filename);

      setProgress(Math.round(
        ((i + 1) / actualCount) * 100
      ));
    }
  } finally {
    await ffmpeg.deleteFile('input.mp4').catch(() => {});
  }

  return output;
}

export default function App() {
  const [video, setVideo] = useState(null);
  const [duration, setDuration] = useState(0);
  const [clipCount, setClipCount] = useState('3');
  const [clipLength, setClipLength] = useState('10');
  const [format, setFormat] = useState('9:16');
  const [captions, setCaptions] = useState(true);
  const [clips, setClips] = useState([]);
  const [progress, setProgress] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState('Ready to create');

  const videoRef = useRef(null);

  useEffect(() => {
    return () => {
      if (video?.preview) {
        URL.revokeObjectURL(video.preview);
      }
      clips.forEach(clip => URL.revokeObjectURL(clip.url));
    };
  }, [video, clips]);

  function handleUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setStatus('Please select a valid video file.');
      return;
    }

    if (video?.preview) {
      URL.revokeObjectURL(video.preview);
    }

    clips.forEach(clip => URL.revokeObjectURL(clip.url));

    setClips([]);
    setProgress(0);
    setDuration(0);

    setVideo({
      file,
      name: file.name,
      preview: URL.createObjectURL(file)
    });

    setStatus('Video selected. Loading details...');
  }

  async function handleGenerate() {
    if (!video || processing) {
      setStatus('Please upload a video first.');
      return;
    }

    const mediaDuration = videoRef.current?.duration || duration;

    if (!Number.isFinite(mediaDuration) || mediaDuration <= 0) {
      setStatus('Wait for the video to finish loading.');
      return;
    }

    if (mediaDuration < Number(clipLength)) {
      setStatus(
        'Video is shorter than the selected clip duration. Choose a shorter duration.'
      );
      return;
    }

    setProcessing(true);
    setProgress(0);

    clips.forEach(clip => URL.revokeObjectURL(clip.url));
    setClips([]);

    try {
      const result = await makeClips({
        file: video.file,
        duration: mediaDuration,
        count: Number(clipCount),
        clipLength: Number(clipLength),
        format,
        setProgress,
        setStatus
      });

      setClips(result);
      setStatus(`Successfully created ${result.length} MP4 clips!`);
    } catch (error) {
      console.error(error);
      setStatus(
        'Video processing failed. Try a smaller MP4 and reload the page.'
      );
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">
          <div className="logo-icon">
            <Scissors size={23} />
          </div>
          <span>ClipSpark<span className="logo-version"> 2.0</span></span>
        </div>

        <div className="nav-right">
          <span className="pro-label">
            <Sparkles size={14} /> VIDEO STUDIO
          </span>
          <div className="avatar">C</div>
        </div>
      </header>

      <main className="main-content">
        <section className="hero">
          <div className="hero-tag">
            <Zap size={15} /> YOUR VIDEO WORKSPACE
          </div>

          <h1>
            Turn long videos into
            <span> viral shorts.</span>
          </h1>

          <p>
            Create multiple short videos from your uploaded MP4.
          </p>
        </section>

        <section className="workspace">
          <div className="section-heading">
            <div>
              <h2>Video source</h2>
              <p>Upload a video to begin.</p>
            </div>
            <Film size={23} />
          </div>

          <label className="upload-box">
            <input
              type="file"
              accept="video/*"
              onChange={handleUpload}
              disabled={processing}
              hidden
            />

            <div className="upload-icon">
              <Upload size={30} />
            </div>

            <h3>Upload your video</h3>
            <p>Select an MP4 or another supported video</p>
            <span className="upload-button">Choose video</span>
          </label>

          {video && (
            <>
              <div className="video-selected">
                <Video size={20} />
                <div>
                  <strong>{video.name}</strong>
                  <p>Video selected</p>
                </div>
              </div>

              <video
                ref={videoRef}
                className="video-preview"
                src={video.preview}
                controls
                playsInline
                onLoadedMetadata={event => {
                  setDuration(event.currentTarget.duration);
                  setStatus('Video ready!');
                }}
              />
            </>
          )}

          <div className="or-divider">
            <span>LINK IMPORT COMING LATER</span>
          </div>

          <div className="link-input">
            <Link size={19} />
            <input
              disabled
              placeholder="Supported video links coming soon..."
            />
          </div>
        </section>

        <section className="settings-panel">
          <div className="section-heading">
            <div>
              <h2>Video clipping settings</h2>
              <p>Customize your clips.</p>
            </div>
            <Settings size={23} />
          </div>

          <div className="settings-grid">
            <div className="setting">
              <label>Number of clips</label>
              <select
                value={clipCount}
                onChange={e => setClipCount(e.target.value)}
                disabled={processing}
              >
                <option value="2">2 clips</option>
                <option value="3">3 clips</option>
                <option value="5">5 clips</option>
                <option value="10">10 clips</option>
              </select>
            </div>

            <div className="setting">
              <label>Clip duration</label>
              <select
                value={clipLength}
                onChange={e => setClipLength(e.target.value)}
                disabled={processing}
              >
                <option value="10">10 seconds</option>
                <option value="15">15 seconds</option>
                <option value="30">30 seconds</option>
                <option value="60">60 seconds</option>
              </select>
            </div>

            <div className="setting">
              <label>Video format</label>
              <select
                value={format}
                onChange={e => setFormat(e.target.value)}
                disabled={processing}
              >
                <option value="9:16">9:16 Portrait</option>
                <option value="16:9">16:9 Landscape</option>
                <option value="1:1">1:1 Square</option>
              </select>
            </div>
          </div>

          <label className="toggle-setting">
            <div>
              <Captions size={20} />
              <span>
                <strong>Automatic captions</strong>
                <small>Coming in a future update</small>
              </span>
            </div>

            <input
              type="checkbox"
              checked={captions}
              onChange={e => setCaptions(e.target.checked)}
              disabled={processing}
            />
          </label>

          <button
            className="generate-button"
            onClick={handleGenerate}
            disabled={processing}
          >
            <Sparkles size={20} />
            {processing ? 'Processing...' : 'Generate Shorts'}
          </button>

          <p className="status-text">{status}</p>

          {processing && (
            <>
              <div style={{
                height: 9,
                background: '#302b3d',
                borderRadius: 20,
                overflow: 'hidden'
              }}>
                <div style={{
                  height: '100%',
                  width: `${progress}%`,
                  background: '#9333ea',
                  transition: 'width .3s'
                }} />
              </div>
              <p>{progress}% complete</p>
            </>
          )}

          <p className="status-text">
            Clips are created from evenly spaced sections, not AI-selected highlights.
          </p>
        </section>

        <section className="results-panel">
          <div className="section-heading">
            <div>
              <h2>Your generated clips</h2>
              <p>{clips.length} clips created</p>
            </div>
            <MonitorPlay size={24} />
          </div>

          {clips.length === 0 ? (
            <div className="empty-state">
              <Film size={35} />
              <h3>No clips yet</h3>
              <p>Your generated videos will appear here.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 20 }}>
              {clips.map((clip, index) => (
                <div
                  key={clip.name}
                  style={{
                    padding: 16,
                    border: '1px solid #393044',
                    borderRadius: 14
                  }}
                >
                  <h3>Clip {index + 1}</h3>

                  <video
                    src={clip.url}
                    controls
                    playsInline
                    style={{
                      width: '100%',
                      borderRadius: 10
                    }}
                  />

                  <p>{clip.name}</p>

                  <a
                    href={clip.url}
                    download={clip.name}
                    className="upload-button"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      textDecoration: 'none'
                    }}
                  >
                    <Download size={17} />
                    Download MP4
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <footer>
        <Scissors size={16} />
        ClipSpark 2.0
      </footer>
    </div>
  );
}
