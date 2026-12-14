// 1文1ファイルの mp3 を再生するプレーヤー。
// Real Life Bisaya の listening/js/player.js を写したもの。変えたのは次の点だけ:
//   - 行の text（日本語）を持てるようにし、仮データのあいだ（tts: true）は、音声ファイルが
//     ないときに端末の読み上げ（ja-JP）で代わりに鳴らす。本番のデータ（tts: false）では
//     Real Life Bisaya と同じく、読み上げで代替せず「音声準備中」として扱う。
//   - 行の text には、話し手の違う文の並び [{ text, voice: 'm' | 'f' }] も入れられる（聴解の問題用）。

const GAP_MS = 500;       // 文と文の間
const LOOP_GAP_MS = 800;  // ループ時の間

export class Player {
  constructor(lines, { rate = 1, tts = false, onChange = () => {} } = {}) {
    this.lines = lines;
    this.rate = rate;
    this.playRate = rate;
    this.loop = false;
    this.tts = tts && typeof window !== 'undefined' && 'speechSynthesis' in window;
    this.onChange = onChange;
    this.status = lines.map(() => 'loading'); // loading | ok | missing
    this.playing = null; // 再生中の行番号
    this.mode = null;    // 'all' | 'line'
    this.timer = null;
    this.token = 0;
    this.audios = lines.map((line, i) => {
      if (!line.audio) {
        this.status[i] = 'missing';
        return null;
      }
      const a = new Audio();
      a.preload = 'metadata';
      a.addEventListener('loadedmetadata', () => this._setStatus(i, 'ok'));
      a.addEventListener('error', () => this._setStatus(i, 'missing'));
      a.src = line.audio;
      return a;
    });
  }

  _setStatus(i, st) {
    if (this.status[i] === st) return;
    this.status[i] = st;
    this.onChange(this);
  }

  get allMissing() { return this.status.every((s) => s === 'missing'); }
  get anyMissing() { return this.status.some((s) => s === 'missing'); }
  isMissing(i) { return this.status[i] === 'missing'; }
  // 音声ファイルはないが、読み上げで代わりに鳴らせる
  usesTTS(i) { return this.isMissing(i) && this.tts && !!this.lines[i].text; }
  // 鳴らせない（ファイルがなく、読み上げも使えない）
  isSilent(i) { return this.isMissing(i) && !this.usesTTS(i); }

  setRate(r) {
    this.rate = this.playRate = r;
    this.audios.forEach((a) => { if (a) { a.defaultPlaybackRate = r; a.playbackRate = r; } });
    this.onChange(this);
  }

  setLoop(on) {
    this.loop = on;
    this.onChange(this);
  }

  stop() {
    this.token++;
    clearTimeout(this.timer);
    this.audios.forEach((a) => {
      if (a && !a.paused) { a.pause(); }
    });
    if (this.tts) window.speechSynthesis.cancel();
    this.playing = null;
    this.mode = null;
    this.onChange(this);
  }

  // 1文を再生。戻り値: 再生できたら true、音声がなければ false。
  async playLine(i) {
    this.stop();
    this.mode = 'line';
    const token = this.token;
    const ok = await this._play(i, token);
    if (!ok) { this.mode = null; this.onChange(this); }
    return ok;
  }

  // 指定した複数の文を順に再生
  async playLines(indices) {
    this.stop();
    this.mode = 'all';
    const token = this.token;
    let any = false;
    for (const i of indices) {
      if (token !== this.token) return any;
      const ok = await this._play(i, token, true);
      any = any || ok;
      if (token !== this.token) return any;
      await this._wait(GAP_MS, token);
    }
    if (token === this.token) { this.playing = null; this.mode = null; this.onChange(this); }
    return any;
  }

  playAll() {
    return this.playLines(this.lines.map((_, i) => i));
  }

  _wait(ms, token) {
    return new Promise((resolve) => {
      this.timer = setTimeout(() => resolve(token === this.token), ms);
    });
  }

