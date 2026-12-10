import type { ReactNode } from 'react';

interface CardProps {
  title?: string;
  subtitle?: string;
  headerAction?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({ title, subtitle, headerAction, children, className = '' }: CardProps) {
  return (
    <section className={`studio-card ${className}`.trim()}>
      {title || headerAction ? (
        <div className="studio-card-header">
          <div>
            {title ? <h2 className="studio-card-title">{title}</h2> : null}
            {subtitle ? <p className="studio-card-subtitle">{subtitle}</p> : null}
          </div>
          {headerAction ? <div>{headerAction}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
