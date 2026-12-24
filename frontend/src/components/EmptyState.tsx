import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  body?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="panel flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
      {icon && <div className="text-muted-ink">{icon}</div>}
      <h3 className="text-lg font-semibold text-ink">{title}</h3>
      {body && <p className="max-w-sm text-sm text-muted-ink">{body}</p>}
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
