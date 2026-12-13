import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Combo de filtro con estilo consistente en toda la app (igual al de
 * Categoría): placeholder gris cuando el valor es el "todos" por defecto,
 * triggerLabel corto en el botón vs. label completo en la lista, y sin
 * resaltado azul para la opción por defecto.
 *
 * `options`: [{ value, label, icon, triggerLabel?, isDefault? }]. La opción
 * que represente "sin filtro / todos" debe llevar `isDefault: true` para
 * recibir el estilo de placeholder; si ninguna lo tiene (p.ej. un filtro de
 * período donde toda opción es una selección real), el combo se comporta
 * como un select normal con resaltado para la opción activa.
 */
const DropdownSelect = ({ icon: DefaultIcon, value, onChange, options, minWidth, className = '', onSelect }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selected = options.find(o => o.value === value) || options[0];
  const SelectedIcon = selected?.icon || DefaultIcon;

  return (
    <div className={`relative ${className}`} style={minWidth ? { minWidth } : undefined} ref={ref}>
      <SelectedIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none z-10" />
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`form-input pl-9 pr-8 w-full text-left truncate ${selected?.isDefault ? 'text-gray-400' : ''}`}
      >
        {selected?.triggerLabel || selected?.label}
      </button>
      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
          {options.map(opt => {
            const OptIcon = opt.icon || DefaultIcon;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => { onChange(opt.value); setOpen(false); onSelect?.(); }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 ${opt.isDefault ? 'text-gray-500' : opt.value === value ? 'bg-[var(--primary-light)] text-[var(--primary)] font-medium' : 'text-gray-700'}`}
              >
                <OptIcon className="h-4 w-4 flex-shrink-0" />{opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DropdownSelect;
