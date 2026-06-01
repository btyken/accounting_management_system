import React, { useState } from 'react';
import api from '../../api/client';
import { format } from 'date-fns';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

function Section({ title, rows, total, color }) {
  return (
    <div className="card overflow-hidden">
      <div className={`px-4 py-3 border-b ${color.bg} ${color.border}`}>
        <h2 className={`font-semibold ${color.title}`}>{title}</h2>
      </div>
      <table className="w-full">
        <tbody className="divide-y divide-gray-50">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-2 text-sm">
                <span className="font-mono text-xs text-gray-400 mr-2">{r.code}</span>{r.name}
                {r.subtype && <span className="ml-2 text-xs text-gray-400">({r.subtype})</span>}
              </td>
              <td className="px-4 py-2 text-sm text-right">{fmt(r.balance)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={2} className="px-4 py-3 text-center text-sm text-gray-400">None</td></tr>
          )}
        </tbody>
        <tfoot className={`border-t ${color.border} ${color.bg}`}>
          <tr>
            <td className={`px-4 py-2 font-semibold ${color.title}`}>Total {title}</td>
            <td className={`px-4 py-2 font-semibold ${color.title} text-right`}>{fmt(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function BalanceSheet() {
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().slice(0, 10));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/reports/balance-sheet?as_of_date=${asOfDate}`);
      setData(data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="page-title">Balance Sheet</h1>

      <div className="card p-4 flex gap-4 items-end flex-wrap">
        <div>
          <label className="label">As of Date</label>
          <input type="date" className="input" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} />
        </div>
        <button onClick={run} className="btn-primary" disabled={loading}>{loading ? 'Running…' : 'Run Report'}</button>
      </div>

      {data && (
        <div className="space-y-4">
          <div className="text-center text-sm text-gray-500">As of {format(new Date(asOfDate), 'MMMM d, yyyy')}</div>

          <Section title="Assets" rows={data.assets} total={data.totalAssets}
            color={{ bg: 'bg-blue-50', border: 'border-blue-100', title: 'text-blue-900' }} />
          <Section title="Liabilities" rows={data.liabilities} total={data.totalLiabilities}
            color={{ bg: 'bg-red-50', border: 'border-red-100', title: 'text-red-900' }} />
          <Section title="Equity" rows={data.equity} total={data.totalEquity}
            color={{ bg: 'bg-green-50', border: 'border-green-100', title: 'text-green-900' }} />

          <div className="card p-5 flex justify-between items-center bg-gray-50">
            <span className="font-bold text-lg">Total Liabilities + Equity</span>
            <span className="font-bold text-xl">{fmt(data.totalLiabilities + data.totalEquity)}</span>
          </div>
          {Math.abs(data.totalAssets - (data.totalLiabilities + data.totalEquity)) > 0.01 && (
            <p className="text-sm text-red-600 text-center">
              Balance sheet does not balance — difference: {fmt(Math.abs(data.totalAssets - data.totalLiabilities - data.totalEquity))}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
