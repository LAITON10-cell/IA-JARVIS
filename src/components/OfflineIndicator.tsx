import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-[#F59E0B]/50 bg-[#241A09] px-3.5 py-2 text-xs font-medium text-[#FDE68A] shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
      <span>Sin conexión · Mostrando datos locales</span>
    </div>
  );
}
