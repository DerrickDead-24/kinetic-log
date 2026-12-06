/**
 * Descarga un archivo de texto plano en el navegador de forma segura.
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string,
): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') {
    return;
  }

  const blob = new Blob([content], { type: mimeType });
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }, 150);
}

/**
 * Copia texto al portapapeles con fallback defensivo si Clipboard API no está disponible.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Continuar al fallback clásico.
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied =
      typeof document.execCommand === 'function'
        ? document.execCommand('copy')
        : false;
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
