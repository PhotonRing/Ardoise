// « Copier pour Office » d'un bloc en édition : ouvre son menu ⋯ (celui du bloc lui-même, pas d'un enfant de groupe), cherche
// l'entrée et la clique à la souris (le presse-papier demande un vrai geste). Rend faux si l'entrée n'apparaît pas.
import { jusqua } from './attente.mjs';

export async function copierPourOffice({ cdp, evalue }, id) {
  await evalue(`(() => { const t = document.querySelector('.toast'); if (t) t.remove();
    const b = document.querySelector('.blk[data-id="${id}"] > .collant [data-act="menu-bloc"]'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
  const mi = await jusqua(evalue, `(() => { const x = [...document.querySelectorAll('.menu-bloc .mi')].find((m) => m.textContent.includes('Copier pour Office')); if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!mi) return false;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: mi.x, y: mi.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
  return true;
}
