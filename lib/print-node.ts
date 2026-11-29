/**
 * Prints just one element (e.g. a bilty inside a dialog) instead of the whole page:
 * copies the page's styles into a hidden iframe, renders the element there and opens the print dialog
 * ("Save as PDF" is available in every browser's print dialog).
 */
export function printNode(node: HTMLElement, title: string) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  Object.assign(iframe.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0", visibility: "hidden" });
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map((el) => el.outerHTML).join("\n");
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title><base href="${location.origin}/">${styles}
    <style>@page { size: A4; margin: 10mm; } html, body { background: #fff !important; margin: 0; } .print-sheet { box-shadow: none !important; margin: 0 0 0 0 !important; } .page-break { break-after: page; }</style>
    </head><body>${node.innerHTML}</body></html>`);
  doc.close();
  const win = iframe.contentWindow!;
  const fire = () => {
    win.focus();
    win.print();
    setTimeout(() => iframe.remove(), 1000);
  };
  // Wait for copied stylesheets (and fonts) to load so the print looks exactly like the preview.
  const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"]')) as HTMLLinkElement[];
  let pending = links.length;
  if (!pending) return void setTimeout(fire, 150);
  const done = () => { pending -= 1; if (pending <= 0) setTimeout(fire, 150); };
  links.forEach((link) => { link.addEventListener("load", done); link.addEventListener("error", done); });
  setTimeout(() => { if (pending > 0) { pending = 0; fire(); } }, 3000);
}
