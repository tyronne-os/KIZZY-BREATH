/* Full-screen viewer: click any picture or video and it fills the screen, with zoom and pan for close detail.
   Wheel zooms toward the pointer, drag pans, double-click jumps between fit and actual pixels, Esc closes. */
'use strict';
(() => {
  const box = el('div', { id: 'fv', hidden: true, role: 'dialog', ariaLabel: 'Full screen viewer' });
  box.innerHTML = `<div class="fvstage" id="fvStage"></div>
    <div class="fvbar">
      <button id="fvPlay" title="Play or pause (space)">⏸</button>
      <input id="fvSeek" type="range" min="0" max="1000" value="0" aria-label="Position in the video">
      <button id="fvOut" title="Zoom out (−)">−</button>
      <span id="fvZoom">fit</span>
      <button id="fvIn" title="Zoom in (+)">＋</button>
      <button id="fvOne" title="Actual pixels (1)">1:1</button>
      <button id="fvFit" title="Fit to screen (0)">Fit</button>
      <button id="fvClose" title="Close (Esc)">✕</button>
    </div>`;
  document.body.append(box);

  let media = null, zoom = 1, x = 0, y = 0, drag = null, wentFull = false;
  const isVid = () => media?.tagName === 'VIDEO';

  /* zoom 1 = fitted to the screen; "actual" is the zoom where one picture pixel is one screen pixel. */
  const fitScale = () => {
    const w = isVid() ? media.videoWidth : media.naturalWidth, h = isVid() ? media.videoHeight : media.naturalHeight;
    return w ? Math.min($('#fvStage').clientWidth / w, $('#fvStage').clientHeight / h) : 1;
  };
  const actual = () => 1 / fitScale();
  function paint() {
    if (!media) return;
    if (zoom <= 1) { x = 0; y = 0; }
    media.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    $('#fvZoom').textContent = zoom === 1 ? 'fit' : `${Math.round(zoom * fitScale() * 100)}%`;
    $('#fvStage').classList.toggle('zoomed', zoom > 1);
  }
  function zoomTo(next, cx, cy) {
    const r = $('#fvStage').getBoundingClientRect();
    const px = (cx ?? r.left + r.width / 2) - r.left - r.width / 2, py = (cy ?? r.top + r.height / 2) - r.top - r.height / 2;
    const to = Math.min(Math.max(next, 1), Math.max(12, actual() * 4));
    x = px - (px - x) * (to / zoom); y = py - (py - y) * (to / zoom);
    zoom = to; paint();
  }

  function open(name) {
    const video = isVideo(name);
    media = el(video ? 'video' : 'img', video ? { src: viewUrl(name), loop: true, autoplay: true, playsInline: true } : { src: viewUrl(name), alt: name });
    media.draggable = false;
    $('#fvStage').replaceChildren(media);
    zoom = 1; x = 0; y = 0;
    box.hidden = false;
    $('#fvPlay').hidden = $('#fvSeek').hidden = !video;
    if (video) {
      media.ontimeupdate = () => { if (media?.duration) $('#fvSeek').value = Math.round((media.currentTime / media.duration) * 1000); };
      media.onplay = () => { $('#fvPlay').textContent = '⏸'; };
      media.onpause = () => { $('#fvPlay').textContent = '▶'; };
      media.onloadedmetadata = paint;
    } else media.onload = paint;
    document.querySelectorAll('#stage video, #gGrid video').forEach((v) => v.pause()); // one sound at a time
    paint();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => { wentFull = true; }).catch(() => {});
    $('#fvClose').focus();
  }
  function close() {
    if (box.hidden) return;
    box.hidden = true;
    $('#fvStage').replaceChildren();
    media = null;
    if (wentFull && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    wentFull = false;
  }

  /* A click on any thumbnail, or on the picture in the viewer, opens it full screen. */
  const nameOf = (m) => decodeURIComponent((m.getAttribute('src') || '').split('#')[0].split('?')[0].split('/').pop());
  document.addEventListener('click', (e) => {
    const hit = e.target.closest('#gGrid .card, #strip .hitem > button, #stage');
    const m = hit?.querySelector('img, video');
    if (!m || !/\/api\/diffusion\/view\//.test(m.getAttribute('src') || '')) return;
    if (m.tagName === 'VIDEO' && hit.id === 'stage' && e.offsetY > m.clientHeight - 56) return; // leave the video's own controls alone
    e.preventDefault();
    open(nameOf(m));
  }, true);
  /* The capture above runs first; the thumbnail's own click still loads it behind, with its actions on the left. */

  $('#fvStage').addEventListener('wheel', (e) => { e.preventDefault(); zoomTo(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY); }, { passive: false });
  $('#fvStage').addEventListener('dblclick', (e) => zoomTo(zoom > 1 ? 1 : Math.max(actual(), 2.5), e.clientX, e.clientY));
  $('#fvStage').addEventListener('pointerdown', (e) => { if (zoom > 1) { drag = { x: e.clientX - x, y: e.clientY - y }; $('#fvStage').setPointerCapture(e.pointerId); } });
  $('#fvStage').addEventListener('pointermove', (e) => { if (drag) { x = e.clientX - drag.x; y = e.clientY - drag.y; paint(); } });
  for (const t of ['pointerup', 'pointercancel']) $('#fvStage').addEventListener(t, () => { drag = null; });

  const toggle = () => { if (isVid()) (media.paused ? media.play() : media.pause()); };
  $('#fvPlay').onclick = toggle;
  $('#fvSeek').oninput = () => { if (isVid() && media.duration) { media.pause(); media.currentTime = ($('#fvSeek').value / 1000) * media.duration; } };
  $('#fvIn').onclick = () => zoomTo(zoom * 1.4);
  $('#fvOut').onclick = () => zoomTo(zoom / 1.4);
  $('#fvOne').onclick = () => zoomTo(Math.max(actual(), 1));
  $('#fvFit').onclick = () => zoomTo(1);
  $('#fvClose').onclick = close;
  addEventListener('keydown', (e) => {
    if (box.hidden) return;
    const step = { ',': -1, '.': 1 }[e.key];
    if (e.key === 'Escape') close();
    else if (e.key === ' ') toggle();
    else if (e.key === '+' || e.key === '=') zoomTo(zoom * 1.4);
    else if (e.key === '-') zoomTo(zoom / 1.4);
    else if (e.key === '0') zoomTo(1);
    else if (e.key === '1') zoomTo(Math.max(actual(), 1));
    else if (step && isVid()) { media.pause(); media.currentTime += step / 24; } // one frame at a time
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && wentFull) { wentFull = false; close(); } else paint(); });
  addEventListener('resize', paint);
})();
