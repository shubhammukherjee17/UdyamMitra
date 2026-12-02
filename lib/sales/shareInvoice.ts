export function downloadInvoiceFile(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareInvoiceFile(
  file: File, title: string,
  browser: Pick<Navigator, 'canShare' | 'share'> = navigator,
  download = downloadInvoiceFile,
) {
  const data = { title, files: [file] };
  try {
    if (typeof browser.share === 'function' && browser.canShare?.(data)) {
      await browser.share(data);
      return 'shared';
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
  }
  download(file);
  return 'downloaded';
}
