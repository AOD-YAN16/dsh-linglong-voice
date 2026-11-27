window.__ModuleLoader__.load({
  id: 'dsh-linglong-voice',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const SILENCE_MS = 1250;
    const START_RMS = 0.02;
    const MAX_UTTERANCE_MS = 30000;

    /** Encode mono float samples as 16 kHz PCM16 WAV, the format the Host accepts. */
    function encodeWave(samples) {
      const bytes = new Uint8Array(44 + samples.length * 2);
      const view = new DataView(bytes.buffer);
      const text = (at, value) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i); };
      text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, 16000, true); view.setUint32(28, 32000, true);
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data');
      view.setUint32(40, samples.length * 2, true);
      for (let i = 0; i < samples.length; i++) {
        const value = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      }
      return bytes;
    }

    function toBase64(bytes) {
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      }
      return btoa(text);
    }

    /** Decode the browser recording and resample it to the 16 kHz mono WAV the provider expects. */
    async function toWave(blob) {
      const context = new AudioContext();
      try {
        const decoded = await context.decodeAudioData(await blob.arrayBuffer());
        const frames = Math.max(1, Math.floor(Math.min(decoded.duration, 30) * 16000));
        const offline = new OfflineAudioContext(1, frames, 16000);
        const source = offline.createBufferSource();
        source.buffer = decoded;
        source.connect(offline.destination);
        source.start();
        const rendered = await offline.startRendering();
        return encodeWave(rendered.getChannelData(0));
      } finally {
        context.close().catch(() => {});
      }
    }

    const RATE_KEY = 'linglong-voice.rate';
    const DEFAULT_RATE = 1.35;
    const VOICE_KEY = 'linglong-voice.voice';
    const DEFAULT_VOICE = 'multi_female_tuanzi_v3_uranus_bigtts';
    const VOICE_OPTIONS = [
      { id: 'multi_female_tuanzi_v3_uranus_bigtts', label: '团子·女声' },
      { id: 'multi_female_vv_v3_uranus_bigtts', label: 'Vivi·女声' },
      { id: 'multi_female_xiaohe_v3_uranus_bigtts', label: '小何·女声' },
      { id: 'multi_female_qinqienv_v3_uranus_bigtts', label: '亲切女声' },
      { id: 'multi_female_qiaopinv_v3_uranus_bigtts', label: '俏皮女声' },
      { id: 'multi_female_gufengshaoyu_v3_uranus_bigtts', label: '古风少御' },
      { id: 'multi_female_xiaoxue_v3_uranus_bigtts', label: '儿童绘本' },
      { id: 'multi_female_jietingkefu_wanjun_v3_uranus_bigtts', label: '客服婉君' },
      { id: 'multi_female_wenroucuishou_lingling_v3_uranus_bigtts', label: '外呼凌凌' },
      { id: 'multi_male_m191_v3_uranus_bigtts', label: '云舟·男声' },
      { id: 'multi_male_taocheng_v3_uranus_bigtts', label: '小天·男声' },
      { id: 'multi_male_dongfanghaoran_v3_uranus_bigtts', label: '东方浩然' },
      { id: 'multi_male_ruyaqingnian_v3_uranus_bigtts', label: '儒雅青年' },
      { id: 'multi_male_liufei2_v3_uranus_bigtts', label: '刘飞·男声' },
      { id: 'multi_male_aojiaobazong_v3_uranus_bigtts', label: '傲娇霸总' },
      { id: 'multi_male_liangsangmengzai_v3_uranus_bigtts', label: '亮嗓萌仔' },
      { id: 'multi_male_tiancaitongsheng_v3_uranus_bigtts', label: '天才童声' },
      { id: 'multi_male_naiqimengwa_v3_uranus_bigtts', label: '奶气萌娃' },
    ];
    const player = { audio: null, cancelled: false, settle: null, token: 0 };

    function stopSpeech() {
      player.cancelled = true;
      // Invalidate any playback loop still awaiting a chunk.
      player.token += 1;
      if (player.audio) {
        try { player.audio.pause(); } catch (error) { /* already stopped */ }
        player.audio = null;
      }
      if (typeof player.settle === 'function') {
        const settle = player.settle;
        player.settle = null;
        settle();
      }
      if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    }

    function playBlob(blob) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        player.audio = audio;
        const cleanup = () => {
          URL.revokeObjectURL(url);
          if (player.audio === audio) player.audio = null;
          if (player.settle === settle) player.settle = null;
        };
        const settle = () => { cleanup(); resolve(); };
        player.settle = settle;
        audio.onended = settle;
        audio.onerror = () => { cleanup(); reject(new Error('playback failed')); };
        audio.play().catch((error) => { cleanup(); reject(error); });
      });
    }

    /** Split a reply at sentence ends so playback starts after the first sentence. */
    function splitSentences(text) {
      const parts = String(text).split(/(?<=[。！？!?\n])/u);
      const out = [];
      let pending = '';
      for (const part of parts) {
        const piece = part.trim();
        if (!piece) continue;
        if (pending.length + piece.length > 80 && pending) { out.push(pending); pending = piece; }
        else pending += piece;
      }
      if (pending) out.push(pending);
      return out.length > 0 ? out : [String(text)];
    }

    /** Short local chime: instant feedback while the recognizer wakes up. */
    function beep() {
      try {
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = 880;
        gain.gain.value = 0.05;
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        setTimeout(() => {
          try { oscillator.stop(); } catch (error) { /* already stopped */ }
          context.close().catch(() => {});
        }, 110);
      } catch (error) { /* no audio context */ }
    }

    /**
     * Speak through the Host proxy (Doubao TTS 3.0), one sentence at a time.
     * There is no offline voice any more: a failed synthesis is reported, not
     * silently replaced by the system voice.
     */
    async function speakText(text, voice, rate, done, onStatus) {
      const token = player.token + 1;
      player.token = token;
      player.cancelled = false;
      const active = () => !player.cancelled && player.token === token;
      const report = typeof onStatus === 'function' ? onStatus : () => {};
      let played = false;
      let problem = '';
      for (const chunk of splitSentences(text)) {
        if (!active()) { done(); return; }
        let blob;
        try {
          report('合成中…');
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 25000);
          let response;
          try {
            response = await fetch('/linglong-voice/tts?text=' + encodeURIComponent(chunk)
              + '&voice=' + encodeURIComponent(voice) + '&rate=' + encodeURIComponent(rate), { signal: controller.signal });
          } finally {
            clearTimeout(timer);
          }
          if (!response.ok) {
            problem = 'HTTP ' + response.status + ' ' + (await response.text().catch(() => '')).slice(0, 120);
            break;
          }
          blob = await response.blob();
        } catch (error) {
          problem = '请求失败 ' + String((error && error.message) || error);
          break;
        }
        try {
          report('播放中…');
          await playBlob(blob);
          played = true;
        } catch (error) {
          problem = '播放被拒 ' + String((error && error.message) || error);
          break;
        }
        if (!active()) { done(); return; }
      }
      if (!played) {
        report('音色合成失败（' + problem + '），请检查 API Key');
        done();
        return;
      }
      // Some sentences played and a later one failed: say so instead of stopping
      // mid-answer with no explanation.
      if (problem) report('回答只念了一部分（' + problem + '）');
      done();
    }

    const WAKE_WORD_KEY = 'linglong-voice.wakeword';
    const LANG_KEY = 'linglong-voice.language';
    const IDLE_KEY = 'linglong-voice.idle';
    const DEFAULT_IDLE_SECONDS = 15;
    const IDLE_OPTIONS = [10, 15, 30, 60, 120];

    const DEFAULT_LANG = 'auto';
    /** Wake word and barge-in always use auto detection, so changing the dialog
     *  language (e.g. English) cannot break the wake phrase. */
    const KEYWORD_LANG = 'auto';
    const LANGS = [
      { id: 'auto', label: '自动' },
      { id: 'zh', label: '中文' },
      { id: 'en', label: 'English' },
      { id: 'yue', label: '粤语' },
      { id: 'ja', label: '日语' },
      { id: 'ko', label: '韩语' },
    ];
    const DEFAULT_WAKE_WORD = '玲珑';
    /** Upstream's default. Stored unchanged means "never customised", so migrate it. */
    const LEGACY_WAKE_WORD = '大肥鱼';

    /**
     * One shared settings store for every entry point: the session panel and the
     * header panel both read it and both write through it, so changes sync live.
     */
    const SETTINGS_KEY = 'linglong-voice.settings.v1';
    const settingsListeners = new Set();
    const settingsState = {
      voice: DEFAULT_VOICE,
      rate: DEFAULT_RATE,
      lang: DEFAULT_LANG,
      idle: DEFAULT_IDLE_SECONDS,
    };
    (function loadSettings() {
      try {
        const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null')
          || JSON.parse(localStorage.getItem('voice-duplex.settings.v1') || 'null')
          || {};
        const legacyVoice = localStorage.getItem(VOICE_KEY) || localStorage.getItem('voice-duplex.voice');
        const legacyRate = Number(localStorage.getItem(RATE_KEY) || localStorage.getItem('voice-duplex.rate'));
        const legacyLang = localStorage.getItem(LANG_KEY) || localStorage.getItem('voice-duplex.language');
        const legacyIdle = Number(localStorage.getItem(IDLE_KEY) || localStorage.getItem('voice-duplex.idle'));
        const voice = stored.voice || legacyVoice;
        if (voice && VOICE_OPTIONS.some((option) => option.id === voice)) settingsState.voice = voice;
        const rate = Number.isFinite(stored.rate) ? stored.rate : legacyRate;
        if (Number.isFinite(rate) && rate >= 1) settingsState.rate = rate;
        const lang = stored.lang || legacyLang;
        if (lang && LANGS.some((item) => item.id === lang)) settingsState.lang = lang;
        const idle = IDLE_OPTIONS.includes(stored.idle) ? stored.idle : legacyIdle;
        if (IDLE_OPTIONS.includes(idle)) settingsState.idle = idle;
      } catch (error) { /* first run or storage disabled */ }
    })();

    function updateSettings(patch) {
      Object.assign(settingsState, patch);
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settingsState)); } catch (error) { /* storage disabled */ }
      for (const listener of settingsListeners) {
        try { listener(); } catch (error) { /* listener failed */ }
      }
    }

    /** Live view of the shared settings; every mounted panel re-renders on change. */
    function useVoiceSettings() {
      const [, force] = React.useState(0);
      React.useEffect(() => {
        const listener = () => force((count) => count + 1);
        settingsListeners.add(listener);
        return () => { settingsListeners.delete(listener); };
      }, []);
      return { ...settingsState };
    }

    /** Shared "is an API Key stored" flag, so both panels show the same state. */
    const configListeners = new Set();
    const configState = { configured: null };
    function markConfigured(value) {
      if (configState.configured === value) return;
      configState.configured = value;
      for (const listener of configListeners) {
        try { listener(); } catch (error) { /* listener failed */ }
      }
    }
    function useConfiguredFlag() {
      const [, force] = React.useState(0);
      React.useEffect(() => {
        const listener = () => force((count) => count + 1);
        configListeners.add(listener);
        return () => { configListeners.delete(listener); };
      }, []);
      return configState.configured;
    }

    function normalizeSpeech(text) {
      return String(text || '')
        .replace(/[\s，。、！？,.!?~…—:：;；"'“”‘’（）()\[\]【】]/g, '')
        .toLowerCase();
    }

    function levenshtein(left, right) {
      const rows = [];
      for (let i = 0; i <= left.length; i += 1) rows.push([i]);
      for (let j = 0; j <= right.length; j += 1) rows[0][j] = j;
      for (let i = 1; i <= left.length; i += 1) {
        for (let j = 1; j <= right.length; j += 1) {
          const cost = left[i - 1] === right[j - 1] ? 0 : 1;
          rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
        }
      }
      return rows[left.length][right.length];
    }

    /**
     * Match the configured wake phrase, tolerating the one-character spelling
     * drift local recognition produces (玲珑 → 灵龙 / 玲龙).
     */
    function isWakeWord(text, word) {
      const value = normalizeSpeech(text);
      const target = normalizeSpeech(word);
      if (!value || !target) return false;
      if (value.includes(target)) return true;
      if (target.length < 2) return false;
      for (const size of [target.length - 1, target.length, target.length + 1]) {
        if (size <= 0) continue;
        for (let start = 0; start + size <= value.length; start += 1) {
          if (levenshtein(value.slice(start, start + size), target) <= 1) return true;
        }
      }
      return false;
    }

    /**
     * Barge-in judge. Waking tolerates the phrase inside a sentence, but cutting
     * the reply short must not fire on the reply itself — otherwise every time the
     * assistant says its own name mid-sentence it interrupts itself. Only an
     * utterance that is essentially the phrase counts.
     */
    function isBargeIn(text, word) {
      const value = normalizeSpeech(text);
      const target = normalizeSpeech(word);
      if (!value || !target) return false;
      if (value.length > target.length + 1) return false;
      return isWakeWord(value, target);
    }

    /** Strip Markdown structure the synthesizer would read aloud verbatim. */
    function cleanForSpeech(markdown) {
      return String(markdown || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/^\s{0,3}#{1,6}\s*/gm, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(/[*_>|~]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    const ASSISTANT_KINDS = { 'assistant-step': true, assistant: true };

    // One live pipeline per Session: the composer dock can mount an occurrence per
    // composer, and two capture loops would each send the same sentence.
    const claimedSessions = new Map();
    const spokenBySession = new Map();
    // Duplicate-submit guard is per Session: two Sessions may legitimately send
    // the same sentence at the same time.
    const submissionLog = new Map();

    function nodeBlocks(node) {
      const data = node && node.data;
      if (!data) return [];
      if (Array.isArray(data.blocks)) return data.blocks;
      if (data.finalNode && Array.isArray(data.finalNode.blocks)) return data.finalNode.blocks;
      if (Array.isArray(data.content)) return data.content;
      return [];
    }

    function maxAnchor(chat) {
      if (!chat) return 0;
      let max = 0;
      for (const node of chat.nodes.values()) {
        const seq = node && typeof node.anchorSeq === 'number' ? node.anchorSeq : 0;
        if (seq > max) max = seq;
      }
      return max;
    }

    /** Latest assistant reply after one anchor sequence, with whether its turn has closed. */
    function readAnswer(chat, afterSeq) {
      if (!chat) return undefined;
      const assistants = [];
      let ended = false;
      for (const node of chat.nodes.values()) {
        if (!node) continue;
        const seq = typeof node.anchorSeq === 'number' ? node.anchorSeq : 0;
        if (seq <= afterSeq) continue;
        if (node.kind === 'turn-tail') ended = true;
        if (!ASSISTANT_KINDS[node.kind]) continue;
        assistants.push(node);
      }
      if (assistants.length === 0) return ended ? { text: '', done: true } : undefined;
      assistants.sort((left, right) => (left.anchorSeq || 0) - (right.anchorSeq || 0));
      const settled = assistants.some((node) => node.data && node.data.status === 'settled');
      const newest = assistants[assistants.length - 1];
      const parts = [];
      for (const block of nodeBlocks(newest)) {
        if (!block || block.kind !== 'text' || !block.text) continue;
        const text = String(block.text).trim();
        if (!text || parts.includes(text)) continue;
        parts.push(text);
      }
      return { text: parts.join('\n').trim(), done: ended || settled, settled: settled };
    }

    function Panel(props) {
      const inputActions = props.inputActions;
      const useNoopSnapshot = () => undefined;
      const useChatSnapshot = props.useChat || useNoopSnapshot;
      const transcribe = props.transcribe;
      const catalog = props.catalog;
      const prepare = props.prepare;
      const chat = useChatSnapshot((snapshot) => snapshot);
      const instanceId = React.useRef('p' + Math.random().toString(36).slice(2));
      const sessionKey = props.sessionId || 'default';
      const [primary, setPrimary] = React.useState(!claimedSessions.has(sessionKey));
      React.useEffect(() => {
        if (!claimedSessions.has(sessionKey)) {
          claimedSessions.set(sessionKey, instanceId.current);
          setPrimary(true);
        }
        return () => {
          if (claimedSessions.get(sessionKey) === instanceId.current) claimedSessions.delete(sessionKey);
        };
      }, [sessionKey]);
      const [phase, setPhase] = React.useState('off');
      const [status, setStatus] = React.useState('');
      const [level, setLevel] = React.useState(0);
      const [afterTurn, setAfterTurn] = React.useState(null);
      const shared = useVoiceSettings();
      const voice = shared.voice;
      const rate = shared.rate;
      const lang = shared.lang;
      const idleSeconds = shared.idle;
      const [wakeEnabled, setWakeEnabled] = React.useState(() => {
        try {
          const stored = localStorage.getItem('linglong-voice.wake');
          if (stored !== null) return stored === '1';
          const legacy = localStorage.getItem('voice-duplex.wake');
          // First run after install: wake listening starts on, so the plugin is
          // usable without opening settings. The toggle writes '0' and sticks.
          return legacy === null ? true : legacy === '1';
        } catch (error) { return true; }
      });
      const [wakeWord, setWakeWord] = React.useState(() => {
        try {
          const stored = localStorage.getItem(WAKE_WORD_KEY);
          // Absent, or still the upstream default: use this build's default and
          // write it back. A phrase the user chose himself is left alone.
          if (stored === null || stored === LEGACY_WAKE_WORD) {
            localStorage.setItem(WAKE_WORD_KEY, DEFAULT_WAKE_WORD);
            return DEFAULT_WAKE_WORD;
          }
          return stored;
        } catch (error) { return DEFAULT_WAKE_WORD; }
      });
      const wakeWordRef = React.useRef(wakeWord);
      wakeWordRef.current = wakeWord;
      const langRef = React.useRef(lang);
      langRef.current = lang;
      const idleRef = React.useRef(idleSeconds);
      idleRef.current = idleSeconds;
      const rateRef = React.useRef(rate);
      const voiceRef = React.useRef(voice);
      rateRef.current = rate;
      voiceRef.current = voice;
      const chooseVoice = (value) => {
        updateSettings({ voice: value });
        stopSpeech();
        speakText('你好，这是这个音色的效果。', value, rateRef.current, () => {}, (message) => { setStatus(message); });
      };
      const chooseRate = (value) => {
        updateSettings({ rate: value });
        stopSpeech();
        speakText('这个语速听起来如何？', voiceRef.current, value, () => {}, (message) => { setStatus(message); });
      };

      React.useEffect(() => {
        let cancelled = false;
        fetch('/linglong-voice/voices')
          .then((response) => (response.ok ? response.json() : undefined))
          .then((data) => { if (!cancelled && data) markConfigured(data.configured !== false); })
          .catch(() => { if (!cancelled) markConfigured(false); });
        return () => { cancelled = true; };
      }, []);

      const saveKey = async () => {
        try {
          const response = await fetch('/linglong-voice/config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ apiKey: keyDraft }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) { setSaveMsg('保存失败: ' + (data.error || response.status)); return; }
          setSaveMsg('已保存，重新说话即生效');
          markConfigured(true);
          setKeyDraft('');
        } catch (error) {
          setSaveMsg('保存失败: ' + String((error && error.message) || error));
        }
      };
      const activeRef = React.useRef(false);
      const chatRef = React.useRef(chat);
      const [showSettings, setShowSettings] = React.useState(false);
      const [keyDraft, setKeyDraft] = React.useState('');
      const configuredFlag = useConfiguredFlag();
      const configured = configuredFlag !== false;
      const [saveMsg, setSaveMsg] = React.useState('');
      const audioRef = React.useRef({ stream: null, context: null, recorder: null, raf: 0, pending: false });
      chatRef.current = chat;

      const release = React.useCallback(() => {
        const audio = audioRef.current;
        if (audio.raf) cancelAnimationFrame(audio.raf);
        audio.raf = 0;
        try { if (audio.recorder && audio.recorder.state !== 'inactive') audio.recorder.stop(); } catch (error) { /* already stopped */ }
        if (audio.stream) for (const track of audio.stream.getTracks()) track.stop();
        if (audio.context && audio.context.state !== 'closed') audio.context.close().catch(() => {});
        audio.stream = null;
        audio.context = null;
        audio.recorder = null;
        audio.pending = false;
      }, []);

      const resume = React.useRef(() => {});
      const interruptRef = React.useRef({ stream: null, context: null, active: false });
      const wakeRef = React.useRef({ stream: null, context: null, active: false });

      const stopWake = React.useCallback(() => {
        const wake = wakeRef.current;
        wake.active = false;
        if (wake.stream) for (const track of wake.stream.getTracks()) track.stop();
        if (wake.context && wake.context.state !== 'closed') wake.context.close().catch(() => {});
        wake.stream = null;
        wake.context = null;
      }, []);

      /** Capture one candidate phrase for local recognition. */
      const recordSegment = React.useCallback((stream, context, analyser, options) => new Promise((resolve) => {
        const settings = { silenceMs: SILENCE_MS, maxMs: 15000, isActive: () => wakeRef.current.active, ...options };
        const chunks = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (event) => { if (event.data && event.data.size > 0) chunks.push(event.data); };
        let raf = 0;
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          if (raf) cancelAnimationFrame(raf);
          try { if (recorder.state !== 'inactive') recorder.stop(); } catch (error) { /* already stopped */ }
        };
        recorder.onstop = () => {
          resolve(chunks.length > 0 ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null);
        };
        try {
          recorder.start();
        } catch (error) {
          resolve(null);
          return;
        }
        const buffer = new Float32Array(analyser.fftSize);
        const startedAt = performance.now();
        let heardAt = 0;
        let heard = false;
        const tick = () => {
          if (!settings.isActive()) { finish(); return; }
          analyser.getFloatTimeDomainData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
          const rms = Math.sqrt(sum / buffer.length);
          const now = performance.now();
          if (rms > 0.025) { heard = true; heardAt = now; }
          if (heard && now - heardAt > settings.silenceMs) { finish(); return; }
          if (now - startedAt > settings.maxMs) { finish(); return; }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      }), []);

      const transcribeRef = React.useRef(transcribe);
      transcribeRef.current = transcribe;

      const startWake = React.useCallback(async () => {
        stopWake();
        wakeRef.current.active = true;
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
          });
        } catch (error) {
          // Leave the flag off: otherwise the checkbox reads "on" while nothing listens.
          wakeRef.current.active = false;
          setStatus('唤醒不可用：麦克风被拒绝');
          return;
        }
        if (!wakeRef.current.active) { for (const track of stream.getTracks()) track.stop(); return; }
        const context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        context.createMediaStreamSource(stream).connect(analyser);
        const wake = wakeRef.current;
        wake.stream = stream;
        wake.context = context;
        setStatus('待唤醒：说“' + wakeWordRef.current + '”');
        const loop = async () => {
          while (wakeRef.current.active && !activeRef.current) {
            const blob = await recordSegment(stream, context, analyser, {
              isActive: () => wakeRef.current.active && !activeRef.current,
            }).catch(() => null);
            if (!wakeRef.current.active || activeRef.current) return;
            if (!blob) { await new Promise((resolve) => setTimeout(resolve, 200)); continue; }
            let text = '';
            try {
              const wav = await toWave(blob);
              const result = await transcribeRef.current({ audioBase64: toBase64(wav), language: KEYWORD_LANG });
              if (result && result.ok) text = String((result.value && result.value.text) || '');
            } catch (error) { text = ''; }
            if (wakeRef.current.active) {
              setStatus('待唤醒 · 听到：' + (text ? text.trim() : '(空)'));
            }
            if (wakeRef.current.active && isWakeWord(text, wakeWordRef.current || DEFAULT_WAKE_WORD)) {
              stopWake();
              activeRef.current = true;
              beep();
              setStatus('已唤醒');
              setPhase('preparing');
              ensureReady();
              return;
            }
          }
        };
        loop();
      }, [stopWake, recordSegment]);

      const stopInterrupt = React.useCallback(() => {
        const target = interruptRef.current;
        target.active = false;
        if (target.stream) for (const track of target.stream.getTracks()) track.stop();
        if (target.context && target.context.state !== 'closed') target.context.close().catch(() => {});
        target.stream = null;
        target.context = null;
      }, []);

      /**
       * Listen for the wake word while the answer plays: saying it again stops
       * the playback. Local recognition is free, so this replaces the fragile
       * volume-threshold interruption.
       */
      const startInterrupt = React.useCallback(async (onInterrupt) => {
        stopInterrupt();
        interruptRef.current.active = true;
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
          });
        } catch (error) { return false; }
        if (!interruptRef.current.active) { for (const track of stream.getTracks()) track.stop(); return false; }
        const context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        context.createMediaStreamSource(stream).connect(analyser);
        const target = interruptRef.current;
        target.stream = stream;
        target.context = context;
        const loop = async () => {
          while (target.active && activeRef.current) {
            const blob = await recordSegment(stream, context, analyser, {
              silenceMs: 500,
              maxMs: 8000,
              isActive: () => target.active && activeRef.current,
            }).catch(() => null);
            if (!target.active || !activeRef.current) return;
            if (!blob) continue;
            let text = '';
            try {
              const wav = await toWave(blob);
              const result = await transcribeRef.current({ audioBase64: toBase64(wav), language: KEYWORD_LANG });
              if (result && result.ok) text = String((result.value && result.value.text) || '');
            } catch (error) { text = ''; }
            if (!target.active || !activeRef.current) return;
            if (isBargeIn(text, wakeWordRef.current || DEFAULT_WAKE_WORD)) { onInterrupt(); return; }
          }
        };
        loop();
        return true;
      }, [stopInterrupt, recordSegment]);

      const submitText = React.useCallback(async (text) => {
        const now = Date.now();
        const previous = submissionLog.get(sessionKey);
        if (previous && previous.text === text && now - previous.at < 60000) {
          // Refusing a duplicate must not strand the loop in 'transcribing': hand
          // the turn back to listening, which is what the user expects.
          setStatus('重复发送已拦截，继续说');
          resume.current();
          return;
        }
        submissionLog.set(sessionKey, { text, at: now });
        spokenBySession.delete(sessionKey);
        answeringRef.current = false;
        interruptedRef.current = false;
        const before = maxAnchor(chatRef.current);
        setAfterTurn(before);
        setPhase('thinking');
        setStatus('已发送，等回答…');
        inputActions.setDraft(text);
        await new Promise((resolve) => setTimeout(resolve, 80));
        inputActions.submit();
        await new Promise((resolve) => setTimeout(resolve, 2500));
        if (!activeRef.current) return;
        if (maxAnchor(chatRef.current) <= before) {
          setPhase('error');
          setStatus('消息没发出去（提交被拒或草稿仍在输入框），请手动检查');
        }
      }, [inputActions]);

      const transcribeBlob = React.useCallback(async (blob) => {
        setPhase('transcribing');
        setStatus('识别中…');
        let wav;
        try {
          wav = await toWave(blob);
        } catch (error) {
          setStatus('音频解码失败');
          resume.current();
          return;
        }
        let result;
        try {
          result = await transcribe({ audioBase64: toBase64(wav), language: langRef.current });
        } catch (error) {
          setStatus('识别请求失败: ' + String((error && error.message) || error));
          resume.current();
          return;
        }
        if (!result || !result.ok) {
          setStatus('识别失败：' + (result && result.error && result.error.message ? result.error.message : '未知原因'));
          resume.current();
          return;
        }
        const text = String((result.value && result.value.text) || '').trim();
        if (!text || /^[\s。，、！？｡．,\.!?…—~～\-]+$/u.test(text)) {
          setStatus('没听清，请再说一次');
          resume.current();
          return;
        }
        // The user may have stopped the conversation while the recognizer ran;
        // a stopped turn must not deliver a sentence into the session.
        if (!activeRef.current) return;
        setStatus('你说：' + text);
        await submitText(text);
      }, [transcribe, submitText]);

      const capture = React.useCallback(async () => {
        if (!activeRef.current) return;
        // One capture at a time: a second loop would send the same sentence twice.
        // `recorder` is only assigned after getUserMedia resolves, so a starting
        // capture needs its own flag or two awaits can both pass this check.
        if (audioRef.current.recorder || audioRef.current.pending) return;
        release();
        audioRef.current.pending = true;
        setPhase('listening');
        setStatus('请说话…');
        setLevel(0);
        let stream;
        try {
          if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
            throw new Error('this browser exposes no microphone API (secure context required)');
          }
          stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        } catch (error) {
          audioRef.current.pending = false;
          activeRef.current = false;
          setPhase('error');
          let permission = '';
          try {
            const status = await navigator.permissions.query({ name: 'microphone' });
            permission = ' [权限状态: ' + status.state + ']';
          } catch (ignored) { /* permission name unsupported */ }
          setStatus('麦克风失败(' + String((error && error.name) || 'Error') + '): '
            + String((error && error.message) || error) + permission);
          return;
        }
        if (!activeRef.current) {
          audioRef.current.pending = false;
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        // Everything after the microphone was granted must not fail silently: an
        // exception here would hold the device open for the rest of the page.
        let context;
        let analyser;
        let buffer;
        let chunks;
        let recorder;
        let stopped;
        try {
          context = new AudioContext();
          analyser = context.createAnalyser();
          analyser.fftSize = 512;
          context.createMediaStreamSource(stream).connect(analyser);
          buffer = new Float32Array(analyser.fftSize);
          chunks = [];
          recorder = new MediaRecorder(stream);
          recorder.ondataavailable = (event) => { if (event.data && event.data.size > 0) chunks.push(event.data); };
          stopped = new Promise((resolve) => { recorder.onstop = () => resolve(); });
          recorder.start();
        } catch (error) {
          audioRef.current.pending = false;
          activeRef.current = false;
          for (const track of stream.getTracks()) track.stop();
          if (context && context.state !== 'closed') context.close().catch(() => {});
          setPhase('error');
          setStatus('无法开始录音: ' + String((error && error.message) || error));
          return;
        }
        const audio = audioRef.current;
        audio.stream = stream;
        audio.context = context;
        audio.recorder = recorder;
        audio.pending = false;
        const startedAt = performance.now();
        let heardAt = 0;
        let heard = false;
        let speechMs = 0;
        let lastTick = startedAt;
        let settledOnce = false;
        const finish = async () => {
          if (settledOnce) return;
          settledOnce = true;
          if (audio.raf) cancelAnimationFrame(audio.raf);
          audio.raf = 0;
          try { if (recorder.state !== 'inactive') recorder.stop(); } catch (error) { /* already stopped */ }
          await stopped;
          for (const track of stream.getTracks()) track.stop();
          context.close().catch(() => {});
          audio.stream = null;
          audio.context = null;
          audio.recorder = null;
          if (!activeRef.current) return;
          // A click or breath must not become a sentence: require real speech time first.
          if (speechMs < 350) { resume.current(); return; }
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size === 0) { resume.current(); return; }
          await transcribeBlob(blob);
        };
        const tick = () => {
          if (!activeRef.current) return;
          analyser.getFloatTimeDomainData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
          const rms = Math.sqrt(sum / buffer.length);
          setLevel(rms);
          const now = performance.now();
          const delta = now - lastTick;
          lastTick = now;
          if (rms > START_RMS) { heard = true; heardAt = now; speechMs += delta; }
          if (heard && now - heardAt > SILENCE_MS) { finish(); return; }
          if (!heard && now - startedAt > idleRef.current * 1000) { setStatus('没有听到声音，请再试一次'); activeRef.current = false; setPhase('off'); release(); return; }
          if (now - startedAt > MAX_UTTERANCE_MS) { finish(); return; }
          audio.raf = requestAnimationFrame(tick);
        };
        audio.raf = requestAnimationFrame(tick);
      }, [release, transcribeBlob]);

      const answeringRef = React.useRef(false);
      const interruptedRef = React.useRef(false);
      const speakAnswer = React.useCallback((text) => {
        // React can deliver two snapshots before the phase flips; only one reply may play.
        if (answeringRef.current || interruptedRef.current) return;
        if (spokenBySession.get(sessionKey) === text) {
          setStatus('同一段回答已念过，跳过重播');
          return;
        }
        spokenBySession.set(sessionKey, text);
        const clean = cleanForSpeech(text);
        if (!clean) { resume.current(); return; }
        answeringRef.current = true;
        setPhase('speaking');
        setStatus('回答中…（说“' + wakeWordRef.current + '”可打断）');
        startInterrupt(() => {
          answeringRef.current = false;
          interruptedRef.current = true;
          stopSpeech();
          stopInterrupt();
          setPhase('listening');
          setStatus('已打断，请说');
          resume.current();
        }).then((listening) => {
          if (!listening) setStatus('回答中…（麦克风被占用，暂不能语音打断）');
        }).catch(() => { setStatus('回答中…（无法监听打断）'); });
        speakText(clean, voiceRef.current, rateRef.current, () => {
          answeringRef.current = false;
          stopInterrupt();
          if (activeRef.current) resume.current();
        }, (message) => { setStatus(message); });
      }, [startInterrupt, stopInterrupt]);

      resume.current = () => {
        if (!activeRef.current) return;
        capture().catch(() => { setPhase('error'); setStatus('采集失败'); });
      };

      const ensureReady = async () => {
        // Nothing to poll for when no recognizer is mounted; say it once instead of
        // spinning through the preparation loop.
        if (props.ready === false) {
          activeRef.current = false;
          setPhase('error');
          setStatus('缺少官方语音识别包（@deepseek-ai/dsh-experimental-voice-input-bundle），语音对话不可用');
          return;
        }
        setPhase('preparing');
        setStatus('准备识别模型（首次会下载）…');
        let problem = '';
        try {
          problem = String((await prepare()) || '');
        } catch (error) {
          problem = '启动下载失败: ' + String((error && error.message) || error);
        }
        for (let attempt = 0; attempt < 600; attempt += 1) {
          if (!activeRef.current) return;
          if (attempt > 0 && attempt % 4 === 0) {
            try { await prepare(); } catch (error) { /* reported below */ }
          }
          let listing;
          try {
            listing = await catalog();
          } catch (error) {
            problem = '读取状态失败: ' + String((error && error.message) || error);
            listing = undefined;
          }
          if (listing && listing.ok === false) {
            problem = '读取状态被拒: ' + String((listing.error && listing.error.message) || '未知原因');
          }
          if (listing && listing.ok && listing.value) {
            const selection = listing.value.selection || {};
            const provider = (listing.value.providers || []).find((item) => item.id === selection.providerId);
            const state = provider && provider.preparation;
            if (state && (state.phase === 'ready' || state.phase === 'standby')) { resume.current(); return; }
            if (state && state.phase === 'failed') {
              activeRef.current = false;
              setPhase('error');
              setStatus('识别模型准备失败：' + (state.message || '未知原因'));
              return;
            }
            if (state && state.phase === 'downloading' && state.totalBytes) {
              setStatus('下载识别模型 ' + Math.round((state.completedBytes / state.totalBytes) * 100) + '%（约 240MB）');
            } else if (state && typeof state.phase === 'string') {
              setStatus((problem ? problem + ' ｜ ' : '') + '状态: ' + state.phase);
            }
          } else if (problem) {
            setStatus(problem);
          }
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
        activeRef.current = false;
        setPhase('error');
        setStatus(problem || '识别模型准备超时');
      };

      const settleRef = React.useRef({ timer: 0, text: '' });
      React.useEffect(() => {
        if (!primary || phase !== 'thinking' || afterTurn === null) return;
        const answer = readAnswer(chat, afterTurn);
        if (settleRef.current.timer && (!answer || settleRef.current.text !== (answer ? answer.text : ''))) {
          clearTimeout(settleRef.current.timer);
          settleRef.current.timer = 0;
        }
        if (!answer || !answer.text) {
          if (!answer) setStatus('等回答…');
          return;
        }
        if (answer.done) {
          if (settleRef.current.timer) clearTimeout(settleRef.current.timer);
          settleRef.current.timer = 0;
          speakAnswer(answer.text);
          return;
        }
        // Text stopped changing but the turn never reported a closing marker:
        // treat a quiet 1.5 s as the end so the reply is still spoken. The timer
        // is not torn down by effect cleanup, because chat updates re-run this
        // effect far more often than the text changes.
        if (settleRef.current.text !== answer.text) {
          settleRef.current.text = answer.text;
          if (settleRef.current.timer) clearTimeout(settleRef.current.timer);
          settleRef.current.timer = setTimeout(() => {
            settleRef.current.timer = 0;
            speakAnswer(answer.text);
          }, 1500);
        }
        setStatus('等回答…（已收到 ' + answer.text.length + ' 字）');
      }, [primary, chat, phase, afterTurn, speakAnswer]);

      React.useEffect(() => {
        if (phase === 'thinking') return;
        if (settleRef.current.timer) clearTimeout(settleRef.current.timer);
        settleRef.current.timer = 0;
        settleRef.current.text = '';
      }, [phase]);

      React.useEffect(() => {
        if (!primary || phase !== 'thinking') return;
        const timer = setTimeout(() => {
          const answer = readAnswer(chatRef.current, afterTurn === null ? 0 : afterTurn);
          if (answer && answer.text) {
            setStatus('等太久，先念已收到的部分');
            speakAnswer(answer.text);
            return;
          }
          // Keep the conversation alive instead of parking in an error state.
          setStatus('没等到回答，重新听');
          resume.current();
        }, 60000);
        return () => clearTimeout(timer);
      }, [primary, phase, afterTurn, speakAnswer]);

      React.useEffect(() => () => {
        activeRef.current = false;
        // A pending settle timer would otherwise open the microphone and speak
        // 1.5 s after the panel is already gone.
        if (settleRef.current.timer) clearTimeout(settleRef.current.timer);
        settleRef.current.timer = 0;
        release();
        stopSpeech();
        stopInterrupt();
        stopWake();
      }, [release, stopInterrupt, stopWake]);

      // A session switch must not carry the live microphone into the next session:
      // the composer stays mounted while the session underneath it changes.
      const sessionRef = React.useRef(sessionKey);
      React.useEffect(() => {
        if (sessionRef.current === sessionKey) return;
        sessionRef.current = sessionKey;
        activeRef.current = false;
        release();
        stopSpeech();
        stopInterrupt();
        stopWake();
        setPhase('off');
        setStatus('');
        setLevel(0);
      }, [sessionKey, release, stopInterrupt, stopWake]);

      React.useEffect(() => {
        if (!primary || !wakeEnabled) return;
        let cancelled = false;
        // Warm the local recognizer as soon as wake listening is on, so the first
        // wake word does not pay the model-load cost.
        const timer = setTimeout(() => {
          if (cancelled) return;
          Promise.resolve(prepare()).catch(() => {});
        }, 800);
        return () => { cancelled = true; clearTimeout(timer); };
      }, [primary, wakeEnabled, prepare]);

      React.useEffect(() => {
        if (!primary) return;
        // Without a recognizer there is nothing to listen for: keep the microphone
        // released instead of recording fifteen-second clips into a failing call.
        if (props.ready === false) { stopWake(); return; }
        if (!wakeEnabled) { stopWake(); return; }
        if (phase === 'off' && !activeRef.current) startWake();
        else stopWake();
      }, [primary, wakeEnabled, phase, startWake, stopWake, props.ready]);

      const toggle = () => {
        if (activeRef.current) {
          activeRef.current = false;
          stopSpeech();
          stopInterrupt();
          release();
          setPhase('off');
          setStatus('');
          setLevel(0);
          return;
        }
        activeRef.current = true;
        beep();
        ensureReady();
      };

      if (!primary) return null;

      // No recognizer at all: say so instead of vanishing, which reads as "not installed".
      if (props.ready === false) {
        return h('div', { style: { padding: '6px 10px', fontSize: '12px', opacity: 0.9 } },
          '玲珑语音：没找到官方语音识别包（@deepseek-ai/dsh-experimental-voice-input-bundle），面板先不显示。装好后刷新页面就能用。');
      }

      const missing = [];
      if (!inputActions) missing.push('inputActions');
      if (typeof transcribe !== 'function') missing.push('transcribe');
      if (typeof catalog !== 'function') missing.push('catalog');
      if (typeof prepare !== 'function') missing.push('prepare');
      if (typeof props.useChat !== 'function') missing.push('useChat');
      if (missing.length > 0) {
        return h('div', { style: { padding: '6px 10px', fontSize: '12px', opacity: 0.9 } },
          '语音插件接口缺失: ' + missing.join(', '));
      }

      const on = phase !== 'off' && phase !== 'error';
      const levelWidth = Math.min(100, Math.round(level * 600));
      const label = {
        off: '开始语音对话',
        preparing: '准备中…',
        listening: '正在听…',
        transcribing: '识别中…',
        thinking: '等回答…',
        speaking: '朗读中…',
        error: '出错了',
      }[phase] || '语音对话';

      const fieldStyle = {
        fontSize: '12px', padding: '3px 8px', borderRadius: '8px',
        border: '1px solid var(--dsh-border, rgba(127,127,127,0.35))',
        background: 'transparent', color: 'inherit', outline: 'none',
      };
      const rowStyle = { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' };
      const captionStyle = { opacity: 0.6, minWidth: '28px' };

      return h('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: '8px',
          margin: '2px 0 6px', padding: '6px 10px', fontSize: '12px',
          borderRadius: '12px', background: 'rgba(127,127,127,0.06)',
        },
      },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        h('button', {
          type: 'button',
          onClick: toggle,
          title: on ? '结束语音对话' : '开始语音对话',
          style: {
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '4px 12px', borderRadius: '999px', cursor: 'pointer',
            border: '1px solid ' + (on ? 'transparent' : 'var(--dsh-border, rgba(127,127,127,0.35))'),
            background: on ? 'var(--dsh-accent, #247bbf)' : 'transparent',
            color: on ? '#fff' : 'inherit',
            fontSize: '12px', lineHeight: '18px', transition: 'background 120ms ease',
          },
        }, h('span', { style: { fontSize: '13px' } }, on ? '■' : '🎙'), h('span', null, label)),
        (phase !== 'off' || status) && h('span', {
          style: { opacity: 0.65, maxWidth: '320px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
          title: status || '',
        }, status),
        h('span', {
          style: {
            flex: '0 0 48px', height: '3px', borderRadius: '2px',
            background: 'rgba(127,127,127,0.2)', overflow: 'hidden',
            opacity: phase === 'listening' ? 1 : 0.35,
          },
        }, h('span', {
          style: { display: 'block', height: '100%', width: String(levelWidth) + '%', background: 'var(--dsh-accent, #247bbf)', transition: 'width 60ms linear' },
        })),
        h('span', { style: { flex: 1 } }),
        h('button', {
          type: 'button',
          onClick: () => { setShowSettings(!showSettings); setSaveMsg(''); },
          title: '玲珑语音设置',
          style: {
            padding: '3px 8px', borderRadius: '8px', cursor: 'pointer',
            border: '1px solid transparent', background: showSettings ? 'rgba(127,127,127,0.12)' : 'transparent',
            color: 'inherit', fontSize: '13px', opacity: 0.7,
          },
        }, '⚙')),
      showSettings && h('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: '8px',
          paddingTop: '8px', borderTop: '1px solid var(--dsh-border, rgba(127,127,127,0.2))',
        },
      },
        h('div', { style: rowStyle },
          h('span', { style: captionStyle }, '音色'),
          h('select', {
            value: voice,
            onChange: (event) => { chooseVoice(event.target.value); },
            style: { ...fieldStyle, maxWidth: '220px' },
          }, VOICE_OPTIONS.map((option) => h('option', { key: option.id, value: option.id }, option.label))),
          h('span', { style: captionStyle }, '语速'),
          h('select', {
            value: String(rate),
            onChange: (event) => { chooseRate(Number(event.target.value)); },
            style: fieldStyle,
          }, [1, 1.2, 1.35, 1.5, 1.75, 2].map((value) => h('option', { key: String(value), value: String(value) }, '×' + value))),
          h('span', { style: captionStyle }, '识别'),
          h('select', {
            value: lang,
            onChange: (event) => { updateSettings({ lang: event.target.value }); },
            title: '语音识别语言',
            style: fieldStyle,
          }, LANGS.map((item) => h('option', { key: item.id, value: item.id }, item.label))),
          h('span', { style: captionStyle }, '静默'),
          h('select', {
            value: String(idleSeconds),
            onChange: (event) => { updateSettings({ idle: Number(event.target.value) }); },
            title: '唤醒后多久没有声音就退出聆听',
            style: fieldStyle,
          }, IDLE_OPTIONS.map((seconds) => h('option', { key: String(seconds), value: String(seconds) }, seconds + ' 秒')))),
        h('div', { style: rowStyle },
          h('label', { style: { display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer' } },
            h('input', {
              type: 'checkbox',
              checked: wakeEnabled,
              onChange: (event) => {
                const checked = event.target.checked;
                setWakeEnabled(checked);
                try { localStorage.setItem('linglong-voice.wake', checked ? '1' : '0'); } catch (error) { /* storage disabled */ }
              },
            }),
            '语音唤醒'),
          h('input', {
            value: wakeWord,
            onChange: (event) => {
              const next = event.target.value.slice(0, 12);
              setWakeWord(next);
              try { localStorage.setItem(WAKE_WORD_KEY, next); } catch (error) { /* storage disabled */ }
            },
            placeholder: '唤醒词',
            style: { ...fieldStyle, width: '96px' },
          })),
        h('div', { style: rowStyle },
          h('span', { style: { opacity: 0.6 } }, configured ? 'API Key 已配置' : '未配置 API Key'),
          h('input', {
            type: 'password',
            value: keyDraft,
            placeholder: '粘贴豆包 API Key',
            onChange: (event) => { setKeyDraft(event.target.value); },
            style: { ...fieldStyle, width: '240px' },
          }),
          h('button', {
            type: 'button',
            onClick: () => { saveKey(); },
            style: { ...fieldStyle, cursor: 'pointer' },
          }, '保存'),
          saveMsg && h('span', { style: { opacity: 0.7 } }, saveMsg))));
    }

    /** Compact settings entry in the global header: works without an open Session. */
    function HeaderSettings() {
      const [open, setOpen] = React.useState(false);
      const shared = useVoiceSettings();
      const voice = shared.voice;
      const rate = shared.rate;
      const lang = shared.lang;
      const idle = shared.idle;
      const [keyDraft, setKeyDraft] = React.useState('');
      const configuredFlag = useConfiguredFlag();
      const configured = configuredFlag !== false;
      const [message, setMessage] = React.useState('');

      React.useEffect(() => {
        let cancelled = false;
        fetch('/linglong-voice/config')
          .then((response) => (response.ok ? response.json() : undefined))
          .then((data) => { if (!cancelled && data) markConfigured(data.configured !== false); })
          .catch(() => { if (!cancelled) markConfigured(false); });
        return () => { cancelled = true; };
      }, []);

      const saveKey = async () => {
        try {
          const response = await fetch('/linglong-voice/config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ apiKey: keyDraft }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) { setMessage('保存失败: ' + (data.error || response.status)); return; }
          markConfigured(true);
          setKeyDraft('');
          setMessage('已保存');
        } catch (error) {
          setMessage('保存失败: ' + String((error && error.message) || error));
        }
      };

      const fieldStyle = {
        fontSize: '12px', padding: '3px 8px', borderRadius: '8px',
        border: '1px solid var(--dsh-border, rgba(127,127,127,0.35))',
        background: 'transparent', color: 'inherit', outline: 'none',
      };
      const remember = (storageKey, value) => {
        try { localStorage.setItem(storageKey, String(value)); } catch (error) { /* storage disabled */ }
      };

      return h('div', { style: { position: 'relative', display: 'flex', alignItems: 'center' } },
        h('button', {
          type: 'button',
          onClick: () => { setOpen(!open); setMessage(''); },
          title: '玲珑语音：音色、语速、识别语言、API Key',
          style: {
            display: 'flex', alignItems: 'center', gap: '5px',
            padding: '4px 12px', borderRadius: '999px', cursor: 'pointer',
            border: '1px solid var(--dsh-accent, #247bbf)',
            background: open ? 'var(--dsh-accent, #247bbf)' : 'rgba(36,123,191,0.10)',
            color: open ? '#fff' : 'var(--dsh-accent, #247bbf)',
            fontSize: '12px', fontWeight: 600, lineHeight: '16px',
            transition: 'background 120ms ease, color 120ms ease',
          },
        }, '🎙', h('span', null, '玲珑语音')),
        open && h('div', {
          style: {
            position: 'absolute', top: '28px', left: 0, zIndex: 50, display: 'flex', flexDirection: 'column',
            gap: '8px', padding: '10px 12px', borderRadius: '12px', minWidth: '320px',
            background: 'var(--dsh-surface, #ffffff)', color: 'inherit',
            border: '1px solid var(--dsh-border, rgba(127,127,127,0.35))',
            boxShadow: '0 8px 24px rgba(0,0,0,0.18)', fontSize: '12px',
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('span', { style: { opacity: 0.6, minWidth: '32px' } }, '音色'),
            h('select', {
              value: voice,
              onChange: (event) => {
                const next = event.target.value;
                updateSettings({ voice: next });
                stopSpeech();
                setMessage('试听中…');
                speakText('你好，这是这个音色的效果。', next, rate, () => { setMessage(''); }, (text) => { setMessage(text); });
              },
              style: { ...fieldStyle, maxWidth: '200px' },
            }, VOICE_OPTIONS.map((option) => h('option', { key: option.id, value: option.id }, option.label)))),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('span', { style: { opacity: 0.6, minWidth: '32px' } }, '语速'),
            h('select', {
              value: String(rate),
              onChange: (event) => {
                const next = Number(event.target.value);
                updateSettings({ rate: next });
                stopSpeech();
                setMessage('试听中…');
                speakText('这个语速听起来如何？', voice, next, () => { setMessage(''); }, (text) => { setMessage(text); });
              },
              style: fieldStyle,
            }, [1, 1.2, 1.35, 1.5, 1.75, 2].map((value) => h('option', { key: String(value), value: String(value) }, '×' + value))),
            h('span', { style: { opacity: 0.6, minWidth: '32px' } }, '识别'),
            h('select', {
              value: lang,
              onChange: (event) => { updateSettings({ lang: event.target.value }); },
              style: fieldStyle,
            }, LANGS.map((item) => h('option', { key: item.id, value: item.id }, item.label)))),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('span', { style: { opacity: 0.6, minWidth: '32px' } }, '静默'),
            h('select', {
              value: String(idle),
              onChange: (event) => { updateSettings({ idle: Number(event.target.value) }); },
              style: fieldStyle,
            }, IDLE_OPTIONS.map((seconds) => h('option', { key: String(seconds), value: String(seconds) }, seconds + ' 秒')))),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
            h('span', { style: { opacity: 0.6 } }, configured ? 'API Key 已配置' : '未配置 API Key'),
            h('input', {
              type: 'password',
              value: keyDraft,
              placeholder: '粘贴豆包 API Key',
              onChange: (event) => { setKeyDraft(event.target.value); },
              style: { ...fieldStyle, width: '180px' },
            }),
            h('button', { type: 'button', onClick: () => { saveKey(); }, style: { ...fieldStyle, cursor: 'pointer' } }, '保存')),
          message && h('div', { style: { opacity: 0.7 } }, message),
          h('div', { style: { opacity: 0.55 } }, '开会话后才会出现语音对话按钮')));
    }

    return {
      inject: ['remote', 'slots'],
      apply(ctx) {
        // The speech namespace comes from the official voice-input bundle. Track it
        // separately from the slots so a machine without that bundle still gets a
        // panel that says which package is missing, instead of nothing at all.
        const speech = { current: null };
        const bridge = ctx.inject(['remote.speech'], (scope) => {
          speech.current = {
            transcribe: (request, signal) => scope.remote.speech.transcribe(request, signal),
            catalog: () => scope.remote.speech.catalog(),
            prepare: async () => {
              const listing = await scope.remote.speech.catalog();
              if (!listing || !listing.ok) return '读取目录失败';
              const id = listing.value.selection.providerId;
              const result = await scope.remote.speech.prepare(id, {});
              if (!result || !result.ok) {
                const error = result && result.error;
                return '准备被拒: ' + JSON.stringify((error && (error.message || error.code)) || 'unknown') + ' (id=' + id + ')';
              }
              return '准备已受理 (id=' + id + ')';
            },
          };
          return () => { speech.current = null; };
        });
        const ui = ctx.inject(['slots'], (scope) => {
          const unavailable = { ok: false, error: { message: '缺少语音识别包' } };
          const actions = {
            // Read by the panel at render time; false means no recognizer exists.
            get ready() { return speech.current !== null; },
            transcribe: (request, signal) => (speech.current ? speech.current.transcribe(request, signal) : Promise.resolve(unavailable)),
            catalog: () => (speech.current ? speech.current.catalog() : Promise.resolve(unavailable)),
            prepare: () => (speech.current ? speech.current.prepare() : Promise.resolve('缺少语音识别包')),
          };
          scope.slots.inject('conversation.composer.dock', () => scope.slots.register({
            name: 'conversation.composer.dock',
            id: 'linglong-voice',
            order: 0,
            inject: () => actions,
          }, Panel));
          // Global entry: available on the blank/new-session page too. A slot
          // conflict here must never take the session panel down with it.
          try {
            scope.slots.inject('conversation.header.leading', () => scope.slots.register({
              name: 'conversation.header.leading',
              id: 'linglong-voice-settings',
            }, HeaderSettings));
          } catch (error) { /* header slot unavailable */ }
        });
        return () => { bridge.dispose(); ui.dispose(); };
      },
    };
  },
});
