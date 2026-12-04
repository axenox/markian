/** Disposable viewer fence actions; literal source stays separate from rendered output. */
import { mdiContentCopy, mdiFullscreen, mdiFullscreenExit, mdiMagnifyPlusOutline, mdiMagnifyMinusOutline } from '@mdi/js';
import { iconButton } from './controls';
import { enterFullscreen } from './fullscreen';

export function mountFenceControls(block: HTMLElement, source: string, signal: AbortSignal, report: (error: unknown) => void): (diagram: HTMLElement) => void {
  const document = block.ownerDocument;
  const wrapper = document.createElement('div');
  wrapper.className = 'markian-viewer-fence';
  block.replaceWith(wrapper);
  const controls = document.createElement('div');
  controls.className = 'markian-floating markian-viewer-fence-controls';
  controls.setAttribute('role', 'toolbar');
  controls.setAttribute('aria-label', 'Code block controls');
  const copy = iconButton(document, 'Copy code', mdiContentCopy, () => {
    void Promise.resolve().then(() => document.defaultView!.navigator.clipboard.writeText(source)).catch(error => {
      if (!signal.aborted) report(error);
    });
  });
  controls.append(copy);
  wrapper.append(block, controls);

  return diagram => {
    wrapper.dataset.diagram = '';
    controls.setAttribute('aria-label', 'Diagram controls');
    copy.title = 'Copy Mermaid source';
    copy.setAttribute('aria-label', copy.title);
    diagram.tabIndex = 0;
    diagram.setAttribute('role', 'region');
    diagram.setAttribute('aria-label', 'Mermaid diagram');
    let scale = 1;
    let restore: (() => void) | undefined;
    const svg = diagram.querySelector('svg');
    const bounds = svg?.viewBox.baseVal;
    const width = bounds?.width || svg?.getBoundingClientRect().width || 1;
    const height = bounds?.height || svg?.getBoundingClientRect().height || 1;
    const resize = () => {
      if (!svg) return;
      const fit = Math.min(1, diagram.clientWidth / width, restore ? diagram.clientHeight / height : Infinity);
      svg.style.maxWidth = 'none';
      svg.style.width = `${width * fit * scale}px`;
      svg.style.height = `${height * fit * scale}px`;
    };
    const zoom = (factor: number) => {
      scale = Math.max(0.2, Math.min(16, scale * factor));
      resize();
      zoomIn.disabled = scale >= 16;
      zoomOut.disabled = scale <= 0.2;
    };
    const zoomIn = iconButton(document, 'Zoom in', mdiMagnifyPlusOutline, () => zoom(1.25));
    const zoomOut = iconButton(document, 'Zoom out', mdiMagnifyMinusOutline, () => zoom(0.8));
    const updateFullscreen = () => {
      const label = restore ? 'Restore' : 'Maximize';
      const next = iconButton(document, label, restore ? mdiFullscreenExit : mdiFullscreen, toggleFullscreen);
      next.setAttribute('aria-pressed', String(Boolean(restore)));
      fullscreen.replaceWith(next);
      fullscreen = next;
    };
    const close = (focus: boolean) => {
      if (!restore) return;
      restore();
      restore = undefined;
      wrapper.hidePopover();
      wrapper.removeAttribute('popover');
      wrapper.removeAttribute('role');
      wrapper.removeAttribute('aria-modal');
      wrapper.removeAttribute('aria-label');
      updateFullscreen();
      resize();
      if (focus) fullscreen.focus({ preventScroll: true });
    };
    const toggleFullscreen = () => {
      if (restore) { close(true); return; }
      try {
        // The top layer escapes clipped or transformed host containers without moving instance DOM.
        wrapper.setAttribute('popover', 'manual');
        wrapper.showPopover();
        restore = enterFullscreen(wrapper);
        wrapper.setAttribute('role', 'dialog');
        wrapper.setAttribute('aria-modal', 'true');
        wrapper.setAttribute('aria-label', 'Mermaid diagram');
        updateFullscreen();
        resize();
        diagram.focus({ preventScroll: true });
      } catch (error) {
        close(false);
        wrapper.removeAttribute('popover');
        report(error);
      }
    };
    let fullscreen = iconButton(document, 'Maximize', mdiFullscreen, toggleFullscreen);
    fullscreen.setAttribute('aria-pressed', 'false');
    controls.prepend(zoomIn, zoomOut, fullscreen);
    wrapper.addEventListener('keydown', event => {
      if (event.key === 'Escape' && restore) { event.preventDefault(); event.stopPropagation(); close(true); }
      else if (event.target === diagram && ['+', '=', '-'].includes(event.key)) {
        event.preventDefault();
        zoom(event.key === '-' ? 0.8 : 1.25);
      } else if (event.key === 'Tab' && restore) {
        const targets = [diagram, ...controls.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
        const index = targets.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        targets[(index + (event.shiftKey ? -1 : 1) + targets.length) % targets.length].focus();
      }
    });
    const observer = new ResizeObserver(resize);
    observer.observe(diagram);
    signal.addEventListener('abort', () => { observer.disconnect(); close(false); }, { once: true });
    resize();
  };
}
