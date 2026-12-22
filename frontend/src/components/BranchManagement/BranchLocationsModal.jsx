import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { X, Plus, Trash2, Copy, MapPin, AlertTriangle, Check, Loader2 } from 'lucide-react';
import { API } from '../../App';

const emptyNew = () => ({ codigo: '', descripcion: '', etiquetas: [] });

const TagsEditor = ({ tags, onChange, placeholder }) => {
  const [input, setInput] = useState('');

  const addTag = () => {
    const t = input.trim();
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setInput('');
  };

  const removeTag = (t) => onChange(tags.filter(x => x !== t));

  return (
    <div className="flex flex-wrap items-center gap-1 border border-gray-200 rounded-md px-2 py-1 min-h-[34px] focus-within:ring-2 focus-within:ring-green-300">
      {tags.map(t => (
        <span key={t} className="inline-flex items-center gap-1 bg-gray-100 text-gray-700 text-xs px-1.5 py-0.5 rounded">
          {t}
          <button type="button" onClick={() => removeTag(t)} className="text-gray-400 hover:text-red-500">
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
      <input
        type="text"
        value={input}
        onChange={e => setInput(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); }
          else if (e.key === 'Backspace' && !input && tags.length) { onChange(tags.slice(0, -1)); }
        }}
        onBlur={addTag}
        placeholder={tags.length ? '' : placeholder}
        className="flex-1 min-w-[80px] text-xs outline-none bg-transparent"
      />
    </div>
  );
};

const BranchLocationsModal = ({ branch, branches, closing, onClose, onChange }) => {
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newLoc, setNewLoc] = useState(emptyNew());
  const [creating, setCreating] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [savedId, setSavedId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [copySourceId, setCopySourceId] = useState('');
  const [confirmingCopy, setConfirmingCopy] = useState(false);
  const [copying, setCopying] = useState(false);

  const fetchLocations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/branches/${branch.id}/locations`);
      setLocations(res.data || []);
    } catch {
      toast.error('Error al cargar ubicaciones');
    } finally {
      setLoading(false);
    }
  }, [branch.id]);

  useEffect(() => { fetchLocations(); }, [fetchLocations]);

  const handleCreate = async () => {
    const codigo = newLoc.codigo.trim();
    if (!codigo) { toast.error('Ingresá un código de ubicación'); return; }
    setCreating(true);
    try {
      const res = await axios.post(`${API}/branches/${branch.id}/locations`, newLoc);
      setLocations(prev => [...prev, res.data].sort((a, b) => a.codigo.localeCompare(b.codigo)));
      setNewLoc(emptyNew());
      onChange?.();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Error al crear la ubicación');
    } finally {
      setCreating(false);
    }
  };

  const updateLocal = (id, field, value) => {
    setLocations(prev => prev.map(l => l.id === id ? { ...l, [field]: value } : l));
  };

  const persistLocation = async (id, patch = null) => {
    const base = locations.find(l => l.id === id);
    if (!base) return;
    const loc = { ...base, ...(patch || {}) };
    const codigo = (loc.codigo || '').trim();
    if (!codigo) { toast.error('El código no puede quedar vacío'); fetchLocations(); return; }
    setSavingId(id);
    try {
      const res = await axios.put(`${API}/branch-locations/${id}`, {
        codigo, descripcion: loc.descripcion, etiquetas: loc.etiquetas,
      });
      setLocations(prev => prev.map(l => l.id === id ? res.data : l));
      onChange?.();
      setSavedId(id);
      setTimeout(() => setSavedId(current => current === id ? null : current), 1500);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Error al guardar la ubicación');
      fetchLocations();
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = (loc) => {
    if (!window.confirm(`¿Eliminar la ubicación "${loc.codigo}"?`)) return;
    (async () => {
      setDeletingId(loc.id);
      try {
        await axios.delete(`${API}/branch-locations/${loc.id}`);
        setLocations(prev => prev.filter(l => l.id !== loc.id));
        onChange?.();
      } catch {
        toast.error('Error al eliminar la ubicación');
      } finally {
        setDeletingId(null);
      }
    })();
  };

  const handleCopy = async () => {
    if (!copySourceId) return;
    setCopying(true);
    try {
      const res = await axios.post(`${API}/branches/${branch.id}/locations/copy-from`, { source_branch_id: copySourceId });
      setLocations(res.data || []);
      toast.success('Ubicaciones copiadas');
      onChange?.();
      setConfirmingCopy(false);
      setCopySourceId('');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Error al copiar ubicaciones');
    } finally {
      setCopying(false);
    }
  };

  const otherBranches = (branches || []).filter(b => b.id !== branch.id);

  return (
    <div className={`modal-overlay${closing ? ' closing' : ''}`}>
      <div
        className={`modal-content modal-content-bounce${closing ? ' closing' : ''}`}
        style={{ maxWidth: '960px', width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title flex items-center gap-2">
            <MapPin className="w-5 h-5 text-amber-600" />
            Ubicaciones — {branch.nombre}
          </h3>
          <button onClick={onClose} className="modal-close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-gray-400 -mt-2 mb-4 flex items-center gap-1">
          <Check className="w-3.5 h-3.5" /> Los cambios se guardan automáticamente
        </p>

        {otherBranches.length > 0 && (
          <div className="mb-4 border border-gray-200 rounded-lg p-3 bg-gray-50 flex-shrink-0">
            {!confirmingCopy ? (
              <div className="flex flex-wrap items-center gap-2">
                <Copy className="w-4 h-4 text-gray-500 shrink-0" />
                <span className="text-sm text-gray-600">Copiar ubicaciones de:</span>
                <select
                  className="form-select text-sm py-1"
                  style={{ maxWidth: '220px' }}
                  value={copySourceId}
                  onChange={e => setCopySourceId(e.target.value)}
                >
                  <option value="">Elegir sucursal...</option>
                  {otherBranches.map(b => (
                    <option key={b.id} value={b.id}>{b.nombre}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!copySourceId}
                  onClick={() => setConfirmingCopy(true)}
                >
                  Copiar
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <span className="text-red-700">
                  Esto va a <strong>reemplazar todas las ubicaciones</strong> ya cargadas en {branch.nombre}. ¿Confirmás?
                </span>
                <div className="flex gap-2 ml-auto">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmingCopy(false)} disabled={copying}>
                    Cancelar
                  </button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={handleCopy} disabled={copying}>
                    {copying ? 'Copiando...' : 'Sí, reemplazar'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="border border-gray-200 rounded-lg p-3 mb-4 bg-white flex-shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-[140px_1.3fr_1fr_auto] gap-2 items-start">
            <input
              type="text"
              className="form-input text-sm"
              placeholder="Código (ej: DES00123)"
              value={newLoc.codigo}
              onChange={e => setNewLoc({ ...newLoc, codigo: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
            />
            <input
              type="text"
              className="form-input text-sm"
              placeholder="Descripción (opcional)"
              value={newLoc.descripcion}
              onChange={e => setNewLoc({ ...newLoc, descripcion: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
            />
            <TagsEditor tags={newLoc.etiquetas} onChange={t => setNewLoc({ ...newLoc, etiquetas: t })} placeholder="Etiquetas..." />
            <button type="button" className="btn btn-primary btn-sm" onClick={handleCreate} disabled={creating}>
              <Plus className="w-4 h-4" /> Agregar
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 border border-gray-200 rounded-lg">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-gray-400 gap-2">
              <div className="spinner w-4 h-4" /> Cargando...
            </div>
          ) : locations.length === 0 ? (
            <div className="text-center py-10 text-gray-400 text-sm">
              Todavía no hay ubicaciones cargadas en esta sucursal
            </div>
          ) : (
            <table className="w-full text-sm table-fixed">
              <colgroup>
                <col style={{ width: '15%' }} />
                <col style={{ width: '37%' }} />
                <col style={{ width: '37%' }} />
                <col style={{ width: '11%' }} />
              </colgroup>
              <thead className="bg-gray-50 border-b border-gray-100 sticky top-0">
                <tr>
                  <th className="text-left px-3 py-2 font-medium text-gray-600">Código</th>
                  <th className="text-left px-3 py-2 font-medium text-gray-600">Descripción</th>
                  <th className="text-left px-3 py-2 font-medium text-gray-600">Etiquetas</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {locations.map(loc => (
                  <tr key={loc.id} className="border-t border-gray-100">
                    <td className="px-3 py-1.5 align-top">
                      <input
                        type="text"
                        className="form-input text-sm py-1"
                        value={loc.codigo}
                        onChange={e => updateLocal(loc.id, 'codigo', e.target.value)}
                        onBlur={() => persistLocation(loc.id)}
                        disabled={savingId === loc.id}
                      />
                    </td>
                    <td className="px-3 py-1.5 align-top">
                      <input
                        type="text"
                        className="form-input text-sm py-1"
                        value={loc.descripcion || ''}
                        onChange={e => updateLocal(loc.id, 'descripcion', e.target.value)}
                        onBlur={() => persistLocation(loc.id)}
                        disabled={savingId === loc.id}
                      />
                    </td>
                    <td className="px-3 py-1.5 align-top">
                      <TagsEditor
                        tags={loc.etiquetas || []}
                        onChange={(tags) => { updateLocal(loc.id, 'etiquetas', tags); persistLocation(loc.id, { etiquetas: tags }); }}
                      />
                    </td>
                    <td className="px-2 py-1.5 align-top">
                      <div className="flex items-center justify-center gap-1.5 mt-1.5">
                        <span className="w-4 h-4 flex items-center justify-center" title={savingId === loc.id ? 'Guardando...' : savedId === loc.id ? 'Guardado' : ''}>
                          {savingId === loc.id ? (
                            <Loader2 className="w-3.5 h-3.5 text-gray-400 animate-spin" />
                          ) : savedId === loc.id ? (
                            <Check className="w-3.5 h-3.5 text-green-500" />
                          ) : null}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDelete(loc)}
                          disabled={deletingId === loc.id}
                          className="text-red-400 hover:text-red-600"
                          title="Eliminar ubicación"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex justify-end mt-4 pt-4 border-t border-gray-100 flex-shrink-0">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

export default BranchLocationsModal;
