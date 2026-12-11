import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, Info } from 'lucide-react';

interface StatusLabelProps {
  status: string;
}

export const StatusLabel: React.FC<StatusLabelProps> = ({ status }) => {
  const s = status.toLowerCase();

  if (
    s.includes('healthy') ||
    s.includes('online') ||
    s.includes('active') ||
    s.includes('approved') ||
    s.includes('completed') ||
    s.includes('received') ||
    s.includes('recovered') ||
    s.includes('delivered') ||
    s.includes('present') ||
    s.includes('confirmed')
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (
    s.includes('critical') ||
    s.includes('sick') ||
    s.includes('quarantine') ||
    s.includes('disconnected') ||
    s.includes('overdue') ||
    s.includes('failed') ||
    s.includes('cancelled')
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (
    s.includes('warning') ||
    s.includes('treatment') ||
    s.includes('observation') ||
    s.includes('awaiting') ||
    s.includes('pending') ||
    s.includes('ordered') ||
    s.includes('moderate')
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (s.includes('progress') || s.includes('routine')) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <Info className="w-3.5 h-3.5 shrink-0" />
      <span>{status}</span>
    </span>
  );
};
