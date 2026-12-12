// Keep a rolling 1.2s lead-in plus just one winning clip. Recycle surfaces so a
// long run uses at most 15 + 26 canvases (under 19 MiB of RGBA pixels at 400x300).
const FRAME_MS = 80;
const LEAD = 15;
const LENGTH = 26;

export class QuickReplay {
  ring = [];
  clip = [];
  pool = [];
  clock = 0;
  idle = 0;

  capture(canvas, dt, mark, active) {
    if (this.failed) return;
    this.idle = active ? 0 : this.idle + dt;
    if (mark && mark !== this.mark) {
      this.mark = mark;
      for (const frame of this.clip) if (!this.ring.includes(frame)) this.pool.push(frame);
      this.clip = this.ring.slice();
    }
    if (this.idle > 450 || (this.clock += dt) < FRAME_MS) return;
    this.clock %= FRAME_MS;
    try {
      if (this.ring.length === LEAD) {
        const old = this.ring.shift();
        if (!this.clip.includes(old)) this.pool.push(old);
      }
      let frame = this.pool.pop();
      if (!frame) {
        frame = document.createElement('canvas');
        frame.width = 400;
        frame.height = 300;
      }
      frame.getContext('2d', { alpha: false }).drawImage(canvas, 0, 0, 400, 300);
      this.ring.push(frame);
      if (this.mark && this.clip.length < LENGTH) this.clip.push(frame);
    } catch {
      // An unavailable 2D context must never block a run or the results screen.
      this.failed = true;
    }
  }
}

export function bindReplay(ui, run, reel) {
  const { quickCinema: panel, replayTitle, watchClip, clipCanvas: canvas, closeClip, saveClip, replayClip } = ui.refs;
  if (!panel) return;
  ui.stopClip?.();
  const rush = run?.rush;
  const available = rush && reel?.ring.length > 1;
  watchClip.hidden = !available;
  watchClip.onclick = null;
  if (!available) return;
  const g = canvas.getContext('2d');
  if (!g) { watchClip.hidden = true; return; }
  const type = ['video/webm', 'video/mp4'].find(t => globalThis.MediaRecorder?.isTypeSupported?.(t));
  saveClip.hidden = !type || !canvas.captureStream;
  let timer, recording;
  function stop() {
    cancelAnimationFrame(timer);
    if (recording) {
      const rec = recording;
      recording = null;
      if (rec.state !== 'inactive') rec.stop();
      for (const track of rec.stream.getTracks()) track.stop();
    }
    saveClip.disabled = false;
    saveClip.textContent = '保存视频';
  }
  function close() {
    stop();
    ui.modalFocus.setVisible(panel, false);
  }
  function play(save) {
    stop();
    const frames = (reel.clip.length ? reel.clip : reel.ring).slice();
    let output, ready = true;
    if (save) {
      let stream;
      try {
        // Mobile compositing can omit frames from a scaled on-screen canvas.
        // Record a dedicated, unscaled surface for the duration of this export.
        const surface = document.createElement('canvas');
        surface.width = canvas.width;
        surface.height = canvas.height;
        output = surface.getContext('2d', { alpha: false, willReadFrequently: true });
        if (!output) throw new Error();
        stream = surface.captureStream(25);
        const rec = recording = new MediaRecorder(stream, { mimeType: type });
        const chunks = [];
        rec.ondataavailable = event => chunks.push(event.data);
        rec.onstop = () => {
          if (recording !== rec) return;
          stop();
          const video = new Blob(chunks, { type });
          if (video.size < 512) {
            saveClip.textContent = '导出失败，重试';
            return;
          }
          const a = document.createElement('a');
          a.href = URL.createObjectURL(video);
          a.download = '时骸猎手-' + run.score + '.' + type.slice(6);
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        };
        rec.onerror = () => {
          if (recording !== rec) return;
          stop();
          saveClip.textContent = '导出失败，重试';
        };
        rec.onstart = () => { ready = true; };
        rec.start(250);
        ready = false;
        saveClip.textContent = '正在生成…';
        saveClip.disabled = true;
      } catch {
        stop();
        stream?.getTracks().forEach(t => t.stop());
        saveClip.textContent = '浏览器不支持导出';
        saveClip.disabled = true;
      }
    }
    let start, previous;
    const deadline = performance.now() + 6000;
    const paint = now => {
      // A cold mobile encoder may need longer than the entire clip to start.
      // Supply the first frame until then, without consuming any replay time.
      if (!ready && recording) {
        if (now > deadline) {
          stop();
          saveClip.textContent = '导出超时，重试';
          return;
        }
        output.drawImage(frames[0], 0, 0);
        timer = requestAnimationFrame(paint);
        return;
      }
      start ??= now;
      const i = Math.floor((now - start) / FRAME_MS);
      if (i < frames.length) {
        if (i !== previous) {
          g.drawImage(frames[i], 0, 0);
          output?.drawImage(frames[i], 0, 0);
          previous = i;
        }
        timer = requestAnimationFrame(paint);
      } else if (recording?.state === 'recording') recording.stop();
    };
    timer = requestAnimationFrame(paint);
  }
  closeClip.onclick = close;
  watchClip.onclick = () => {
    replayTitle.textContent = rush.clip ?? '最后一刻';
    ui.modalFocus.setVisible(panel, true, closeClip, close);
    play(false);
  };
  replayClip.onclick = () => play(false);
  saveClip.onclick = () => play(true);
  ui.stopClip = () => {
    close();
    g.clearRect(0, 0, canvas.width, canvas.height);
    closeClip.onclick = replayClip.onclick = saveClip.onclick = watchClip.onclick = ui.stopClip = null;
  };
}

export function bindInvitation(ui, rush) {
  const { shareRoll: share, rollLink: link, quickExtras } = ui.refs;
  if (!share) return;
  quickExtras.hidden = !rush;
  share.textContent = '复制同局挑战';
  link.value = '';
  link.hidden = true;
  share.onclick = rush ? async () => {
    const address = location.origin + location.pathname + rush.hash;
    const send = share.onclick;
    try {
      await navigator.clipboard.writeText(address);
      if (share.onclick === send) share.textContent = '已复制同局链接';
    } catch {
      if (share.onclick !== send) return;
      link.value = address;
      link.hidden = false;
      link.select();
    }
  } : null;
}
