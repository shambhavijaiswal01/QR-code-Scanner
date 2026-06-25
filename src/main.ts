import './styles/main.css';
import { decodeAadhaarQr, formatIndicatorLabel } from './services/aadhaarDecoder.ts';
import { CameraScanner, type ScanStatus } from './services/cameraScanner.ts';
import type { DecodeResult } from './types/aadhaar.ts';

type TabId = 'raw' | 'decoded' | 'meta';

const app = document.querySelector<HTMLDivElement>('#app')!;
let activeTab: TabId = 'raw';
let latestDecode: DecodeResult | null = null;
let latestPasses = '';

const statusPill = document.createElement('div');
statusPill.className = 'status-pill';
statusPill.textContent = 'Idle';

const videoMount = document.createElement('div');
videoMount.className = 'camera-wrap';

const scanOverlay = document.createElement('div');
scanOverlay.className = 'scan-overlay';
scanOverlay.innerHTML = '<div class="scan-frame"></div>';
videoMount.appendChild(scanOverlay);

const statusHint = document.createElement('p');
statusHint.className = 'hint';

const rawBox = document.createElement('pre');
rawBox.className = 'raw-box';

const metaBox = document.createElement('pre');
metaBox.className = 'meta-box';

const resultPanelBody = document.createElement('div');
resultPanelBody.className = 'panel-body';

const fileInput = document.createElement('input');
fileInput.type = 'file';
fileInput.accept = 'image/*';
fileInput.className = 'hidden-input';

const scanner = new CameraScanner({
  onStatus: (status, message) => updateStatus(status, message),
  onScan: (result) => {
    latestPasses = result.passesUsed;
    handleDecodedText(result.text);
  },
});

videoMount.prepend(scanner.getVideoElement());

function updateStatus(status: ScanStatus, message?: string) {
  statusPill.className = `status-pill ${status}`;
  const labels: Record<ScanStatus, string> = {
    idle: 'Idle',
    starting: 'Starting camera…',
    scanning: 'Scanning',
    found: 'QR detected',
    error: 'Error',
  };
  statusPill.textContent = labels[status];
  statusHint.textContent = message ?? '';
}

function renderShell() {
  app.innerHTML = '';
  app.className = 'app-shell';
  app.appendChild(fileInput);

  const header = document.createElement('header');
  header.className = 'app-header';
  header.innerHTML = `
    <div class="brand">
      <h1>Aadhaar QR Scanner</h1>
      <p>High-accuracy offline scanner powered by ZXing WASM</p>
    </div>
  `;
  header.appendChild(statusPill);

  const layout = document.createElement('div');
  layout.className = 'layout';

  const cameraPanel = document.createElement('section');
  cameraPanel.className = 'panel';
  cameraPanel.innerHTML = `<div class="panel-header"><h2>Camera Scanner</h2><span class="badge">zxing-wasm · multi-pass</span></div>`;
  const cameraBody = document.createElement('div');
  cameraBody.className = 'panel-body';
  cameraBody.append(videoMount, createControls(), statusHint);
  cameraBody.insertAdjacentHTML(
    'beforeend',
    `<div class="privacy-note">All scanning and decoding runs locally in your browser. No data is uploaded.</div>`,
  );
  cameraPanel.append(cameraBody);

  const resultPanel = document.createElement('section');
  resultPanel.className = 'panel';
  resultPanel.innerHTML = `<div class="panel-header"><h2>Scan Results</h2></div>`;
  resultPanel.append(resultPanelBody);
  renderResultPanel();

  layout.append(cameraPanel, resultPanel);
  app.append(header, layout);
}

function createControls(): HTMLElement {
  const controls = document.createElement('div');
  controls.className = 'controls';

  const startBtn = button('Start Camera', 'btn btn-primary', async () => {
    try {
      await scanner.start();
    } catch (error) {
      updateStatus('error', error instanceof Error ? error.message : 'Camera access failed');
    }
  });

  const stopBtn = button('Stop', 'btn', () => scanner.stop());
  const rescanBtn = button('Scan Again', 'btn', () => {
    latestDecode = null;
    latestPasses = '';
    renderResultPanel();
    scanner.reset();
  });

  const uploadBtn = button('Upload Image', 'btn btn-ghost', () => fileInput.click());

  controls.append(startBtn, stopBtn, rescanBtn, uploadBtn);
  return controls;
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = label;
  el.addEventListener('click', onClick);
  return el;
}

