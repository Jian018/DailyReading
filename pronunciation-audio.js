import { CLIP_LIMIT_SECONDS, WAV_RATE } from './pronunciation-shared.js';

const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const SPEECH_RMS = 0.008;

function recorderFor(stream) {
  const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 64000 } : { audioBitsPerSecond: 64000 });
  const chunks = [];
  let size = 0;
  const finished = new Promise(resolve => {
    recorder.addEventListener('dataavailable', ({ data }) => {
      if (data.size) { size += data.size; chunks.push(data); }
    });
    recorder.addEventListener('stop', () => resolve(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type })), { once: true });
  });
  recorder.start(250);
  return { recorder, get size() { return size; }, stop() { if (recorder.state !== 'inactive') recorder.stop(); return finished; } };
}

export class PronunciationCapture {
  constructor({ onText, onMeter, onDiagnostics }) {
    Object.assign(this, { onText, onMeter, onDiagnostics });
    this.abort = new AbortController();
    this.items = new Map();
    this.eventIds = new Set();
    this.turns = [];
    this.pending = [];
    this.permission = 'prompt';
    this.packetStats = {};
    this.elapsed = 0;
  }

  async start(connect) {
    if (!globalThis.MediaRecorder || !navigator.mediaDevices?.getUserMedia || !Audio) {
      throw new Error('此浏览器无法录音。请在 HTTPS 页面使用新版 Chrome、Edge 或 Safari。');
    }
    // Construct and resume on the button gesture, before any permission or network awaits (especially Safari).
    this.audio = new Audio();
    void this.audio.resume().catch(() => {});
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.permission = 'granted';
    } catch (error) {
      this.permission = error.name === 'NotAllowedError' ? 'denied' : 'unavailable';
      this.diagnostics();
      throw error;
    }
    if (this.abort.signal.aborted) { this.stream.getTracks().forEach(track => track.stop()); this.abort.signal.throwIfAborted(); }
    this.track = this.stream.getAudioTracks()[0];
    if (!this.track || this.track.readyState !== 'live' || !this.track.enabled) throw new Error('未找到可用的麦克风音轨。');
    this.track.addEventListener('ended', () => { this.error = '麦克风音轨已中断。请结束并播放已录下的声音。'; this.diagnostics(); });
    for (const event of ['mute', 'unmute']) this.track.addEventListener(event, () => this.diagnostics());
    this.analyser = this.audio.createAnalyser();
    this.analyser.fftSize = 512;
    this.source = this.audio.createMediaStreamSource(this.stream);
    this.source.connect(this.analyser);
    this.samples = new Float32Array(this.analyser.fftSize);
    this.full = recorderFor(this.stream);
    this.runningSince = performance.now();
    this.full.recorder.addEventListener('error', () => { this.error = '浏览器录音中断。请结束并检查录音。'; this.diagnostics(); });
    this.timer = setInterval(() => this.sample(), 35);
    this.statsTimer = setInterval(() => void this.stats(), 500);
    this.diagnostics();
    if (connect) void this.connect(connect);
  }

  async connect(exchange) {
    try {
      this.pc = new RTCPeerConnection();
      this.sender = this.pc.addTrack(this.track, this.stream);
      this.channel = this.pc.createDataChannel('oai-events', { ordered: true });
      this.channel.addEventListener('message', event => this.handleEvent(event));
      this.channel.addEventListener('open', () => {
        this.connectedAt = this.time();
        this.diagnostics();
      });
      this.channel.addEventListener('close', () => this.diagnostics());
      this.pc.addEventListener('connectionstatechange', () => this.diagnostics());
      await this.pc.setLocalDescription(await this.pc.createOffer());
      this.abort.signal.throwIfAborted();
      const sdp = await exchange(this.pc.localDescription.sdp, this.abort.signal);
      this.abort.signal.throwIfAborted();
      await this.pc.setRemoteDescription({ type: 'answer', sdp });
      await wait(9000);
      if (!this.abort.signal.aborted && this.channel.readyState !== 'open') {
        this.error = 'OpenAI 数据通道尚未打开。完成后会尝试从录音补转。';
        this.diagnostics();
      }
    } catch (error) {
      if (!this.abort.signal.aborted) { this.error = error.message; this.diagnostics(); }
    }
  }

  time() { return this.elapsed + (this.runningSince == null ? 0 : (performance.now() - this.runningSince) / 1000); }

  sample() {
    this.analyser.getFloatTimeDomainData(this.samples);
    const rms = Math.sqrt(this.samples.reduce((sum, value) => sum + value * value, 0) / this.samples.length);
    this.rms = this.track.enabled && !this.track.muted ? rms : 0;
    this.onMeter?.(this.samples, this.rms, this.time());
    if (this.paused || this.muted || this.finishing) return;
    const now = this.time();
    if (this.rms >= SPEECH_RMS) {
      this.speechStart ??= Math.max(this.lastBoundary || 0, now - 0.2);
      this.lastSpeech = now;
      this.heard = true;
    }
    if (this.speechStart != null && (now - this.lastSpeech >= 0.8 || now - this.speechStart >= 27)) this.commit(now);
  }

  commit(end = this.time()) {
    if (this.speechStart == null || this.lastSpeech - this.speechStart < 0.10) return;
    const turn = { start: this.speechStart, end, transcript: '', final: false };
    this.turns.push(turn);
    this.speechStart = null;
    this.lastBoundary = end;
    // A segment that began before WebRTC opened must use its complete local recording.
    turn.partialTransport = this.connectedAt == null || turn.start < this.connectedAt;
    if (this.channel?.readyState === 'open') {
      turn.commitId = crypto.randomUUID();
      this.pending.push(turn);
      try { this.channel.send(JSON.stringify({ type: 'input_audio_buffer.commit', event_id: turn.commitId })); }
      catch { this.pending.pop(); turn.failed = true; }
    }
    this.onText?.(this.transcript());
  }

  handleEvent(message) {
    let event;
    try { event = JSON.parse(message.data); } catch { return; }
    if (typeof event?.type !== 'string') return;
    if (event.event_id && this.eventIds.has(event.event_id)) return;
    if (event.event_id) this.eventIds.add(event.event_id);
    const prefix = 'conversation.item.input_audio_transcription.';
    if (event.type === 'input_audio_buffer.committed' || event.type.startsWith(prefix)) {
      if (!event.item_id) return;
      this.lastEvent = event.type;
      const item = this.items.get(event.item_id) || { id: event.item_id, transcript: '' };
      this.items.set(event.item_id, item);
      if (event.type === 'input_audio_buffer.committed' && !item.turn) {
        item.turn = this.pending.shift();
        item.previous = event.previous_item_id;
        if (item.turn) item.turn.itemId = item.id;
      }
      if (event.type === prefix + 'delta' && !item.final) item.transcript += event.delta || '';
      if (event.type === prefix + 'completed') { item.transcript = event.transcript || ''; item.final = true; }
      if (event.type === prefix + 'failed') { item.failed = true; this.error = event.error?.message || 'OpenAI 转录失败。'; }
      if (item.turn) Object.assign(item.turn, { transcript: item.transcript, final: !!item.final, failed: !!item.failed });
      this.onText?.(this.transcript());
    } else if (event.type === 'error') {
      this.error = event.error?.message || 'OpenAI Realtime error.';
      const index = this.pending.findIndex(turn => turn.commitId === event.error?.event_id);
      if (index >= 0) this.pending.splice(index, 1)[0].failed = true;
    }
    this.diagnostics();
  }

  transcript() {
    // Commits are made on one ordered control channel. Results may arrive before their acknowledgements.
    const assigned = this.turns.map(turn => turn.transcript).filter(Boolean);
    const unmatched = [...this.items.values()].filter(item => !item.turn && item.transcript);
    const ordered = [];
    while (unmatched.length) {
      const index = unmatched.findIndex(item => !unmatched.some(other => other.id === item.previous));
      ordered.push(unmatched.splice(Math.max(index, 0), 1)[0].transcript);
    }
    return [...assigned, ...ordered].join(' ');
  }

  mute(value) {
    this.muted = value;
    this.track.enabled = !value && !this.paused;
    this.diagnostics();
  }

  pause(value) {
    if (value) {
      this.elapsed = this.time();
      this.runningSince = null;
      this.full.recorder.pause();
    } else {
      this.full.recorder.resume();
      this.runningSince = performance.now();
    }
    this.paused = value;
    this.track.enabled = !value && !this.muted;
    this.diagnostics();
  }

  async stats() {
    try {
      const report = await this.pc?.getStats();
      report?.forEach(stat => {
        if (stat.type === 'outbound-rtp' && (stat.kind === 'audio' || stat.mediaType === 'audio')) {
          this.packetStats = { packets: stat.packetsSent, bytes: stat.bytesSent };
        }
      });
    } catch { /* Some browsers stop reporting when the connection closes. */ }
    this.diagnostics();
  }

  diagnostics() {
    const track = this.track;
    this.onDiagnostics?.({
      permission: this.permission, microphone: track?.label,
      track: track ? [track.readyState, track.enabled ? 'enabled' : 'disabled', track.muted ? 'muted' : 'unmuted'].join(' · ') : null,
      audioContext: this.audio?.state, rms: this.rms, recorder: this.full?.recorder.state,
      connection: this.pc?.connectionState, channel: this.channel?.readyState,
      packets: this.packetStats.packets, bytes: this.packetStats.bytes, size: this.full?.size,
      event: this.lastEvent, error: this.error, heard: this.heard, elapsed: this.time(), muted: this.muted, paused: this.paused
    });
  }

  async finish() {
    this.finishing = true;
    const duration = this.time();
    this.elapsed = duration;
    this.runningSince = null;
    if (this.track) this.track.enabled = false;
    clearInterval(this.timer);
    const original = this.full?.stop();
    // Media is RTP, while commit is SCTP. Let the final audio packets reach OpenAI before committing.
    if (this.channel?.readyState === 'open') await wait(450);
    this.commit(duration);
    const blob = await original;
    this.track?.stop();
    for (let i = 0; i < 50 && this.channel?.readyState === 'open' &&
      this.turns.some(turn => turn.commitId && !turn.final && !turn.failed); i++) await wait(250);
    await this.stats();
    this.dispose();
    return { blob, turns: this.turns, duration };
  }

  dispose() {
    this.abort.abort();
    clearInterval(this.timer);
    clearInterval(this.statsTimer);
    if (this.full?.recorder.state !== 'inactive') this.full?.stop();
    this.channel?.close();
    this.pc?.close();
    this.stream?.getTracks().forEach(track => track.stop());
    void this.audio?.close().catch(() => {});
  }
}

