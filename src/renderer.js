/**
 * This file will automatically be loaded by vite and run in the "renderer" context.
 * To learn more about the differences between the "main" and the "renderer" context in
 * Electron, visit:
 *
 * https://electronjs.org/docs/tutorial/process-model
 *
 * By default, Node.js integration in this file is disabled. When enabling Node.js integration
 * in a renderer process, please be aware of potential security implications. You can read
 * more about security risks here:
 *
 * https://electronjs.org/docs/tutorial/security
 *
 * To enable Node.js integration in this file, open up `main.js` and enable the `nodeIntegration`
 * flag:
 *
 * ```
 *  // Create the browser window.
 *  mainWindow = new BrowserWindow({
 *    width: 800,
 *    height: 600,
 *    webPreferences: {
 *      nodeIntegration: true
 *    }
 *  });
 * ```
 */

import './index.css';

// DOM Elements
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const uploadStage = document.getElementById('upload-stage');
const workspaceStage = document.getElementById('workspace-stage');
const editorContainer = document.getElementById('editor-container');
const canvasWrapper = document.getElementById('canvas-wrapper');
const displayCanvas = document.getElementById('display-canvas');
const splitterLine = document.getElementById('splitter-line');
const sourceImage = document.getElementById('source-image');
const btnSplitVertical = document.getElementById('btn-split-vertical');
const btnSplitHorizontal = document.getElementById('btn-split-horizontal');
const splitRatioSlider = document.getElementById('split-ratio-slider');
const splitRatioLabel = document.getElementById('split-ratio-label');
const fileNameDisplay = document.getElementById('file-name-display');
const fileDimensionsDisplay = document.getElementById('file-dimensions-display');
const btnSaveSplit = document.getElementById('btn-save-split');
const btnQuickSave = document.getElementById('btn-quick-save');
const btnReset = document.getElementById('btn-reset');
const toastContainer = document.getElementById('toast-container');

// App State
let currentFile = null;
let splitMode = 'vertical'; // 'vertical' or 'horizontal'
let splitRatio = 0.5;       // 0.0 to 1.0
let isDragging = false;

