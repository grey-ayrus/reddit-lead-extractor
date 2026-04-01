import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { getExportUrl } from '../lib/api';

export function ExportButton() {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          aria-haspopup="menu"
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white font-medium text-sm hover:bg-accent-hover transition-colors min-h-[44px]"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Export
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="w-48 rounded-xl bg-surface-2 border border-border shadow-xl z-50 overflow-hidden p-1 animate-in fade-in-0 zoom-in-95"
          sideOffset={8}
          align="end"
        >
          <DropdownMenu.Item asChild>
            <a
              href={getExportUrl('csv')}
              download
              className="flex items-center gap-3 px-3 py-2.5 text-sm text-text rounded-lg hover:bg-surface-3 transition-colors cursor-pointer outline-none focus:bg-surface-3"
            >
              <FileText className="h-4 w-4 text-success" aria-hidden="true" />
              Export as CSV
            </a>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild>
            <a
              href={getExportUrl('excel')}
              download
              className="flex items-center gap-3 px-3 py-2.5 text-sm text-text rounded-lg hover:bg-surface-3 transition-colors cursor-pointer outline-none focus:bg-surface-3"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Export as Excel
            </a>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
