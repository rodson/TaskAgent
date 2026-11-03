"use client";

import { Icon } from "@/components/ui/icon";
import { useOnline } from "./use-offline-guard";

/** 断网时在顶部常驻提示（FR-035、research R10） */
export function OfflineBanner() {
  const online = useOnline();
  return (
    <div role="alert" className="contents">
      {!online && (
        <p className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-danger px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-meta text-danger-foreground">
          <Icon name="wifi-off" size="sm" />
          网络不可用，修改不会被保存
        </p>
      )}
    </div>
  );
}
