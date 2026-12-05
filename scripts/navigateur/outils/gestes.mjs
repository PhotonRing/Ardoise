// Gestes réels envoyés par le protocole DevTools : clic au centre d'un élément visible, touche (appui puis relâche), sans
// attente après. Les sujets dont la version attend ou diffère gardent la leur.
// Origine : ticket 06 du lot elements-insecables (copies identiques dans plusieurs sujets).
export function gestes({ cdp, evalue, echec }) {
  const clic = async (sel) => {
    const p = await evalue(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b || !b.getClientRects().length) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!p) { echec(`${sel} absent de l'écran`); return false; }
    for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
    return true;
  };
  const touche = async (key, code, vk, modifiers) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers }); };
  return { clic, touche };
}
