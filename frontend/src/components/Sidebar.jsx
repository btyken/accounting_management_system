import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

const nav = [
  { label: 'Dashboard', path: '/', icon: '📊' },
  { label: 'Chart of Accounts', path: '/accounts', icon: '📋' },
  { label: 'Journal Entries', path: '/journal-entries', icon: '📒' },
  { divider: true, label: 'Accounts Receivable' },
  { label: 'Customers', path: '/customers', icon: '👥' },
  { label: 'Invoices', path: '/invoices', icon: '🧾' },
  { divider: true, label: 'Accounts Payable' },
  { label: 'Vendors', path: '/vendors', icon: '🏢' },
  { label: 'Bills', path: '/bills', icon: '📄' },
  { divider: true, label: 'Reports' },
  { label: 'Profit & Loss', path: '/reports/profit-loss', icon: '📈' },
  { label: 'Balance Sheet', path: '/reports/balance-sheet', icon: '⚖️' },
  { label: 'Cash Flow', path: '/reports/cash-flow', icon: '💰' },
  { label: 'AR Aging', path: '/reports/ar-aging', icon: '🕐' },
  { label: 'AP Aging', path: '/reports/ap-aging', icon: '🕑' },
  { label: 'AR Summary', path: '/reports/ar-summary', icon: '📑' },
  { label: 'AP Summary', path: '/reports/ap-summary', icon: '📃' },
];

export default function Sidebar() {
  const location = useLocation();
  return (
    <aside className="w-56 min-h-screen bg-gray-900 text-gray-100 flex flex-col flex-shrink-0">
      <div className="px-5 py-5 border-b border-gray-700">
        <h1 className="text-lg font-bold text-white">AcctSystem</h1>
        <p className="text-xs text-gray-400 mt-0.5">Finance & Accounting</p>
      </div>
      <nav className="flex-1 py-3 overflow-y-auto">
        {nav.map((item, i) => {
          if (item.divider) {
            return (
              <div key={i} className="px-4 pt-4 pb-1">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{item.label}</p>
              </div>
            );
          }
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-4 py-2 mx-2 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-primary-600 text-white'
                    : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                }`
              }
            >
              <span className="text-base">{item.icon}</span>
              {item.label}
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
}
