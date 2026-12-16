import { rewardIcons } from '../draw/rewardArt';

export function setReadout(id: string, text: string) {
  const node = document.getElementById(id)!;
  if (node.textContent !== text) node.textContent = text;
}

/** Mirrors confirmed releases. This component never schedules or settles a reward. */
export function playerConsole() {
  const drawer = document.querySelector<HTMLDialogElement>('#drawer')!;
  const body = drawer.querySelector<HTMLElement>('.drawer-body')!;
  const tabs = drawer.querySelectorAll<HTMLButtonElement>('[data-page]');
  function show(page: string) {
    tabs.forEach(tab => {
      const selected = tab.dataset.page === page;
      document.getElementById(tab.dataset.page!)!.hidden = !selected;
      tab.setAttribute('aria-pressed', String(selected));
    });
    if (!drawer.open) drawer.showModal();
    body.scrollTop = 0;
  }
  tabs.forEach(tab => tab.addEventListener('click', () => show(tab.dataset.page!)));
  document.querySelectorAll<HTMLElement>('[data-drawer]').forEach(button => {
    button.addEventListener('click', () => show(button.dataset.drawer!));
  });
  drawer.addEventListener('click', event => {
    if (event.target === drawer) {
      const box = drawer.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) drawer.close();
    } else if (event.target instanceof Element && event.target.closest('#close-drawer, #tests button')) {
      drawer.close();
    }
  });
  function openLinkedControl() {
    const node = document.getElementById(location.hash.slice(1));
    if (!node || !body.contains(node)) return;
    const page = node.closest('.drawer-body > section');
    if (!page) return;
    show(page.id);
    const details = node.closest('details');
    if (details) details.open = true;
    node.scrollIntoView({ block: 'center' });
  }
  window.addEventListener('hashchange', openLinkedControl);
  openLinkedControl();

  const banner = document.getElementById('prize-banner')!;
  const seal = document.querySelector<HTMLImageElement>('#prize-seal')!;
  let timer: number | undefined;
  function clear() {
    window.clearTimeout(timer);
    banner.hidden = true;
  }
  return {
    clear,
    reveal(id: 'ember' | 'starTrack' | 'forge', amount: number) {
      clear();
      seal.src = rewardIcons[id];
      setReadout('prize-name', { ember: '余烬 JP', starTrack: '星轨 JP', forge: '星炉 JP' }[id]);
      setReadout('prize-value', amount.toLocaleString('zh-CN'));
      setReadout('prize-delivery', id === 'starTrack' ? '球塔待升' : '球 · 上轨发放');
      banner.hidden = false;
      timer = window.setTimeout(clear, 1900);
    },
  };
}
