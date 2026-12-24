import PageTitle from './PageTitle';

/** The top of every tool: title on the left, the page's buttons (children) on the right. */
export default function PageHeader({ children, className = '', ...title }) {
  return (
    <header className={`flex flex-col justify-between gap-4 sm:flex-row sm:items-start ${className}`}>
      <PageTitle {...title} />
      {children && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{children}</div>}
    </header>
  );
}