// Toast Helper
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${message}</span>`;
  toastContainer.appendChild(toast);
  
  // Slide out after 3.5s
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// Upload & Drag Handlers
dropzone.addEventListener('click', async () => {
  const res = await window.electronAPI.openFileDialog();
  if (res && res.success) {
    loadNativeImage(res.dataUrl, res.name, res.path);
  }
});

fileInput.addEventListener('change', (e) => {
  if (e.target.files.length > 0) {
    loadImage(e.target.files[0]);
  }
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('dragover');
});

dropzone.addEventListener('dragleave', () => {
  dropzone.classList.remove('dragover');
});

dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  if (e.dataTransfer.files.length > 0) {
    const file = e.dataTransfer.files[0];
    loadImage(file);
    if (file.path) {
      window.electronAPI.updateLastOpenFolder(file.path);
    }
  }
});

// Load Image into source image element (Drag & Drop)
function loadImage(file) {
  if (file.type !== 'image/png') {
    showToast('Please select a PNG image for splitting.', 'error');
    return;
  }
  currentFile = { name: file.name, path: file.path };
  fileNameDisplay.textContent = file.name;

  const reader = new FileReader();
  reader.onload = (e) => {
    sourceImage.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// Load Image into source image element (Native dialog)
function loadNativeImage(dataUrl, name, filePath) {
  currentFile = { name, path: filePath };
  fileNameDisplay.textContent = name;
  sourceImage.src = dataUrl;
}

sourceImage.onload = () => {
  const w = sourceImage.naturalWidth;
  const h = sourceImage.naturalHeight;
  fileDimensionsDisplay.textContent = `${w} × ${h} px`;

  // Init canvas size
  displayCanvas.width = w;
  displayCanvas.height = h;
  const ctx = displayCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(sourceImage, 0, 0);

  // Transition UI
  uploadStage.classList.remove('active');
  workspaceStage.classList.add('active');

  // Reset default split
  updateSplitRatio(0.5);
};

// Update positions and variables based on splitRatio
function updateSplitRatio(ratio) {
  splitRatio = Math.max(0.01, Math.min(0.99, ratio));
  const pct = Math.round(splitRatio * 100);
  
  // Sync slider
  splitRatioSlider.value = pct;
  splitRatioLabel.textContent = `${pct}%`;

  // Set CSS property for overlay size calculations
  canvasWrapper.style.setProperty('--split-pos-pct', `${pct}%`);

  // Move visual splitter
  if (splitMode === 'vertical') {
    splitterLine.style.left = `${splitRatio * 100}%`;
    splitterLine.style.top = '';
  } else {
    splitterLine.style.top = `${splitRatio * 100}%`;
    splitterLine.style.left = '';
  }
}

// Orientation controls
btnSplitVertical.addEventListener('click', () => {
  if (splitMode === 'vertical') return;
  splitMode = 'vertical';
  btnSplitVertical.classList.add('active');
  btnSplitHorizontal.classList.remove('active');
  editorContainer.classList.add('vertical-mode');
  editorContainer.classList.remove('horizontal-mode');
  updateSplitRatio(splitRatio);
});

btnSplitHorizontal.addEventListener('click', () => {
  if (splitMode === 'horizontal') return;
  splitMode = 'horizontal';
  btnSplitHorizontal.classList.add('active');
  btnSplitVertical.classList.remove('active');
  editorContainer.classList.add('horizontal-mode');
  editorContainer.classList.remove('vertical-mode');
  updateSplitRatio(splitRatio);
});

// Slider listener
splitRatioSlider.addEventListener('input', (e) => {
  updateSplitRatio(parseFloat(e.target.value) / 100);
});

// Splitter dragging logic
splitterLine.addEventListener('mousedown', (e) => {
  e.preventDefault();
  isDragging = true;
  document.body.style.cursor = splitMode === 'vertical' ? 'col-resize' : 'row-resize';
  document.body.style.userSelect = 'none';
});

window.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  
  const rect = canvasWrapper.getBoundingClientRect();
  let ratio;
  
  if (splitMode === 'vertical') {
    ratio = (e.clientX - rect.left) / rect.width;
  } else {
    ratio = (e.clientY - rect.top) / rect.height;
  }
  
  updateSplitRatio(ratio);
});

window.addEventListener('mouseup', () => {
  if (isDragging) {
    isDragging = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }
});

// Reset view
btnReset.addEventListener('click', () => {
  currentFile = null;
  fileInput.value = '';
  sourceImage.src = '';
  uploadStage.classList.add('active');
  workspaceStage.classList.remove('active');
});

// Save Split Action
btnSaveSplit.addEventListener('click', async () => {
  if (!currentFile || !sourceImage.complete) {
    showToast('No image loaded.', 'error');
    return;
  }

  const imgW = sourceImage.naturalWidth;
  const imgH = sourceImage.naturalHeight;
  const originalName = currentFile.name; // Keep filename identical to original by default

  let part1Data = null;
  let part2Data = null;
  let name1 = originalName;
  let name2 = originalName;

  const cropCanvas = document.createElement('canvas');
  const cropCtx = cropCanvas.getContext('2d');

  if (splitMode === 'vertical') {
    const splitX = Math.round(imgW * splitRatio);
    const w1 = splitX;
    const w2 = imgW - splitX;

    if (w1 <= 0 || w2 <= 0) {
      showToast('Split ratio is invalid.', 'error');
      return;
    }

    // Part 1: Left
    cropCanvas.width = w1;
    cropCanvas.height = imgH;
    cropCtx.clearRect(0, 0, w1, imgH);
    cropCtx.drawImage(sourceImage, 0, 0, w1, imgH, 0, 0, w1, imgH);
    part1Data = cropCanvas.toDataURL('image/png');

    // Part 2: Right
    cropCanvas.width = w2;
    cropCanvas.height = imgH;
    cropCtx.clearRect(0, 0, w2, imgH);
    cropCtx.drawImage(sourceImage, splitX, 0, w2, imgH, 0, 0, w2, imgH);
    part2Data = cropCanvas.toDataURL('image/png');
  } else {
    const splitY = Math.round(imgH * splitRatio);
    const h1 = splitY;
    const h2 = imgH - splitY;

    if (h1 <= 0 || h2 <= 0) {
      showToast('Split ratio is invalid.', 'error');
      return;
    }

    // Part 1: Top
    cropCanvas.width = imgW;
    cropCanvas.height = h1;
    cropCtx.clearRect(0, 0, imgW, h1);
    cropCtx.drawImage(sourceImage, 0, 0, imgW, h1, 0, 0, imgW, h1);
    part1Data = cropCanvas.toDataURL('image/png');

    // Part 2: Bottom
    cropCanvas.width = imgW;
    cropCanvas.height = h2;
    cropCtx.clearRect(0, 0, imgW, h2);
    cropCtx.drawImage(sourceImage, 0, splitY, imgW, h2, 0, 0, imgW, h2);
    part2Data = cropCanvas.toDataURL('image/png');
  }

  // Update button state
  btnSaveSplit.disabled = true;
  btnSaveSplit.textContent = 'Saving Part 1...';

  try {
    // Save first file
    const res1 = await window.electronAPI.saveImage(part1Data, name1, 'part1');
    if (!res1.success) {
      if (res1.reason === 'canceled') {
        showToast('Saving first split cancelled.', 'error');
      } else {
        showToast(`Failed to save Part 1: ${res1.reason}`, 'error');
      }
      resetSaveButton();
      return;
    }

    showToast(`Saved Part 1: ${res1.filePath.split(/[\\/]/).pop()}`, 'success');
    btnSaveSplit.textContent = 'Saving Part 2...';

    // Save second file
    const res2 = await window.electronAPI.saveImage(part2Data, name2, 'part2');
    if (!res2.success) {
      if (res2.reason === 'canceled') {
        showToast('Saving second split cancelled.', 'error');
      } else {
        showToast(`Failed to save Part 2: ${res2.reason}`, 'error');
      }
    } else {
      showToast(`Saved Part 2: ${res2.filePath.split(/[\\/]/).pop()}`, 'success');
      showToast('Both parts split and saved successfully!', 'success');
    }
  } catch (error) {
    showToast(`Error saving: ${error.message}`, 'error');
  } finally {
    resetSaveButton();
  }
});

function resetSaveButton() {
  btnSaveSplit.disabled = false;
  btnSaveSplit.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
      <polyline points="17 21 17 13 7 13 7 21"/>
      <polyline points="7 3 7 8 15 8"/>
    </svg>
      Save Split Images
  `;
}

