/** Shared viewport-following fullscreen presentation; callers own focus and dismissal. */
export function enterFullscreen(element: HTMLElement): () => void {
  const viewport = element.ownerDocument.defaultView!;
  const visual = viewport.visualViewport;
  const update = () => {
    element.style.setProperty('--markian-viewport-top', `${visual?.offsetTop ?? 0}px`);
    element.style.setProperty('--markian-viewport-left', `${visual?.offsetLeft ?? 0}px`);
    element.style.setProperty('--markian-viewport-width', `${visual?.width ?? viewport.innerWidth}px`);
    element.style.setProperty('--markian-viewport-height', `${visual?.height ?? viewport.innerHeight}px`);
  };
  element.classList.add('markian-fullscreen');
  update();
  visual?.addEventListener('resize', update);
  visual?.addEventListener('scroll', update);
  viewport.addEventListener('resize', update);
  return () => {
    visual?.removeEventListener('resize', update);
    visual?.removeEventListener('scroll', update);
    viewport.removeEventListener('resize', update);
    element.classList.remove('markian-fullscreen');
    for (const property of ['top', 'left', 'width', 'height']) element.style.removeProperty(`--markian-viewport-${property}`);
  };
}
