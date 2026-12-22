import React, { useEffect, useState } from 'react';
import {
  Scissors,
  Video,
  Upload,
  Sparkles,
  Link,
  Captions,
  Download,
  Settings,
  Zap,
  Film,
  Clock,
  Play,
  WandSparkles,
  MonitorPlay
} from 'lucide-react';

export default function App() {
  const [video, setVideo] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [clipCount, setClipCount] = useState('5');
  const [clipLength, setClipLength] = useState('60');
  const [format, setFormat] = useState('9:16');
  const [captions, setCaptions] = useState(true);
  const [status, setStatus] = useState('Ready to create');

  function handleUpload(event) {
    const file = event.target.files[0];

    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setStatus('Please select a video file.');
      return;
    }

    setVideo({
      name: file.name,
      file: file,
      preview: URL.createObjectURL(file)
    });

    setStatus('Video selected successfully');
  }

  function handleCreate() {
    if (!video && !videoUrl.trim()) {
      setStatus('Please upload a video first.');
      return;
    }

    setStatus('Video engine will be connected in the next phase.');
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
            <Sparkles size={14} /> AI STUDIO
          </span>
          <div className="avatar">C</div>
        </div>
      </header>

      <main className="main-content">

        <section className="hero">
          <div className="hero-tag">
            <Zap size={15} /> YOUR AI VIDEO WORKSPACE
          </div>

          <h1>
            Turn long videos into
            <span> viral shorts.</span>
          </h1>

          <p>
            Upload your video, discover highlights and
            create multiple short-form videos.
          </p>
        </section>

        <section className="workspace">

          <div className="section-heading">
            <div>
              <h2>Video source</h2>
              <p>Start with a video file or supported link.</p>
            </div>
            <Film size={23} />
          </div>

          <label className="upload-box">
            <input
              type="file"
              accept="video/*"
              onChange={handleUpload}
              hidden
            />

            <div className="upload-icon">
              <Upload size={30} />
            </div>

            <h3>Upload your video</h3>
            <p>Tap to select an MP4 or other supported video</p>
            <span className="upload-button">Choose video</span>
          </label>

          {video && (
            <div className="video-selected">
              <Video size={20} />
              <div>
                <strong>{video.name}</strong>
                <p>Video selected</p>
              </div>
            </div>
          )}

          {video && (
            <video
              className="video-preview"
              src={video.preview}
              controls
              playsInline
            />
          )}

          <div className="or-divider">
            <span>OR IMPORT WITH LINK</span>
          </div>

          <div className="link-input">
            <Link size={19} />
            <input
              type="url"
              placeholder="Paste supported video link..."
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
            />
          </div>

        </section>

        <section className="settings-panel">

          <div className="section-heading">
            <div>
              <h2>AI clipping settings</h2>
              <p>Customize your short videos.</p>
            </div>
            <Settings size={23} />
          </div>

          <div className="settings-grid">

            <div className="setting">
              <label>Number of clips</label>
              <select
                value={clipCount}
                onChange={(e) => setClipCount(e.target.value)}
              >
                <option value="3">3 clips</option>
                <option value="5">5 clips</option>
                <option value="10">10 clips</option>
                <option value="15">15 clips</option>
              </select>
            </div>

            <div className="setting">
              <label>Clip duration</label>
              <select
                value={clipLength}
                onChange={(e) => setClipLength(e.target.value)}
              >
                <option value="30">30 seconds</option>
                <option value="60">60 seconds</option>
                <option value="90">90 seconds</option>
                <option value="180">3 minutes</option>
              </select>
            </div>

            <div className="setting">
              <label>Video format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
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
                <small>Add subtitles to your clips</small>
              </span>
            </div>

            <input
              type="checkbox"
              checked={captions}
              onChange={(e) => setCaptions(e.target.checked)}
            />
          </label>

          <button className="generate-button" onClick={handleCreate}>
            <Sparkles size={20} />
            Generate AI Shorts
          </button>

          <p className="status-text">{status}</p>

        </section>

        <section className="results-panel">

          <div className="section-heading">
            <div>
              <h2>Your generated clips</h2>
              <p>Your short videos will appear here.</p>
            </div>
            <MonitorPlay size={24} />
          </div>

          <div className="empty-state">
            <div className="empty-icon">
              <Film size={35} />
            </div>

            <h3>No clips yet</h3>
            <p>
              Upload a long video and start creating
              multiple short videos.
            </p>
          </div>

        </section>

      </main>

      <footer>
        <Scissors size={16} />
        <span>ClipSpark 2.0</span>
        <span>AI Video Studio</span>
      </footer>

    </div>
  );
}

