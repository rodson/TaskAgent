"use client";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p>出错了，请稍后再试。</p>
      <button
        type="button"
        onClick={reset}
        className="min-h-11 rounded-xl bg-primary px-5 text-primary-foreground"
      >
        重试
      </button>
    </div>
  );
}
