const { MarkdownView, Notice, Plugin, requestUrl } = require('obsidian');
const { shell } = require('electron');

const origin = 'http://127.0.0.1:48761';

async function isRunning() {
  let timer;
  try {
    const response = await Promise.race([
      requestUrl({ url: origin + '/health', method: 'GET', throw: false }),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), 3000); })
    ]);
    return response?.status === 200 && response.json?.app === 'NoteBridge';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = class NoteBridge extends Plugin {
  onload() {
    const openCurrent = () => this.openBridge(true);
    this.addRibbonIcon('network', 'NoteBridge에서 현재 노트 열기', openCurrent);
    this.addCommand({ id: 'open-note', name: '현재 노트 열기', callback: openCurrent });
    this.addCommand({ id: 'open-graph', name: '보관함 그래프 열기', callback: () => this.openBridge(false) });
  }

  async openBridge(current) {
    const root = this.app.vault.adapter.getBasePath?.();
    if (!root) {
      new Notice('이 PC에 저장된 보관함을 열어 주세요.');
      return;
    }
    const params = new URLSearchParams({ root });
    if (current) {
      const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
      if (!file || !/\.md$/i.test(file.path)) {
        new Notice('마크다운 노트를 먼저 열어 주세요.');
        return;
      }
      params.set('path', file.path);
    }

    // The fragment stays out of the initial HTTP request. Never read note bodies.
    const url = origin + '/#obsidian?' + params;
    if (url.length > 2081) {
      new Notice('경로가 너무 깁니다. NoteBridge에서 직접 보관함과 노트를 선택해 주세요.');
      return;
    }
    if (!await isRunning()) {
      new Notice('NoteBridge에 연결하지 못했습니다. Start.cmd를 먼저 실행해 주세요.');
      return;
    }
    try {
      await shell.openExternal(url);
    } catch {
      new Notice('기본 브라우저를 열지 못했습니다. NoteBridge에서 직접 보관함을 연결해 주세요.');
    }
  }
};