function renderResultPanel() {
  resultPanelBody.innerHTML = '';

  const tabs = document.createElement('div');
  tabs.className = 'tabs';

  const tabDefs: { id: TabId; label: string }[] = [
    { id: 'raw', label: 'Raw Data' },
    { id: 'decoded', label: 'Decoded Fields' },
    { id: 'meta', label: 'Scan Meta' },
  ];

  for (const tab of tabDefs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tab ${activeTab === tab.id ? 'active' : ''}`;
    btn.textContent = tab.label;
    btn.addEventListener('click', () => {
      activeTab = tab.id;
      renderResultPanel();
    });
    tabs.appendChild(btn);
  }

  resultPanelBody.appendChild(tabs);

  if (!latestDecode) {
    const empty = document.createElement('div');
    empty.className = 'result-empty';
    empty.textContent = 'Scan an Aadhaar QR code or upload a photo to see results.';
    resultPanelBody.appendChild(empty);
    return;
  }

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  const copyBtn = button('Copy Raw Data', 'btn', async () => {
    await navigator.clipboard.writeText(latestDecode!.raw);
    copyBtn.textContent = 'Copied!';
    setTimeout(() => {
      copyBtn.textContent = 'Copy Raw Data';
    }, 1500);
  });
  toolbar.appendChild(copyBtn);
  resultPanelBody.appendChild(toolbar);

  if (latestDecode.error && activeTab === 'decoded') {
    const banner = document.createElement('div');
    banner.className = 'error-banner';
    banner.textContent = latestDecode.error;
    resultPanelBody.appendChild(banner);
  }

  if (activeTab === 'raw') {
    rawBox.textContent = latestDecode.raw;
    resultPanelBody.appendChild(rawBox);
    return;
  }

  if (activeTab === 'meta') {
    metaBox.textContent = [
      `Format: ${latestDecode.format}`,
      `Length: ${latestDecode.raw.length} characters`,
      latestPasses ? `Detection pass: ${latestPasses}` : '',
      latestDecode.secure?.version ? `Secure QR version: ${latestDecode.secure.version}` : '',
      latestDecode.secure?.decompressedHexPreview
        ? `\nDecompressed preview (hex):\n${latestDecode.secure.decompressedHexPreview}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    resultPanelBody.appendChild(metaBox);
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'field-grid';

  if (latestDecode.legacy) {
    appendField(grid, 'Format', 'Legacy XML');
    appendField(grid, 'UID', latestDecode.legacy.uid);
    appendField(grid, 'Name', latestDecode.legacy.name);
    appendField(grid, 'Gender', latestDecode.legacy.gender);
    appendField(grid, 'Date of Birth', latestDecode.legacy.dob);
    appendField(grid, 'Care Of', latestDecode.legacy.co);
    appendField(grid, 'House', latestDecode.legacy.house);
    appendField(grid, 'Street', latestDecode.legacy.street);
    appendField(grid, 'Landmark', latestDecode.legacy.lm);
    appendField(grid, 'Locality', latestDecode.legacy.loc);
    appendField(grid, 'VTC', latestDecode.legacy.vtc);
    appendField(grid, 'Post Office', latestDecode.legacy.po);
    appendField(grid, 'District', latestDecode.legacy.dist);
    appendField(grid, 'Sub District', latestDecode.legacy.subdist);
    appendField(grid, 'State', latestDecode.legacy.state);
    appendField(grid, 'Pin Code', latestDecode.legacy.pc);
  } else if (latestDecode.secure) {
    const s = latestDecode.secure;
    appendField(grid, 'Format', s.format.toUpperCase());
    appendField(grid, 'Version', s.version);
    appendField(
      grid,
      'Email / Mobile Indicator',
      formatIndicatorLabel(s.emailMobileIndicator),
    );
    appendField(grid, 'Reference ID', s.referenceId);
    appendField(grid, 'Name', s.name);
    appendField(grid, 'Date of Birth', s.dateOfBirth);
    appendField(grid, 'Gender', s.gender);
    appendField(grid, 'Care Of', s.careOf);
    appendField(grid, 'District', s.district);
    appendField(grid, 'Landmark', s.landmark);
    appendField(grid, 'House', s.house);
    appendField(grid, 'Locality', s.location);
    appendField(grid, 'Pin Code', s.pinCode);
    appendField(grid, 'Post Office', s.postOffice);
    appendField(grid, 'State', s.state);
    appendField(grid, 'Street', s.street);
    appendField(grid, 'Sub District', s.subDistrict);
    appendField(grid, 'VTC', s.vtc);
    if (s.mobileLast4) appendField(grid, 'Mobile (last 4)', s.mobileLast4);
    if (s.hasEmailHash) appendField(grid, 'Email Hash', 'Present (32 bytes)');
    if (s.hasMobileHash) appendField(grid, 'Mobile Hash', 'Present (32 bytes)');
    appendField(grid, 'Photo Data', s.photoBytes ? `${s.photoBytes} bytes` : '—');
    appendField(grid, 'Signature', `${s.signatureBytes} bytes`);
  } else {
    const note = document.createElement('div');
    note.className = 'result-empty';
    note.textContent = 'Raw data captured. Structured decode is not available for this format.';
    resultPanelBody.appendChild(note);
    return;
  }

  resultPanelBody.appendChild(grid);
}

function appendField(container: HTMLElement, label: string, value?: string) {
  if (!value) return;
  const row = document.createElement('div');
  row.className = 'field-row';
  row.innerHTML = `<span>${label}</span><span></span>`;
  row.querySelector('span:last-child')!.textContent = value;
  container.appendChild(row);
}

function handleDecodedText(text: string) {
  latestDecode = decodeAadhaarQr(text);
  activeTab = 'raw';
  renderResultPanel();
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file) return;

  updateStatus('scanning', 'Decoding uploaded image…');
  const result = await scanner.scanFile(file);
  if (!result) {
    updateStatus('error', 'No QR code found in the uploaded image');
    return;
  }

  latestPasses = result.passesUsed;
  handleDecodedText(result.text);
  updateStatus('found', 'QR code decoded from image');
});

renderShell();
updateStatus('idle', 'Click Start Camera or upload a photo of the Aadhaar QR code.');

window.addEventListener('beforeunload', () => scanner.destroy());
