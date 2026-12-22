import React, { useEffect, useRef, useState } from 'react';
import { MapPin, ChevronDown, X } from 'lucide-react';

/**
 * Selector de ubicación con el mismo look que los combos de filtro (borde
 * redondeado, ícono a la izquierda, placeholder gris), pero editable: permite
 * tipear para filtrar la lista de ubicaciones de la sucursal y también cargar
 * un valor libre que todavía no esté en el catálogo (compatibilidad con datos
 * previos a la ABM de ubicaciones).
 */
const LocationAutocomplete = ({ value, locations, onChange, placeholder = 'Sin definir', className = '', highlight = false, disabled = false }) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value || '');
  const ref = useRef(null);

  useEffect(() => { setText(value || ''); }, [value]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        setText(current => {
          if (current !== (value || '')) onChange(current);
          return current;
        });
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
    // eslint-disable-next-line
  }, [value]);

  const norm = (s) => (s || '').toLowerCase();
  const filtered = (locations || []).filter(loc =>
    !text || norm(loc.codigo).includes(norm(text)) || norm(loc.descripcion).includes(norm(text))
  );

  const selectLocation = (codigo) => {
    setText(codigo);
    onChange(codigo);
    setOpen(false);
  };

  const clearValue = (e) => {
    e.stopPropagation();
    setText('');
    onChange('');
  };

  return (
    <div className={`relative ${className}`} ref={ref}>
      <MapPin className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none z-10" />
      <input
        type="text"
        value={text}
        disabled={disabled}
        onChange={e => { setText(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        className={`border rounded pl-8 pr-6 py-1 text-sm w-full focus:outline-none focus:ring-2 focus:ring-green-300 disabled:opacity-40 ${!text ? 'text-gray-400' : ''} ${highlight ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-white'}`}
      />
      {!disabled && text ? (
        <button
          type="button"
          onMouseDown={clearValue}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500"
          title="Quitar ubicación"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : (
        <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
      )}
      {open && filtered.length > 0 && (
        <div className="absolute z-50 mt-1 left-0 min-w-[220px] bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto text-left">
          {filtered.map(loc => (
            <button
              key={loc.id}
              type="button"
              onMouseDown={() => selectLocation(loc.codigo)}
              className={`w-full px-3 py-2 text-sm hover:bg-gray-50 text-left ${loc.codigo === value ? 'bg-[var(--primary-light)]' : ''}`}
            >
              <div className="font-medium text-gray-800">{loc.codigo}</div>
              {loc.descripcion && <div className="text-xs text-gray-400">{loc.descripcion}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default LocationAutocomplete;
