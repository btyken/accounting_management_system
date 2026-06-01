import React, { useRef, useState } from 'react';
import Modal from './Modal';
import api from '../api/client';

/**
 * Reusable Excel/CSV import modal.
 *
 * Props:
 *   open        — boolean
 *   onClose     — () => void
 *   onSuccess   — () => void  (called after a successful import to refresh the page)
 *   endpoint    — string  e.g. '/accounts/import'
 *   title       — string  e.g. 'Import Accounts'
 *   columns     — array of { key, label, required?, notes? } describing expected columns
 */
export default function ImportModal({ open, onClose, onSuccess, endpoint, title, columns }) {
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | uploading | done | error
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const reset = () => {
    setFile(null);
    setStatus('idle');
    setResult(null);
    setErrorMsg('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleClose = () => { reset(); onClose(); };

  const handleFileChange = (e) => {
    setFile(e.target.files[0] || null);
    setResult(null);
    setErrorMsg('');
    setStatus('idle');
  };

  const handleImport = async () => {
    if (!file) return;
    setStatus('uploading');
    setErrorMsg('');
    setResult(null);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data } = await api.post(endpoint, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(data);
      setStatus('done');
      if (data.imported > 0) onSuccess();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Upload failed. Please check the file and try again.');
      setStatus('error');
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title={title}>
      <div className="space-y-5">

        {/* Column reference */}
        <div className="rounded-lg border border-gray-200 overflow-hidden">
          <div className="px-3 py-2 bg-gray-50 border-b border-gray-200">
            <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Expected Columns</p>
          </div>
          <div className="divide-y divide-gray-100">
            {columns.map((col) => (
              <div key={col.key} className="flex items-start gap-3 px-3 py-2">
                <code className="text-xs font-mono bg-gray-100 text-gray-700 px-1.5 py-0.5 rounded shrink-0">{col.key}</code>
                <div className="min-w-0">
                  <span className="text-xs text-gray-700">{col.label}</span>
                  {col.required && <span className="ml-1 text-xs text-red-500 font-medium">required</span>}
                  {col.notes && <p className="text-xs text-gray-400 mt-0.5">{col.notes}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* File picker */}
        <div>
          <label className="label">Select Excel or CSV file</label>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="block w-full text-sm text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100 cursor-pointer border border-gray-200 rounded-lg p-1.5"
          />
          {file && (
            <p className="text-xs text-gray-500 mt-1">Selected: <span className="font-medium">{file.name}</span> ({(file.size / 1024).toFixed(1)} KB)</p>
          )}
        </div>

        {/* Error */}
        {status === 'error' && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2">
            <p className="text-sm text-red-700">{errorMsg}</p>
          </div>
        )}

        {/* Result */}
        {status === 'done' && result && (
          <div className={`rounded-lg border px-4 py-3 space-y-2 ${result.imported > 0 ? 'bg-green-50 border-green-200' : 'bg-yellow-50 border-yellow-200'}`}>
            <div className="flex gap-6 text-sm font-medium">
              <span className="text-green-700">✔ {result.imported} imported</span>
              {result.skipped > 0 && <span className="text-yellow-700">⚠ {result.skipped} skipped</span>}
            </div>
            {result.errors && result.errors.length > 0 && (
              <div className="mt-2 space-y-1 max-h-36 overflow-y-auto">
                {result.errors.map((e, i) => (
                  <p key={i} className="text-xs text-red-600">
                    {e.row ? `Row ${e.row}: ` : ''}{e.message}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={handleClose} className="btn-secondary">
            {status === 'done' ? 'Close' : 'Cancel'}
          </button>
          {status !== 'done' && (
            <button
              type="button"
              onClick={handleImport}
              disabled={!file || status === 'uploading'}
              className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {status === 'uploading' ? 'Importing…' : 'Import'}
            </button>
          )}
          {status === 'done' && result?.skipped > 0 && (
            <button type="button" onClick={reset} className="btn-primary">Import Another</button>
          )}
        </div>
      </div>
    </Modal>
  );
}
