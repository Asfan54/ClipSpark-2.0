
import React, { useEffect, useRef, useState } from 'react';
import {
  Scissors, Video, Upload, Sparkles, Download,
  Film, MonitorPlay, LoaderCircle
} from 'lucide-react';
import './style.css';

const API = 'https://clipspark-backend-0m0n.onrender.com';

export default function App() {
  const [video, setVideo] = useState(null);
  const [preview, setPreview] = useState('');
  const [clips, setClips] = useState([]);
  const [progress, setProgress] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState('Ready to create');
  const [jobId, setJobId] = useState('');
  const previewRef = useRef('');

  useEffect(() => {
    return () => {
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
      }
    };
  }, []);

  function handleUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setStatus('Please select a valid video.');
      return;
    }

    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
    }

    const url = URL.createObjectURL(file);
    previewRef.current = url;

    setVideo(file);
    setPreview(url);
    setClips([]);
    setProgress(0);
    setJobId('');
    setStatus('Video selected. Ready to upload.');
  }

  async function handleGenerate() {
    if (!video || processing) {
      setStatus('Please select a video first.');
      return;
    }

    setProcessing(true);
    setProgress(0);
    setClips([]);
    setJobId('');

    try {
      setStatus('Uploading video to ClipSpark server...');

      const form = new FormData();
      form.append('file', video);

      const uploadResponse = await fetch(`${API}/upload`, {
        method: 'POST',
        body: form
      });

      if (!uploadResponse.ok) {
        throw new Error(`Upload failed: ${uploadResponse.status}`);
      }

      const uploadData = await uploadResponse.json();

      if (!uploadData.job_id) {
        throw new Error('Server did not return a job ID.');
      }

      const id = uploadData.job_id;
      setJobId(id);
      setStatus('Upload complete. Processing your video...');

      let completed = false;

      for (let attempt = 0; attempt < 180; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 3000));

        const response = await fetch(
          `${API}/jobs/${encodeURIComponent(id)}`
        );

        if (!response.ok) {
          throw new Error('Could not check processing status.');
        }

        const data = await response.json();

        setProgress(
          Math.max(0, Math.min(100, Number(data.progress) || 0))
        );

        if (data.status === 'completed') {
          const results = (data.clips || []).map((clip, index) => ({
            name: clip.name || `clip-${index + 1}.mp4`,
            url: new URL(clip.url, API).href
          }));

          if (results.length === 0) {
            throw new Error('Processing finished, but no clips were returned.');
          }

          setClips(results);
          setProgress(100);
          setStatus(`Successfully created ${results.length} MP4 clips!`);
          completed = true;
          break;
        }

        if (data.status === 'failed' || data.status === 'error') {
          throw new Error(data.message || 'Video processing failed.');
        }

        setStatus(
          data.status === 'checking'
            ? 'Creating your video clips...'
            : 'Your video is in the processing queue...'
        );
      }

      if (!completed) {
        throw new Error('Processing is taking too long. Check again later.');
      }
    } catch (error) {
      console.error(error);
      setStatus(error.message || 'Something went wrong. Please try again.');
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">
          <div className="logo-icon"><Scissors size={23} /></div>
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
            <Sparkles size={15} /> YOUR VIDEO WORKSPACE
          </div>
          <h1>
            Turn long videos into
            <span> viral shorts.</span>
          </h1>
          <p>Upload a video and create multiple short MP4 clips.</p>
        </section>

        <section className="workspace">
          <div className="section-heading">
            <div>
              <h2>Video source</h2>
              <p>Choose a video to get started.</p>
            </div>
            <Film size={23} />
          </div>

          <label className="upload-box">
            <input
              type="file"
              accept="video/mp4,video/*"
              onChange={handleUpload}
              disabled={processing}
              hidden
            />
            <div className="upload-icon"><Upload size={30} /></div>
            <h3>Upload your video</h3>
            <p>Select an MP4 or another supported video.</p>
            <span className="upload-button">Choose video</span>
          </label>

          {video && (
            <>
              <div className="video-selected">
                <Video size={20} />
                <div>
                  <strong>{video.name}</strong>
                  <p>{(video.size / (1024 * 1024)).toFixed(1)} MB</p>
                </div>
              </div>
              <video
                className="video-preview"
                src={preview}
                controls
                playsInline
              />
            </>
          )}
        </section>

        <section className="settings-panel">
          <div className="section-heading">
            <div>
              <h2>Server video engine</h2>
              <p>Videos are processed on the ClipSpark server.</p>
            </div>
            <MonitorPlay size={23} />
          </div>

          <div className="empty-state">
            <Sparkles size={30} />
            <h3>Automatic clip generation</h3>
            <p>
              The current server configuration creates three clips
              from evenly spaced sections of your video.
            </p>
          </div>

          <button
            className="generate-button"
            onClick={handleGenerate}
            disabled={processing || !video}
          >
            {processing
              ? <LoaderCircle size={20} />
              : <Sparkles size={20} />}
            {processing ? 'Processing...' : 'Generate Shorts'}
          </button>

          <p className="status-text">{status}</p>

          {(processing || progress > 0) && (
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

          {jobId && (
            <p className="status-text">
              Job ID: {jobId}
            </p>
          )}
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
