import React, { useCallback, useRef, useState } from 'react';
import { Copy, Check } from 'lucide-react';

const copyToClipboard = (text) => {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  fallbackCopy(text);
  return Promise.resolve();
};

const fallbackCopy = (text) => {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
  } catch (_) {
    // ignore
  }
  document.body.removeChild(textarea);
};

/**
 * Muestra un texto (código de barras, nombre de producto, etc.) que al hacer
 * click lo copia al portapapeles e indica el éxito con un ícono de tilde
 * durante un momento.
 */
const CopyableText = ({ value, className = '', iconClassName = 'w-3.5 h-3.5', label = 'Copiar', as: Component = 'span' }) => {
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef(null);

  const handleClick = useCallback((e) => {
    e.stopPropagation();
    if (!value) return;
    copyToClipboard(String(value));
    setCopied(true);
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setCopied(false), 1500);
  }, [value]);

  if (!value) return null;

  return (
    <Component
      onClick={handleClick}
      title={label}
      role="button"
      className={`group inline-flex items-center gap-1 cursor-pointer hover:underline min-w-0 ${className}`}
    >
      <span className="truncate">{value}</span>
      {copied ? (
        <Check className={`${iconClassName} text-green-600 flex-shrink-0`} />
      ) : (
        <Copy className={`${iconClassName} text-gray-400 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity`} />
      )}
    </Component>
  );
};

export default CopyableText;
