// Classic script so the demos can also be opened from a local checkout via file://.
const ProjectShare = (() => {
  const MAX_BYTES = 512 * 1024;
  const MAX_URL = 8192;
  const FILENAME = 'patchling-project.json';
  const HEAD = '#project=v1.';
  const GIST_ID = /^[a-f0-9]{32}$/;
  const REVISION = /^[a-f0-9]{40}$/;
  const utf8 = new TextEncoder();

  function validateFiles(files) {
    if (!files || typeof files !== 'object' || Array.isArray(files)) throw Error('Invalid project file map.');
    const entries = Object.entries(files);
    if (entries.length > 256) throw Error('A shared project can contain up to 256 files.');
    let length = 0;
    for (const [path, content] of entries) {
      if (typeof content !== 'string' || path.length > 512 || /[\\:\x00-\x1f\x7f]/.test(path) ||
          path.split('/').some(part => !part || part === '.' || part === '..' ||
            part === 'prototype' || Object.hasOwn(Object.prototype, part))) {
        throw Error('Invalid filename or non-text file in the project.');
      }
      length += path.length + content.length;
      if (length > MAX_BYTES) throw Error('The project exceeds the 512 KiB sharing limit.');
    }
    return files;
  }

  function checkSize(json) {
    if (json.length > MAX_BYTES || utf8.encode(json).byteLength > MAX_BYTES) {
      throw Error('The project exceeds the 512 KiB sharing limit.');
    }
  }

  function unpack(json, demo) {
    checkSize(json);
    const project = JSON.parse(json);
    if (project?.version !== 1 || project.demo !== demo) throw Error('This snapshot belongs to another demo or version.');
    return validateFiles(project.files);
  }

  async function limitedText(stream, limit) {
    if (!stream) throw Error('Missing snapshot data.');
    const reader = stream.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0, result = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return result + decoder.decode();
        size += value.byteLength;
        if (size > limit) throw Error('Snapshot exceeds the size limit.');
        result += decoder.decode(value, { stream: true });
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  function pageURL(demo) {
    // Drop query strings, fragments and userinfo, including OAuth callback parameters.
    if (location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
      return 'https://255bits.github.io/patchling-examples/' + demo + '.html';
    }
    return location.origin + location.pathname;
  }

  async function prepare(demo, files, key) {
    validateFiles(files);
    const json = JSON.stringify({ version: 1, demo, files });
    checkSize(json);
    for (const [path, content] of Object.entries(files)) {
      if ((key && (content.includes(key) || path.includes(key))) ||
          /(?:-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\b(?:sk-(?:nano-|proj-)?|gh[pousr]_|github_pat_)[\w-]{16,})/.test(path + '\n' + content)) {
        throw Error('Remove the credential from the project files before sharing.');
      }
    }
    const base = pageURL(demo) + HEAD + 'gz.';
    if (typeof CompressionStream !== 'undefined') {
      const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      if (base.length + Math.ceil(bytes.length * 4 / 3) <= MAX_URL) {
        const data = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        return { url: base + data };
      }
    }
    return { json };
  }

  async function getGist(id, revision) {
    if (!GIST_ID.test(id) || (revision !== undefined && !REVISION.test(revision))) throw Error('Invalid Gist reference.');
    const response = await fetch('https://api.github.com/gists/' + id + (revision ? '/' + revision : ''), {
      headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error('GitHub could not load the Gist (HTTP ' + response.status + ').');
    // Account for JSON escaping around the snapshot and GitHub metadata.
    const gist = JSON.parse(await limitedText(response.body, MAX_BYTES * 3));
    const file = gist.files?.[FILENAME];
    if (file?.truncated || typeof file?.content !== 'string') throw Error('Expected a complete ' + FILENAME + ' file.');
    return { json: file.content.trim(), revision: gist.history?.[0]?.version };
  }

  async function gistLink(demo, input, json) {
    const match = /^https:\/\/gist\.github\.com\/[\w-]+\/([a-f0-9]{32})\/?$/.exec(input.trim());
    if (!match) throw Error('Paste the Gist URL from gist.github.com.');
    const id = match[1];
    const gist = await getGist(id);
    if (gist.json !== json) throw Error('The Gist contents differ from this snapshot. Copy the complete snapshot and try again.');
    if (!REVISION.test(gist.revision)) throw Error('GitHub did not return the snapshot revision.');
    return pageURL(demo) + HEAD + 'gist.' + id + '.' + gist.revision;
  }

  async function restore(demo, hash) {
    if (!hash.startsWith('#project=')) return null;
    if (hash.length > MAX_URL || !hash.startsWith(HEAD)) throw Error('Invalid project link.');
    const payload = hash.slice(HEAD.length);
    const gist = /^gist\.([a-f0-9]{32})\.([a-f0-9]{40})$/.exec(payload);
    if (gist) return unpack((await getGist(gist[1], gist[2])).json, demo);
    if (!/^gz\.[A-Za-z0-9_-]+$/.test(payload)) throw Error('Invalid project link.');
    const raw = atob(payload.slice(3).replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(raw, char => char.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return unpack(await limitedText(stream, MAX_BYTES), demo);
  }

  async function load(demo) {
    if (!location.hash.startsWith('#project=')) return null;
    const status = document.getElementById('share-status');
    status.textContent = 'Opening shared project…';
    try {
      const files = await restore(demo, location.hash);
      status.textContent = 'Opened an editable copy of the shared project.';
      return files;
    } catch (error) {
      status.textContent = 'Could not open the shared project. Showing the starter files. ' + error.message;
      return null;
    }
  }

  async function copy(field, status) {
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = 'Copied.';
    } catch {
      field.focus();
      field.select();
      status.textContent = 'Use your browser’s Copy command to copy the selection.';
    }
  }

  function shareDialog(demo, snapshot) {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby', 'share-title');
    dialog.style.cssText = 'width:min(30rem,80vw);border:1px solid #8888;border-radius:.6rem;padding:1.2rem';
    // Only static markup goes into the dialog. Snapshot data goes into form values.
    dialog.innerHTML = `
      <strong id="share-title">Share an editable copy</strong>
      <p>Anyone with the link can read every project file. Check for private information before sharing.</p>
      <div data-gist hidden>
        <p>This snapshot needs a Gist. Copy it into a file named <code>patchling-project.json</code> on GitHub and choose <b>Create secret gist</b> to publish it under your account.</p>
        <label>Project snapshot<textarea readonly rows="3"></textarea></label>
        <button class="link" data-copy>Copy snapshot</button> ·
        <a href="https://gist.github.com/" target="_blank" rel="noopener noreferrer">Open GitHub Gist ↗</a>
        <label>Published Gist URL<input type="url" placeholder="https://gist.github.com/…" /></label>
        <button class="go" data-verify>Verify and create link</button>
      </div>
      <div data-result hidden>
        <label>Editable project link<input readonly /></label>
        <button class="go primary" data-copy>Copy link</button>
      </div>
      <button class="go" data-close>Close</button>
      <span role="status"></span>`;
    const find = selector => dialog.querySelector(selector);
    const status = find('[role=status]');
    function showLink(url) {
      find('[data-gist]').hidden = true;
      find('[data-result]').hidden = false;
      find('[data-result] input').value = url;
      find('[data-result] [data-copy]').focus();
    }
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    find('[data-close]').onclick = () => dialog.close();
    for (const button of dialog.querySelectorAll('[data-copy]')) {
      button.onclick = () => copy(button.parentNode.querySelector('input,textarea'), status);
    }
    dialog.showModal();
    if (snapshot.url) return showLink(snapshot.url);
    find('[data-gist]').hidden = false;
    find('textarea').value = snapshot.json;
    find('[data-gist] [data-copy]').focus();
    const verify = find('[data-verify]');
    verify.onclick = async () => {
      verify.disabled = true;
      status.textContent = 'Checking snapshot…';
      try {
        showLink(await gistLink(demo, find('input[type=url]').value, snapshot.json));
        status.textContent = '';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        verify.disabled = false;
      }
    };
  }

  let hasWork = () => false;
  function bind(demo, readFiles, getKey, hasDraft) {
    if (hasDraft) hasWork = hasDraft;
    const button = document.getElementById('share');
    const status = document.getElementById('share-status');
    button.disabled = false;
    button.onclick = async () => {
      button.disabled = true;
      try {
        const snapshot = await prepare(demo, readFiles(), getKey());
        status.textContent = '';
        shareDialog(demo, snapshot);
      } catch (error) {
        status.textContent = 'Could not share. ' + error.message;
      } finally {
        button.disabled = false;
      }
    };
  }

  // A second link supersedes a pending restore, but must not silently erase a
  // working project in this tab. A reload also resets trust for shared code.
  window.addEventListener('hashchange', event => {
    const entering = location.hash.startsWith('#project=');
    if (!entering && !new URL(event.oldURL).hash.startsWith('#project=')) return;
    if (hasWork() && !window.confirm("Replace the current project? This will clear edits and stop pending work in this tab.")) {
      history.replaceState(history.state, "", event.oldURL);
      return;
    }
    location.reload();
  });
  return { bind, load, restore, prepare, gistLink };
})();
