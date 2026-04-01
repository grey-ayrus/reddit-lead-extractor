import { useState } from 'react';
import { Lead } from '../lib/api';
import { LeadCard } from './LeadCard';

interface KanbanBoardProps {
  leads: Lead[];
  onUpdate: (lead: Lead) => void;
}

const COLUMNS = [
  { id: 'new', label: 'New', color: 'border-blue-500/30 bg-blue-500/5 text-blue-400' },
  { id: 'contacted', label: 'Contacted', color: 'border-amber-500/30 bg-amber-500/5 text-amber-400' },
  { id: 'interested', label: 'Interested', color: 'border-emerald-500/30 bg-emerald-500/5 text-emerald-400' },
  { id: 'archived', label: 'Archived', color: 'border-zinc-500/30 bg-zinc-500/5 text-zinc-400' },
];

export function KanbanBoard({ leads, onUpdate }: KanbanBoardProps) {
  const [draggedLeadId, setDraggedLeadId] = useState<number | null>(null);

  const handleDragStart = (e: React.DragEvent, id: number) => {
    setDraggedLeadId(id);
    // Required for Firefox
    e.dataTransfer.setData('text/plain', id.toString());
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = (e: React.DragEvent, status: string) => {
    e.preventDefault();
    if (draggedLeadId === null) return;
    
    const lead = leads.find(l => l.id === draggedLeadId);
    if (lead && lead.status !== status) {
      // Optimistic update could happen here, or just trigger the API call
      // using the existing `updateLeadStatus` which the parent handles via `onUpdate`?
      // Wait, the parent just takes the updated lead object.
      // But we need to call the API to update it.
      // Actually `LeadCard` already does this inside `handleStatus`, but we want it for drop.
      // Let's pass a custom trigger up, or just update the UI optimistically and fire API.
      
      // Let's fire a dummy onUpdate with the new status immediately so it moves in UI,
      // and we can also call the API here. Wait, `KanbanBoard` shouldn't call API if we want it clean,
      // but it's easier if `onStatusDrop` is a prop or we just import `updateLeadStatus`.
      handleStatusChange(lead, status);
    }
    setDraggedLeadId(null);
  };

  const handleStatusChange = async (lead: Lead, newStatus: string) => {
    // Import API inside the component dynamically or just at top
    import('../lib/api').then(({ updateLeadStatus }) => {
      updateLeadStatus(lead.id, { status: newStatus })
        .then(updated => onUpdate(updated))
        .catch(() => {
          // Revert or show error
          import('react-hot-toast').then(({ default: toast }) => toast.error('Failed to update status'));
        });
    });
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-4 h-[calc(100vh-220px)] min-h-[500px] snap-x snap-mandatory">
      {COLUMNS.map(col => {
        const columnLeads = leads.filter(l => (l.status || 'new') === col.id);
        
        return (
          <div
            key={col.id}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, col.id)}
            className="flex-shrink-0 w-[350px] flex flex-col rounded-2xl bg-surface-2 border border-border overflow-hidden snap-start"
          >
            <div className={`px-4 py-3 border-b flex items-center justify-between ${col.color.split(' ')[0]} ${col.color.split(' ')[1]}`}>
              <h3 className={`font-semibold ${col.color.split(' ')[2]}`}>{col.label}</h3>
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-surface-3 text-dim">
                {columnLeads.length}
              </span>
            </div>
            
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {columnLeads.map(lead => (
                <div
                  key={lead.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, lead.id)}
                  className={`cursor-grab active:cursor-grabbing transition-transform ${draggedLeadId === lead.id ? 'opacity-50 scale-95' : ''}`}
                >
                  {/* Reuse LeadCard but it might be too tall. It will automatically flow down. */}
                  <div className="pointer-events-auto">
                    <LeadCard lead={lead} onUpdate={onUpdate} />
                  </div>
                </div>
              ))}
              {columnLeads.length === 0 && (
                <div className="h-full flex items-center justify-center text-sm text-dim/50 border-2 border-dashed border-border/50 rounded-xl p-8 text-center">
                  Drop leads here
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
