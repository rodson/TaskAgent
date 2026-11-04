import { TopBar } from "@/components/shell/top-bar";

/** 与首屏同构的加载占位，避免 CLS（research R6、002 R9） */
export function PlanSkeleton() {
  return (
    <>
      <TopBar title="计划与回顾" />
      <main
        aria-busy="true"
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2 px-2 pt-1"
      >
        <div className="h-11 rounded-full bg-selected" />
        <div className="h-11 rounded-full bg-selected" />
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-[52px] rounded-[10px] bg-selected" />
        ))}
      </main>
    </>
  );
}
