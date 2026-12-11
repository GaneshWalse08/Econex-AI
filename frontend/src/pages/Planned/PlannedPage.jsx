import { Card } from '../../components/ui/Card.jsx';
import Badge from '../../components/ui/Badge.jsx';

/** Honest placeholder for modules from later phases. Shows no data, real or fake. */
export default function PlannedPage({ item }) {
  const Icon = item.icon;
  return (
    <Card className="mx-auto max-w-2xl py-12 text-center">
      <div className="mx-auto grid size-12 place-items-center rounded-xl bg-brand-500/10">
        <Icon className="size-6 text-brand-400" aria-hidden />
      </div>
      <h1 className="mt-5 text-xl font-semibold text-white">{item.label}</h1>
      <div className="mt-3 flex justify-center gap-2">
        <Badge tone="warning">Planned · Phase {item.phase}</Badge>
        <Badge>Module {item.module}</Badge>
      </div>
      <p className="mx-auto mt-4 max-w-md text-sm text-slate-400">
        This module is designed in the technical blueprint and will be implemented, integrated and tested in Phase {item.phase}.
        No placeholder figures are shown in the meantime.
      </p>
    </Card>
  );
}
