// script.js - Detector de notas usando Web Audio API
// Pronto para GitHub Pages (HTTPS)

// ================= CONFIGURAÇÕES =================
const MIN_FREQUENCY = 50;     // Hz
const MAX_FREQUENCY = 2000;   // Hz
let RMS_THRESHOLD = 0.002;    // Ajuste conforme o microfone

// ================= VARIÁVEIS =================
let audioContext = null;
let analyser = null;
let sourceNode = null;
let mediaStream = null;
let rafId = null;

const captureBtn = document.getElementById('captureBtn');
const freqEl = document.getElementById('freq');
const noteEl = document.getElementById('note');
const statusEl = document.getElementById('status');

// ================= EVENTO PRINCIPAL =================
captureBtn.addEventListener('click', async () => {
  if (audioContext) {
    stopCapture();
    return;
  }

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    console.error(err);
    statusEl.textContent = 'Status: permissão negada ou erro no microfone';
    return;
  }

  startCapture(mediaStream);
});

// ================= FUNÇÕES =================
function startCapture(stream) {
  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 8192;

  sourceNode = audioContext.createMediaStreamSource(stream);
  sourceNode.connect(analyser);

  setButton(true);
  statusEl.textContent = 'Status: capturando áudio';
  update();
}

function stopCapture() {
  cancelAnimationFrame(rafId);
  sourceNode?.disconnect();
  analyser?.disconnect();
  audioContext?.close();
  mediaStream?.getTracks().forEach(t => t.stop());

  audioContext = null;
  analyser = null;
  sourceNode = null;

  setButton(false);
  freqEl.textContent = '—';
  noteEl.textContent = '—';
  statusEl.textContent = 'Status: parado';
}

function setButton(recording) {
  captureBtn.textContent = '';
  const mic = document.createElement('span');
  mic.className = 'microphone';
  mic.textContent = recording ? '🎙️' : '🎤';

  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = recording ? 'Parar captura' : 'Clique aqui para capturar o som';

  captureBtn.appendChild(mic);
  captureBtn.appendChild(label);
}

// ================= LOOP PRINCIPAL =================
function update() {
  const buffer = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(buffer);

  let sum = 0;
  for (let i = 0; i < buffer.length; i++) sum += buffer[i] ** 2;
  const rms = Math.sqrt(sum / buffer.length);

  if (rms > RMS_THRESHOLD) {
    let freq = detectPitch(buffer, audioContext.sampleRate);
    if (!freq) freq = detectPitchFFT(audioContext.sampleRate);

    if (freq) {
      const note = frequencyToNote(freq);
      freqEl.textContent = freq.toFixed(1);
      noteEl.textContent = `${note.name}${note.octave} (${note.cents.toFixed(1)}¢)`;
      statusEl.textContent = 'Status: detectando';
    } else {
      statusEl.textContent = 'Status: não foi possível determinar a frequência';
    }
  } else {
    statusEl.textContent = 'Status: sem sinal claro';
  }

  rafId = requestAnimationFrame(update);
}

// ================= AUTOCORRELAÇÃO =================
function detectPitch(buffer, sampleRate) {
  const size = buffer.length;
  const windowed = new Float32Array(size);

  for (let i = 0; i < size; i++) {
    const w = 0.5 * (1 - Math.cos(2 * Math.PI * i / (size - 1)));
    windowed[i] = buffer[i] * w;
  }

  const corr = new Float32Array(size);
  for (let lag = 0; lag < size; lag++) {
    let sum = 0;
    for (let i = 0; i < size - lag; i++) {
      sum += windowed[i] * windowed[i + lag];
    }
    corr[lag] = sum;
  }

  if (corr[0] === 0) return null;
  for (let i = 0; i < size; i++) corr[i] /= corr[0];

  const minLag = Math.floor(sampleRate / MAX_FREQUENCY);
  const maxLag = Math.ceil(sampleRate / MIN_FREQUENCY);

  let bestLag = -1;
  let bestVal = 0;

  for (let i = minLag; i <= maxLag; i++) {
    if (corr[i] > bestVal) {
      bestVal = corr[i];
      bestLag = i;
    }
  }

  if (bestVal < 0.25 || bestLag < 0) return null;

  return sampleRate / bestLag;
}

// ================= FFT FALLBACK =================
function detectPitchFFT(sampleRate) {
  const spectrum = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(spectrum);

  let bestIndex = -1;
  let bestValue = -Infinity;

  for (let i = 0; i < spectrum.length; i++) {
    const freq = i * sampleRate / analyser.fftSize;
    if (freq < MIN_FREQUENCY || freq > MAX_FREQUENCY) continue;
    if (spectrum[i] > bestValue) {
      bestValue = spectrum[i];
      bestIndex = i;
    }
  }

  if (bestValue < -80 || bestIndex < 0) return null;
  return bestIndex * sampleRate / analyser.fftSize;
}

// ================= FREQUÊNCIA → NOTA =================
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function frequencyToNote(freq) {
  const midi = 69 + 12 * Math.log2(freq / 440);
  const rounded = Math.round(midi);
  const cents = (midi - rounded) * 100;
  const noteIndex = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;

  return {
    name: NOTE_NAMES[noteIndex],
    octave,
    cents
  };
}

// ================= COMPATIBILIDADE =================
if (!navigator.mediaDevices?.getUserMedia) {
  statusEl.textContent = 'Status: navegador não compatível';
  captureBtn.disabled = true;
}
