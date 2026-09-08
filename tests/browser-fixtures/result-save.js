import { UIController } from '/js/game/ui-controller.js';

const ui = new UIController();
const result = { localSaved: false, uploadStatus: 'failed', canRetry: true };
ui.modalFocus.setVisible(ui.refs.gameOverMenu, true, ui.refs.gameOverRestartBtn);
ui.updateResultSave(result);
document.getElementById('resultRetryUploadBtn').addEventListener('click', () => {
  Object.assign(result, { uploadStatus: 'submitting', canRetry: false });
  ui.updateResultSave(result);
});
document.getElementById('resultRetryLocalBtn').addEventListener('click', () => {
  result.localSaved = true;
  ui.updateResultSave(result);
});
document.getElementById('confirmReceiptBtn').addEventListener('click', () => {
  result.uploadStatus = 'submitted';
  ui.updateResultSave(result);
});