export async function decodeRecording(blob) {
  const context = new Audio();
  try { return await context.decodeAudioData(await blob.arrayBuffer()); }
  finally { await context.close(); }
}

export async function wavClip(decoded, start = 0, end = decoded.duration) {
  const length = Math.floor((Math.min(end, decoded.duration) - start) * WAV_RATE);
  if (length < WAV_RATE / 4 || length > WAV_RATE * CLIP_LIMIT_SECONDS) throw new Error('每段分析需要 0.25 至 40 秒的录音。');
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const resampler = new Offline(1, length, WAV_RATE);
  const input = resampler.createBufferSource();
  input.buffer = decoded;
  input.connect(resampler.destination);
  input.start(0, start);
  const samples = (await resampler.startRendering()).getChannelData(0);
  const wav = new ArrayBuffer(44 + samples.length * 2);
  const d = new DataView(wav);
  function tag(offset, value) { [...value].forEach((char, i) => d.setUint8(offset + i, char.charCodeAt(0))); }
  tag(0, 'RIFF'); d.setUint32(4, wav.byteLength - 8, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, WAV_RATE, true); d.setUint32(28, WAV_RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  tag(36, 'data'); d.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => d.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true));
  return new Blob([wav], { type: 'audio/wav' });
}

export function wavBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
