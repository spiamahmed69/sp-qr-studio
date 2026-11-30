/* SP QR Studio — app logic. Uses the pure-JS encoder in js/modules/qr.js (SPQR).
   Everything runs in the browser; nothing is uploaded anywhere. */
(function () {
  'use strict';

  var LS_KEY = 'spQrStudio.saved.v1';
  var MAX_BATCH = 20;

  function $(id) { return document.getElementById(id); }
  function on(el, ev, fn) { if (el) el.addEventListener(ev, fn); }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function showNotice(msg, kind) {
    var n = $('notice');
    n.textContent = msg;
    n.className = 'notice' + (kind ? ' ' + kind : '');
    n.hidden = false;
  }
  function hideNotice() { $('notice').hidden = true; }

  /* ---------- content builders ---------- */
  var currentType = 'text';

  function escWifi(s) {
    return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/:/g, '\\:');
  }
  function buildContent() {
    if (currentType === 'text') {
      var t = $('textInput').value;
      if (!t.trim()) return { error: 'Type some text first — a QR code needs content.' };
      return { content: t };
    }
    if (currentType === 'url') {
      var u = $('urlInput').value.trim();
      if (!u) return { error: 'Enter a website address first.' };
      if (!/^https?:\/\//i.test(u)) return { error: 'The address must start with http:// or https:// — for example https://example.com' };
      return { content: u };
    }
    if (currentType === 'wifi') {
      var ssid = $('wifiSsid').value.trim();
      var pass = $('wifiPass').value;
      var enc = $('wifiEnc').value;
      if (!ssid) return { error: 'Enter the Wi-Fi network name (SSID) first.' };
      if (enc !== 'nopass' && !pass) return { error: 'Enter the Wi-Fi password, or choose “No password” for an open network.' };
      var s = 'WIFI:T:' + enc + ';S:' + escWifi(ssid);
      if (enc !== 'nopass') s += ';P:' + escWifi(pass);
      if ($('wifiHidden').checked) s += ';H:true';
      s += ';;';
      return { content: s };
    }
    // vCard
    var first = $('vcFirst').value.trim();
    var last = $('vcLast').value.trim();
    if (!first && !last) return { error: 'Enter at least a first name or a last name for the contact.' };
    var lines = ['BEGIN:VCARD', 'VERSION:3.0'];
    lines.push('N:' + last + ';' + first + ';;;');
    lines.push('FN:' + [first, last].filter(Boolean).join(' '));
    if ($('vcOrg').value.trim()) lines.push('ORG:' + $('vcOrg').value.trim());
    if ($('vcPhone').value.trim()) lines.push('TEL:' + $('vcPhone').value.trim());
    if ($('vcEmail').value.trim()) lines.push('EMAIL:' + $('vcEmail').value.trim());
    if ($('vcSite').value.trim()) lines.push('URL:' + $('vcSite').value.trim());
    lines.push('END:VCARD');
    return { content: lines.join('\n') };
  }

  function settings() {
    var ec = 'M';
    document.querySelectorAll('input[name="ec"]').forEach(function (r) { if (r.checked) ec = r.value; });
    return {
      ec: ec,
      fg: $('fgColor').value,
      bg: $('bgColor').value,
      quiet: parseInt($('quietSel').value, 10),
      size: parseInt($('sizeSel').value, 10),
      label: $('labelInput').value.trim()
    };
  }

  /* ---------- rendering ---------- */
  function drawToCanvas(canvas, qr, fg, bg, quiet, px, label) {
    var total = qr.size + quiet * 2;
    var scale = Math.max(1, Math.floor(px / total));
    var labelH = label ? 34 : 0;
    canvas.width = total * scale;
    canvas.height = total * scale + labelH;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = fg;
    for (var y = 0; y < qr.size; y++) {
      for (var x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
      }
    }
    if (label) {
      ctx.fillStyle = fg;
      ctx.font = 'bold 17px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 40), canvas.width / 2, total * scale + 17, canvas.width - 8);
    }
    return canvas;
  }

  function svgString(qr, fg, bg, quiet, label) {
    var total = qr.size + quiet * 2;
    var labelH = label ? 2 : 0;
    var h = total + labelH;
    var parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + h +
      '" width="512" height="' + Math.round(512 * h / total) + '" role="img" aria-label="QR code">'];
    parts.push('<rect width="' + total + '" height="' + h + '" fill="' + bg + '"/>');
    var d = '';
    for (var y = 0; y < qr.size; y++) {
      var x = 0;
      while (x < qr.size) {
        if (!qr.modules[y][x]) { x++; continue; }
        var x0 = x;
        while (x < qr.size && qr.modules[y][x]) x++;
        d += 'M' + (x0 + quiet) + ' ' + (y + quiet) + 'h' + (x - x0) + 'v1h-' + (x - x0) + 'z';
      }
    }
    parts.push('<path d="' + d + '" fill="' + fg + '"/>');
    if (label) {
      var esc = label.slice(0, 40).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      parts.push('<text x="' + (total / 2) + '" y="' + (total + 1.4) +
        '" font-family="Trebuchet MS, Segoe UI, sans-serif" font-size="1.1" font-weight="bold" fill="' +
        fg + '" text-anchor="middle">' + esc + '</text>');
    }
    parts.push('</svg>');
    return parts.join('');
  }

  function hexToRgb(hex) {
    return {
      r: parseInt(hex.slice(1, 3), 16),
      g: parseInt(hex.slice(3, 5), 16),
      b: parseInt(hex.slice(5, 7), 16)
    };
  }
  function luminance(c) {
    function lin(v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }
  function contrastRatio(fg, bg) {
    var l1 = luminance(hexToRgb(fg));
    var l2 = luminance(hexToRgb(bg));
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }

  var lastQr = null;
  var lastContent = '';

  function render() {
    var built = buildContent();
    var st = settings();
    var warn = $('contrastWarn');
    warn.hidden = true;
    if (built.error) {
      showNotice(built.error, 'error');
      $('pngBtn').disabled = true;
      $('svgBtn').disabled = true;
      $('copyBtn').disabled = true;
      $('saveBtn').disabled = true;
      return;
    }
    hideNotice();
    var bytes = SPQR.utf8Bytes(built.content).length;
    var qr;
    try {
      qr = SPQR.encode(built.content, st.ec);
    } catch (e) {
      showNotice(e.message, 'error');
      $('pngBtn').disabled = true;
      $('svgBtn').disabled = true;
      $('copyBtn').disabled = true;
      $('saveBtn').disabled = true;
      return;
    }
    lastQr = qr;
    lastContent = built.content;
    var fgHex = $('fgHex'); if (fgHex) fgHex.textContent = st.fg;
    var bgHex = $('bgHex'); if (bgHex) bgHex.textContent = st.bg;
    var ratio = contrastRatio(st.fg, st.bg);
    if (ratio < 4.5) {
      warn.textContent = 'Low contrast (' + ratio.toFixed(1) + ':1) — phones may fail to scan this code. ' +
        'Use a darker foreground on a lighter background; a ratio above 4.5:1 scans reliably.';
      warn.hidden = false;
    }
    drawToCanvas($('qrCanvas'), qr, st.fg, st.bg, st.quiet, st.size, st.label);
    $('qrLabelText').textContent = st.label || '';
    $('metaVersion').textContent = 'Version ' + qr.version + ' (' + qr.size + ' × ' + qr.size + ' modules, mask ' + qr.mask + ')';
    $('metaSize').textContent = st.size + ' × ' + st.size + ' px (PNG) · error correction ' + st.ec;
    $('metaBytes').textContent = bytes + ' bytes';
    $('metaCapacity').textContent = 'Up to ' + SPQR.maxBytes(st.ec) + ' bytes at level ' + st.ec +
      ' · ' + (SPQR.maxBytes(st.ec) - bytes) + ' bytes free';
    $('contentPreview').textContent = built.content;
    $('pngBtn').disabled = false;
    $('svgBtn').disabled = false;
    $('copyBtn').disabled = false;
    $('saveBtn').disabled = false;
  }

  /* ---------- downloads ---------- */
  function downloadBlob(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function safeName(s) {
    return (s || 'qr-code').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'qr-code';
  }

  /* ---------- saved library ---------- */
  function loadSaved() {
    try {
      var arr = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function storeSaved(arr) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(arr)); } catch (e) { toast('Could not save — browser storage is full or blocked.'); }
  }
  function renderSaved() {
    var list = loadSaved();
    var box = $('savedList');
    box.innerHTML = '';
    if (!list.length) {
      box.innerHTML = '<p class="empty">No saved codes yet. Make a code above and press “Save to library”.</p>';
      return;
    }
    list.forEach(function (item) {
      var div = document.createElement('div');
      div.className = 'saved-item';
      var cv = document.createElement('canvas');
      div.appendChild(cv);
      var info = document.createElement('div');
      info.className = 'saved-info';
      var b = document.createElement('b');
      b.textContent = item.name;
      var code = document.createElement('code');
      code.textContent = item.content.length > 90 ? item.content.slice(0, 90) + '…' : item.content;
      var meta = document.createElement('span');
      meta.className = 'small muted';
      meta.textContent = 'Level ' + item.ec + ' · saved ' + new Date(item.created).toLocaleDateString();
      info.appendChild(b);
      info.appendChild(code);
      info.appendChild(document.createElement('br'));
      info.appendChild(meta);
      div.appendChild(info);
      var actions = document.createElement('div');
      actions.className = 'saved-actions';
      var loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'btn btn-ghost btn-small';
      loadBtn.textContent = 'Load';
      loadBtn.addEventListener('click', function () { loadSavedItem(item); });
      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-small';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', function () {
        if (!window.confirm('Delete “' + item.name + '” from your library?')) return;
        storeSaved(loadSaved().filter(function (x) { return x.id !== item.id; }));
        renderSaved();
        toast('Deleted.');
      });
      actions.appendChild(loadBtn);
      actions.appendChild(delBtn);
      div.appendChild(actions);
      box.appendChild(div);
      try {
        var qr = SPQR.encode(item.content, item.ec);
        drawToCanvas(cv, qr, item.fg, item.bg, 1, 64, '');
      } catch (e) { /* leave the thumbnail blank if the saved code no longer fits */ }
    });
  }
  function loadSavedItem(item) {
    // Put the content back into the matching tab
    if (item.kind === 'url' || (item.kind === 'text' && /^https?:\/\//i.test(item.content))) {
      setType(item.kind === 'url' ? 'url' : 'text');
      if (item.kind === 'url') $('urlInput').value = item.content;
      else $('textInput').value = item.content;
    } else if (item.kind === 'wifi' || item.content.indexOf('WIFI:') === 0) {
      setType('wifi');
      var m = /S:((?:\\.|[^;])*);/.exec(item.content);
      if (m) $('wifiSsid').value = m[1].replace(/\\;/g, ';').replace(/\\,/g, ',').replace(/\\:/g, ':').replace(/\\\\/g, '\\');
      var pm = /P:((?:\\.|[^;])*);/.exec(item.content);
      if (pm) $('wifiPass').value = pm[1].replace(/\\;/g, ';').replace(/\\,/g, ',').replace(/\\:/g, ':').replace(/\\\\/g, '\\');
      var tm = /T:([^;]+);/.exec(item.content);
      if (tm) $('wifiEnc').value = tm[1];
    } else if (item.kind === 'vcard' || item.content.indexOf('BEGIN:VCARD') === 0) {
      setType('vcard');
      var fn = /FN:(.*)/.exec(item.content);
      if (fn) {
        var parts = fn[1].trim().split(' ');
        $('vcFirst').value = parts[0] || '';
        $('vcLast').value = parts.slice(1).join(' ');
      }
      var tel = /TEL:(.*)/.exec(item.content);
      if (tel) $('vcPhone').value = tel[1].trim();
      var em = /EMAIL:(.*)/.exec(item.content);
      if (em) $('vcEmail').value = em[1].trim();
    } else {
      setType('text');
      $('textInput').value = item.content;
    }
    document.querySelectorAll('input[name="ec"]').forEach(function (r) { r.checked = (r.value === item.ec); });
    $('fgColor').value = item.fg || '#0e1b2e';
    $('bgColor').value = item.bg || '#ffffff';
    $('quietSel').value = String(item.quiet == null ? 4 : item.quiet);
    $('labelInput').value = item.label || '';
    render();
    document.getElementById('studio').scrollIntoView({ behavior: 'smooth' });
    toast('Loaded “' + item.name + '”.');
  }

  /* ---------- batch ---------- */
  function renderBatch() {
    var lines = $('batchInput').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    var grid = $('batchGrid');
    var results = $('batchResults');
    grid.innerHTML = '';
    if (!lines.length) {
      $('batchNote').textContent = 'Paste one link or line of text per line, then press “Generate batch”.';
      results.hidden = true;
      return;
    }
    if (lines.length > MAX_BATCH) {
      $('batchNote').textContent = 'Only the first ' + MAX_BATCH + ' lines are used (you pasted ' + lines.length + ').';
      lines = lines.slice(0, MAX_BATCH);
    } else {
      $('batchNote').textContent = lines.length + ' code' + (lines.length === 1 ? '' : 's') + ' generated.';
    }
    var st = settings();
    results.hidden = false;
    lines.forEach(function (line, i) {
      var card = document.createElement('div');
      card.className = 'batch-card';
      var cv = document.createElement('canvas');
      var p = document.createElement('p');
      p.textContent = line.length > 60 ? line.slice(0, 60) + '…' : line;
      card.appendChild(cv);
      card.appendChild(p);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-dark btn-small';
      btn.textContent = 'Download PNG';
      btn.addEventListener('click', function () {
        cv.toBlob(function (blob) {
          if (blob) downloadBlob(blob, 'qr-batch-' + (i + 1) + '-' + safeName(line) + '.png');
        }, 'image/png');
      });
      card.appendChild(btn);
      grid.appendChild(card);
      try {
        var qr = SPQR.encode(line, st.ec);
        drawToCanvas(cv, qr, st.fg, st.bg, 2, 168, '');
      } catch (e) {
        card.className = 'batch-error';
        card.innerHTML = '';
        var err = document.createElement('p');
        err.textContent = 'Line ' + (i + 1) + ' is too long for error correction level ' + st.ec +
          ' (maximum ' + SPQR.maxBytes(st.ec) + ' bytes). Shorten it or choose a lower level.';
        card.appendChild(err);
      }
    });
    toast(lines.length + ' QR codes generated.');
  }

  /* ---------- tabs ---------- */
  function setType(type) {
    currentType = type;
    document.querySelectorAll('.type-tab').forEach(function (btn) {
      btn.setAttribute('aria-selected', btn.dataset.type === type ? 'true' : 'false');
    });
    ['text', 'url', 'wifi', 'vcard'].forEach(function (t) {
      $('fields-' + t).hidden = (t !== type);
    });
    render();
  }

  /* ---------- wire up ---------- */
  function init() {
    document.querySelectorAll('.type-tab').forEach(function (btn) {
      btn.addEventListener('click', function () { setType(btn.dataset.type); });
    });
    ['textInput', 'urlInput', 'wifiSsid', 'wifiPass', 'wifiEnc', 'wifiHidden',
     'vcFirst', 'vcLast', 'vcOrg', 'vcPhone', 'vcEmail', 'vcSite',
     'sizeSel', 'fgColor', 'bgColor', 'quietSel', 'labelInput'
    ].forEach(function (id) {
      var el = $(id);
      if (el) on(el, el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', render);
    });
    document.querySelectorAll('input[name="ec"]').forEach(function (r) {
      r.addEventListener('change', render);
    });
    on($('wifiShow'), 'change', function () {
      $('wifiPass').type = $('wifiShow').checked ? 'text' : 'password';
    });

    on($('copyBtn'), 'click', function () {
      if (!lastContent) return;
      function done() { toast('Content copied to the clipboard.'); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(lastContent).then(done, function () { fallbackCopy(); });
      } else { fallbackCopy(); }
      function fallbackCopy() {
        var ta = document.createElement('textarea');
        ta.value = lastContent;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed — select the preview text manually.'); }
        ta.remove();
      }
    });
    on($('pngBtn'), 'click', function () {
      if (!lastQr) return;
      $('qrCanvas').toBlob(function (blob) {
        if (blob) { downloadBlob(blob, 'qr-' + safeName(lastContent) + '.png'); toast('PNG downloaded.'); }
      }, 'image/png');
    });
    on($('svgBtn'), 'click', function () {
      if (!lastQr) return;
      var st = settings();
      var svg = svgString(lastQr, st.fg, st.bg, st.quiet, st.label);
      downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), 'qr-' + safeName(lastContent) + '.svg');
      toast('SVG downloaded.');
    });
    on($('saveBtn'), 'click', function () {
      if (!lastContent) return;
      var st = settings();
      var name = $('saveName').value.trim() ||
        (lastContent.length > 28 ? lastContent.slice(0, 28) + '…' : lastContent);
      var list = loadSaved();
      list.unshift({
        id: 'qr' + Date.now().toString(36),
        name: name,
        content: lastContent,
        kind: currentType,
        ec: st.ec, fg: st.fg, bg: st.bg, quiet: st.quiet, label: st.label,
        created: Date.now()
      });
      storeSaved(list);
      $('saveName').value = '';
      renderSaved();
      toast('Saved to your library.');
    });
    on($('exportBtn'), 'click', function () {
      var list = loadSaved();
      if (!list.length) { toast('Nothing saved yet — nothing to export.'); return; }
      downloadBlob(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }), 'sp-qr-studio-library.json');
      toast('Library exported as JSON.');
    });
    on($('importFile'), 'change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var arr = JSON.parse(String(reader.result));
          if (!Array.isArray(arr)) throw new Error('not an array');
          var ok = arr.filter(function (x) {
            return x && typeof x.content === 'string' && x.content.length > 0;
          }).map(function (x) {
            return {
              id: x.id || ('qr' + Math.random().toString(36).slice(2)),
              name: x.name || x.content.slice(0, 28),
              content: x.content,
              kind: x.kind || 'text',
              ec: ['L', 'M', 'Q', 'H'].indexOf(x.ec) >= 0 ? x.ec : 'M',
              fg: x.fg || '#0e1b2e', bg: x.bg || '#ffffff',
              quiet: typeof x.quiet === 'number' ? x.quiet : 4,
              label: x.label || '',
              created: x.created || Date.now()
            };
          });
          if (!ok.length) { showNotice('That file has no usable saved codes in it.', 'error'); return; }
          storeSaved(ok.concat(loadSaved()));
          renderSaved();
          toast(ok.length + ' code' + (ok.length === 1 ? '' : 's') + ' imported.');
        } catch (e) {
          showNotice('Could not read that file — it is not a valid SP QR Studio library export.', 'error');
        }
        ev.target.value = '';
      };
      reader.readAsText(file);
    });
    on($('clearSavedBtn'), 'click', function () {
      if (!loadSaved().length) { toast('The library is already empty.'); return; }
      if (!window.confirm('Delete all saved QR codes from this browser?')) return;
      storeSaved([]);
      renderSaved();
      toast('Library cleared.');
    });
    on($('batchBtn'), 'click', renderBatch);

    renderSaved();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
