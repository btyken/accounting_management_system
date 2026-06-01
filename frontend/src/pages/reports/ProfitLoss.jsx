import React, { useState } from 'react';
import api from '../../api/client';
import { startOfMonth, endOfMonth, format, subMonths } from 'date-fns';

function fmt(n) {
  return parseFloat(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

export default function ProfitLoss() {
  const now = new Date();
  const [startDate, setStartDate] = useState(format(startOfMonth(now), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(endOfMonth(now), 'yyyy-MM-dd'));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/reports/profit-loss?start_date=${startDate}&end_date=${endDate}`);
      setData(data);
    } finally {
      setLoading(false);
    }
  };

  const setPreset = (months) => {
    const start = subMonths(startOfMonth(now), months - 1);
    setStartDate(format(start, 'yyyy-MM-dd'));
    setEndDate(format(endOfMonth(now), 'yyyy-MM-dd'));
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="page-title">Profit & Loss</h1>

      <div className="card p-4 flex gap-4 items-end flex-wrap">
        <div>
          <label className="label">Start Date</label>
          <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label className="label">End Date</label>
          <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <button onClick={() => setPreset(1)} className="btn btn-sm btn-secondary">This Month</button>
          <button onClick={() => setPreset(3)} className="btn btn-sm btn-secondary">3 Months</button>
          <button onClick={() => setPreset(12)} className="btn btn-sm btn-secondary">YTD</button>
        </div>
        <button onClick={run} className="btn-primary" disabled={loading}>{loading ? 'Running…' : 'Run Report'}</button>
      </div>

      {data && (
        <div className="space-y-4">
          <div className="text-center text-sm text-gray-500">
            {format(new Date(startDate), 'MMMM d, yyyy')} – {format(new Date(endDate), 'MMMM d, yyyy')}
          </div>

          {/* Revenue */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 bg-blue-50 border-b border-blue-100">
              <h2 className="font-semibold text-blue-900">Revenue</h2>
            </div>
            <table className="w-full">
              <tbody className="divide-y divide-gray-50">
                {data.revenue.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2 text-sm">
                      <span className="font-mono text-xs text-gray-400 mr-2">{r.code}</span>{r.name}
                    </td>
                    <td className="px-4 py-2 text-sm text-right">{fmt(r.balance)}</td>
                  </tr>
                ))}
                {data.revenue.length === 0 && (
                  <tr><td colSpan={2} className="px-4 py-3 text-center text-sm text-gray-400">No revenue</td></tr>
                )}
              </tbody>
              <tfoot className="border-t border-blue-100 bg-blue-50">
                <tr>
                  <td className="px-4 py-2 font-semibold text-blue-900">Total Revenue</td>
                  <td className="px-4 py-2 font-semibold text-blue-900 text-right">{fmt(data.totalRevenue)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Expenses */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 bg-orange-50 border-b border-orange-100">
              <h2 className="font-semibold text-orange-900">Expenses</h2>
            </div>
            <table className="w-full">
              <tbody className="divide-y divide-gray-50">
                {data.expenses.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2 text-sm">
                      <span className="font-mono text-xs text-gray-400 mr-2">{r.code}</span>{r.name}
                    </td>
                    <td className="px-4 py-2 text-sm text-right">{fmt(Math.abs(r.balance))}</td>
                  </tr>
                ))}
                {data.expenses.length === 0 && (
                  <tr><td colSpan={2} className="px-4 py-3 text-center text-sm text-gray-400">No expenses</td></tr>
                )}
              </tbody>
              <tfoot className="border-t border-orange-100 bg-orange-50">
                <tr>
                  <td className="px-4 py-2 font-semibold text-orange-900">Total Expenses</td>
                  <td className="px-4 py-2 font-semibold text-orange-900 text-right">{fmt(data.totalExpenses)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Net Income */}
          <div className={`card p-5 flex justify-between items-center ${data.netIncome >= 0 ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
            <span className="font-bold text-lg">Net Income</span>
            <span className={`font-bold text-xl ${data.netIncome >= 0 ? 'text-green-700' : 'text-red-700'}`}>
              {fmt(data.netIncome)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
