import PageTitle from './PageTitle';

/** The frame every tool uses: same width, title position, button placement and spacing. */
export default function ToolPage({ icon, title, description, onInfo, actions, children }) {
  return (
    <div className="fx-page space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <PageTitle icon={icon} title={title} description={description} onInfo={onInfo} />
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
