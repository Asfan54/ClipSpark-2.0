
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

let ffmpeg;

async function loadEngine(onProgress) {
  if (!ffmpeg) {
    ffmpeg = new FFmpeg();

    ffmpeg.on('progress', ({ progress }) => {
      if (onProgress) {
        onProgress(Math.round(progress * 100));
      }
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
  }

  return ffmpeg;
}

export async function createClips(
  file,
  durationSeconds,
  clipCount,
  clipDuration,
  onProgress
) {
  const engine = await loadEngine(onProgress);

  const inputName = 'input.mp4';

  await engine.writeFile(inputName, await fetchFile(file));

  const count = Math.max(
    1,
    Math.min(clipCount, Math.floor(durationSeconds / 1))
  );

  const length = Math.min(clipDuration, durationSeconds);
  const maxStart = Math.max(0, durationSeconds - length);

  const clips = [];

  for (let i = 0; i < count; i++) {
    const start = count === 1
      ? 0
      : (maxStart * i) / (count - 1);

    const outputName = `clip-${i + 1}.mp4`;

    await engine.exec([
      '-ss', start.toFixed(2),
      '-i', inputName,
      '-t', length.toString(),
      '-map', '0:v:0',
      '-map', '0:a:0?',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-crf', '23',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      '-y', outputName
    ]);

    const data = await engine.readFile(outputName);

    const blob = new Blob([data], {
      type: 'video/mp4'
    });

    clips.push({
      name: `ClipSpark-${i + 1}.mp4`,
      url: URL.createObjectURL(blob),
      blob
    });

    await engine.deleteFile(outputName);

    if (onProgress) {
      onProgress(Math.round(((i + 1) / count) * 100));
    }
  }

  await engine.deleteFile(inputName);

  return clips;
}