  // 1文を最後まで再生して resolve する。sequence=true なら連続再生中（ループしない）。
  _play(i, token, sequence = false) {
    if (this.usesTTS(i)) return this._speak(i, token, sequence);
    const a = this.audios[i];
    if (!a || this.status[i] === 'missing') return Promise.resolve(false);
    return new Promise((resolve) => {
      // Safari (iPhone) loads the clip only when it starts, and loading resets playbackRate to
      // defaultPlaybackRate: set both, and set the speed again once it plays (else 0.75× plays at 1×).
      // playRate: the speed of the clip now playing (0.75× button), changed by setRate while it plays.
      const rate = this.playRate = this.rate;
      const onPlaying = () => {
        if (token === this.token && a.playbackRate !== this.playRate) a.playbackRate = this.playRate;
      };
      const cleanup = () => {
        a.removeEventListener('ended', onEnded);
        a.removeEventListener('error', onError);
        a.removeEventListener('playing', onPlaying);
      };
      const onEnded = async () => {
        cleanup();
        if (token !== this.token) return resolve(true);
        if (!sequence && this.loop) {
          const still = await this._wait(LOOP_GAP_MS, token);
          if (still) {
            resolve(this._play(i, token, false));
            return;
          }
          return resolve(true);
        }
        if (!sequence) { this.playing = null; this.mode = null; this.onChange(this); }
        resolve(true);
      };
      const onError = () => {
        cleanup();
        this._setStatus(i, 'missing');
        if (token === this.token) { this.playing = null; this.onChange(this); }
        // 仮データでは、ファイルがないと分かったこの時点で読み上げに切り替える
        if (token === this.token && this.usesTTS(i)) { resolve(this._speak(i, token, sequence)); return; }
        resolve(false);
      };
      a.addEventListener('ended', onEnded);
      a.addEventListener('error', onError);
      a.addEventListener('playing', onPlaying);
      a.currentTime = 0;
      a.defaultPlaybackRate = rate;
      a.playbackRate = rate;
      this.playing = i;
      this.onChange(this);
      const p = a.play();
      if (p && p.catch) {
        p.catch((err) => {
          // NotAllowedError（自動再生制限）は音声欠落ではない
          if (err && err.name === 'NotAllowedError') {
            cleanup();
            if (token === this.token) { this.playing = null; this.onChange(this); }
            resolve(false);
          } else {
            onError();
          }
        });
      }
    });
  }

  // 仮データ用: 端末の読み上げで1行を鳴らす（Real Life Bisaya にはない機能）
  async _speak(i, token, sequence) {
    const parts = toParts(this.lines[i].text);
    this.playing = i;
    this.onChange(this);
    for (let k = 0; k < parts.length; k++) {
      if (token !== this.token) return true;
      await speakOnce(parts[k], this.rate);
      if (k < parts.length - 1) await this._wait(350, token);
    }
    if (token !== this.token) return true;
    if (!sequence && this.loop) {
      const still = await this._wait(LOOP_GAP_MS, token);
      if (still) return this._speak(i, token, false);
      return true;
    }
    if (!sequence) { this.playing = null; this.mode = null; this.onChange(this); }
    return true;
  }
}

function toParts(text) {
  if (Array.isArray(text)) return text.filter((p) => p && p.text);
  return text ? [{ text }] : [];
}

let jaVoices = null;
function pickVoice(kind) {
  const synth = window.speechSynthesis;
  if (!jaVoices || !jaVoices.length) {
    jaVoices = synth.getVoices().filter((v) => /^ja(-|_|$)/i.test(v.lang));
  }
  if (!jaVoices.length) return null;
  if (kind === 'm' && jaVoices.length > 1) return jaVoices[1];
  return jaVoices[0];
}

function speakOnce(part, rate) {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(part.text);
    u.lang = 'ja-JP';
    u.rate = rate;
    const voice = pickVoice(part.voice);
    if (voice) u.voice = voice;
    // 声が1つしかない端末でも、話し手が分かるように高さを変える
    if (part.voice === 'm') u.pitch = 0.8;
    else if (part.voice === 'f') u.pitch = 1.2;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    // 読み上げの end が来ない端末があるので、長さの目安で打ち切る
    setTimeout(finish, 1500 + part.text.length * 260 / Math.max(rate, 0.5));
    window.speechSynthesis.speak(u);
  });
}
