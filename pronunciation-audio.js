import { CLIP_LIMIT_SECONDS, RECORDING_LIMIT_MS, WAV_RATE } from './pronunciation-shared.js';

function record(stream) {
  const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks = [];
  const finished = new Promise(resolve => {
    recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
    recorder.addEventListener('stop', () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type }));
      chunks.length = 0;
    });
  });
  recorder.start();
  return { recorder, stop() { if (recorder.state !== 'inactive') recorder.stop(); return finished; } };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export class PronunciationCapture {
  constructor({ onText, onInterrupt, onLimit }) {
    this.onText = onText;
    this.onInterrupt = onInterrupt;
    this.onLimit = onLimit;
    this.clips = [];
    this.commits = [];
    this.items = new Map();
    this.abort = new AbortController();
  }

  async start(connect, target) {
    if (!globalThis.MediaRecorder || !globalThis.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('此浏览器无法录音。请在 HTTPS 页面中使用新版 Chrome、Edge 或 Safari。');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    this.abort.signal.throwIfAborted();
    const mic = this.stream.getAudioTracks()[0];
    mic.addEventListener('ended', () => this.onInterrupt('麦克风已中断。已收到的录音仍可播放。'));
    this.liveTrack = mic.clone();
    this.liveTrack.enabled = false;
    this.pc = new RTCPeerConnection();
    this.pc.addTrack(this.liveTrack, new MediaStream([this.liveTrack]));
    this.channel = this.pc.createDataChannel('oai-events');
    this.channel.addEventListener('message', event => this.handleEvent(event));
    const ready = new Promise(resolve => this.channel.addEventListener('open', resolve, { once: true }));
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    const sdp = await connect(this.pc.localDescription.sdp, this.abort.signal);
    this.abort.signal.throwIfAborted();
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
    await Promise.race([ready, wait(9000).then(() => { throw new Error('Realtime 连接超时。请重试。'); })]);
    this.abort.signal.throwIfAborted();
    this.channel.addEventListener('close', () => this.onInterrupt('实时转录连接中断。已收到的录音仍可播放。'));
    this.pc.addEventListener('connectionstatechange', () => {
      if (this.pc.connectionState === 'failed') this.onInterrupt('实时转录连接中断。');
    });
    this.full = record(this.stream);
    this.full.recorder.addEventListener('error', () => this.onInterrupt('录音被浏览器中断。'));
    this.openClip(target);
    this.limit = setTimeout(() => this.onLimit('已达到单次录音 3 分钟上限。'), RECORDING_LIMIT_MS);
  }

  openClip(target) {
    this.current = { target, capture: record(this.stream), elapsed: 0, started: performance.now(), transcript: '', final: false };
    this.current.capture.recorder.addEventListener('error', () => this.onInterrupt('句子录音被浏览器中断。'));
    this.liveTrack.enabled = true;
    this.clipLimit = setTimeout(() => this.onLimit('已达到单句 40 秒上限。'), (CLIP_LIMIT_SECONDS - 0.5) * 1000);
  }

  pause(paused) {
    const clip = this.current;
    if (!clip || !this.full) return;
    const action = paused ? 'pause' : 'resume';
    this.full.recorder[action]();
    clip.capture.recorder[action]();
    this.liveTrack.enabled = !paused;
    if (paused) {
      clip.elapsed += performance.now() - clip.started;
      clip.started = null;
      clearTimeout(this.clipLimit);
    } else {
      clip.started = performance.now();
      this.clipLimit = setTimeout(() => this.onLimit('已达到单句 40 秒上限。'), Math.max(0, (CLIP_LIMIT_SECONDS - 0.5) * 1000 - clip.elapsed));
    }
  }

  async closeClip() {
    const clip = this.current;
    this.current = null;
    if (!clip) return;
    clearTimeout(this.clipLimit);
    this.liveTrack.enabled = false;
    const length = clip.elapsed + (clip.started === null ? 0 : performance.now() - clip.started);
    const stopped = clip.capture.stop();
    delete clip.capture;
    this.clips.push(clip);
    if (length >= 250 && this.channel.readyState === 'open') {
      // Give the WebRTC media track time to deliver the tail before committing on the data channel.
      await wait(300);
      if (this.channel.readyState === 'open') {
        clip.commitId = `commit-${crypto.randomUUID()}`;
        this.commits.push(clip);
        try { this.channel.send(JSON.stringify({ type: 'input_audio_buffer.commit', event_id: clip.commitId })); }
        catch { this.commits.pop(); clip.failed = true; }
      }
    }
    clip.blob = await stopped;
  }

  async next(target) {
    await this.closeClip();
    this.abort.signal.throwIfAborted();
    this.openClip(target);
  }

  handleEvent(message) {
    let event;
    try { event = JSON.parse(message.data); } catch { return; }
    const types = ['delta', 'completed', 'failed'];
    const type = types.find(name => event.type === `conversation.item.input_audio_transcription.${name}`);
    if (event.type === 'input_audio_buffer.committed' || type) {
      const item = this.items.get(event.item_id) || { transcript: '' };
      this.items.set(event.item_id, item);
      if (event.type === 'input_audio_buffer.committed') item.clip = this.commits.shift();
      if (type === 'delta' && !item.final) item.transcript += event.delta || '';
      if (type === 'completed') { item.transcript = event.transcript || ''; item.final = true; }
      if (type === 'failed') item.failed = true;
      if (item.clip) Object.assign(item.clip, { transcript: item.transcript, final: !!item.final, failed: !!item.failed });
      if (type) this.onText(item.clip?.target || this.current?.target, item.transcript, !item.final);
    }
    if (event.type === 'error') {
      const index = this.commits.findIndex(clip => clip.commitId === event.error?.event_id);
      if (index >= 0) this.commits.splice(index, 1)[0].failed = true;
    }
  }

  async finish() {
    clearTimeout(this.limit);
    const original = this.full?.stop();
    await this.closeClip();
    const blob = await original;
    this.releaseMicrophone();
    for (let i = 0; i < 32 && this.channel?.readyState === 'open' &&
      this.clips.some(clip => clip.commitId && !clip.final && !clip.failed); i++) await wait(250);
    this.dispose();
    return { blob, clips: this.clips };
  }

  releaseMicrophone() {
    this.liveTrack?.stop();
    this.stream?.getTracks().forEach(track => track.stop());
  }

  dispose() {
    this.abort.abort();
    clearTimeout(this.clipLimit);
    clearTimeout(this.limit);
    this.channel?.close();
    this.pc?.close();
    this.releaseMicrophone();
  }
}

export async function wavBase64(blob) {
  const AudioContextType = globalThis.AudioContext || globalThis.webkitAudioContext;
  const context = new AudioContextType();
  let decoded;
  try { decoded = await context.decodeAudioData(await blob.arrayBuffer()); }
  finally { await context.close(); }
  if (decoded.duration > CLIP_LIMIT_SECONDS || decoded.duration < 0.25) throw new Error('请录制 0.25 至 40 秒的清晰语音。');
  const length = Math.floor(decoded.duration * WAV_RATE);
  const resampler = new OfflineAudioContext(1, length, WAV_RATE);
  const input = resampler.createBufferSource();
  input.buffer = decoded;
  input.connect(resampler.destination);
  input.start();
  const samples = (await resampler.startRendering()).getChannelData(0);
  const wav = new ArrayBuffer(44 + samples.length * 2);
  const d = new DataView(wav);
  function tag(offset, value) { [...value].forEach((char, i) => d.setUint8(offset + i, char.charCodeAt(0))); }
  tag(0, 'RIFF'); d.setUint32(4, wav.byteLength - 8, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, WAV_RATE, true); d.setUint32(28, WAV_RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  tag(36, 'data'); d.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => d.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([wav], { type: 'audio/wav' }));
  });
}
