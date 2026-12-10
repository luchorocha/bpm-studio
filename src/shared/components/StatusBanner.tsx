import type { ReactNode } from 'react';

export type BannerVariant = 'info' | 'success' | 'warning' | 'danger';

interface StatusBannerProps {
  variant?: BannerVariant;
  children: ReactNode;
  action?: ReactNode;
  role?: 'status' | 'alert';
}

export function StatusBanner({
  variant = 'info',
  children,
  action,
  role = 'status',
}: StatusBannerProps) {
  return (
    <div className="status-banner" data-variant={variant} role={role}>
      <div>{children}</div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}