btnQuickSave.addEventListener('click', async () => {
  if (!currentFile || !sourceImage.complete) {
    showToast('No image loaded.', 'error');
    return;
  }

  const imgW = sourceImage.naturalWidth;
  const imgH = sourceImage.naturalHeight;
  const originalName = currentFile.name;

  let part1Data = null;
  let part2Data = null;

  const cropCanvas = document.createElement('canvas');
  const cropCtx = cropCanvas.getContext('2d');

  if (splitMode === 'vertical') {
    const splitX = Math.round(imgW * splitRatio);
    const w1 = splitX;
    const w2 = imgW - splitX;

    if (w1 <= 0 || w2 <= 0) {
      showToast('Split ratio is invalid.', 'error');
      return;
    }

    // Part 1
    cropCanvas.width = w1;
    cropCanvas.height = imgH;
    cropCtx.clearRect(0, 0, w1, imgH);
    cropCtx.drawImage(sourceImage, 0, 0, w1, imgH, 0, 0, w1, imgH);
    part1Data = cropCanvas.toDataURL('image/png');

    // Part 2
    cropCanvas.width = w2;
    cropCanvas.height = imgH;
    cropCtx.clearRect(0, 0, w2, imgH);
    cropCtx.drawImage(sourceImage, splitX, 0, w2, imgH, 0, 0, w2, imgH);
    part2Data = cropCanvas.toDataURL('image/png');
  } else {
    const splitY = Math.round(imgH * splitRatio);
    const h1 = splitY;
    const h2 = imgH - splitY;

    if (h1 <= 0 || h2 <= 0) {
      showToast('Split ratio is invalid.', 'error');
      return;
    }

    // Part 1
    cropCanvas.width = imgW;
    cropCanvas.height = h1;
    cropCtx.clearRect(0, 0, imgW, h1);
    cropCtx.drawImage(sourceImage, 0, 0, imgW, h1, 0, 0, imgW, h1);
    part1Data = cropCanvas.toDataURL('image/png');

    // Part 2
    cropCanvas.width = imgW;
    cropCanvas.height = h2;
    cropCtx.clearRect(0, 0, imgW, h2);
    cropCtx.drawImage(sourceImage, 0, splitY, imgW, h2, 0, 0, imgW, h2);
    part2Data = cropCanvas.toDataURL('image/png');
  }

  btnQuickSave.disabled = true;
  btnQuickSave.textContent = 'Saving...';

  try {
    const res = await window.electronAPI.quickSave(part1Data, part2Data, originalName);
    
    if (!res.success) {
      if (res.reason === 'no-locations') {
        showToast('Default locations not set yet. Save once using "Save Split Images" first.', 'error');
      } else if (res.reason === 'canceled') {
        showToast('Quick Save cancelled.', 'error');
      } else if (res.reason === 'all-skipped') {
        showToast('Overwrite skipped. No files saved.', 'error');
      } else {
        showToast(`Failed to quick save: ${res.reason}`, 'error');
      }
    } else {
      let msg = '';
      if (res.saved1 && res.saved2) {
        msg = 'Both parts saved successfully!';
        showToast(msg, 'success');
      } else if (res.saved1) {
        msg = 'Part 1 saved (Part 2 skipped/overwriting declined).';
        showToast(msg, 'success');
      } else if (res.saved2) {
        msg = 'Part 2 saved (Part 1 skipped/overwriting declined).';
        showToast(msg, 'success');
      } else {
        msg = 'No files overwritten. Saving skipped.';
        showToast(msg, 'error');
      }
    }
  } catch (error) {
    showToast(`Error quick saving: ${error.message}`, 'error');
  } finally {
    btnQuickSave.disabled = false;
    btnQuickSave.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
        <polyline points="17 21 17 13 7 13 7 21"/>
        <polyline points="7 3 7 8 15 8"/>
      </svg>
      Quick Save (Default Folders)
    `;
  }
});
