import React from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const Toast: React.FC = () => {
  const { toast } = useApp();

  if (!toast) return null;

  const bgColors = {
    success: 'bg-surface-container-low border-primary/40 text-primary',
    info: 'bg-surface-container-low border-secondary/40 text-secondary',
    warning: 'bg-surface-container-low border-amber-500/40 text-amber-700',
    error: 'bg-surface-container-low border-red-500/40 text-red-500',
  };

  const icons = {
    success: CheckCircle2,
    info: Info,
    warning: AlertTriangle,
    error: AlertCircle,
  };

  const Icon = icons[toast.type];

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed bottom-6 right-6 z-50"
    >
      <div className={`flex items-center gap-3 px-4 py-3 rounded-lg border shadow-2xl ${bgColors[toast.type]} text-xs font-bold uppercase tracking-wider`}>
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{toast.message}</span>
      </div>
    </motion.div>
  );
};
