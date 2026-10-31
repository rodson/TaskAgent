"use client";

/**
 * 路由级错误边界：请求途中断网等导致 Server Action 抛错时显示（research R10）。
 * “重试”调用 reset() 重新渲染路由，表单随之重新挂载并由 useFormDraft 填回草稿。
 */
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 px-4 py-16 text-center">
      <p role="alert">保存失败，请检查网络后重试</p>
      <button
        type="button"
        onClick={reset}
        className="min-h-11 rounded-full bg-primary px-5 text-primary-foreground active:opacity-80"
      >
        重试
      </button>
    </div>
  );
}
