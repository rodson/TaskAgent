import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS 主屏幕图标需要 PNG，由此在构建时生成（与 icon.svg、侧栏标志同款：圆圈 + 对勾，research R11）
export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0d0d0d",
      }}
    >
      <svg width="180" height="180" viewBox="0 0 64 64">
        <g fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="32" r="16" />
          <path d="M25 32.5l5 5 9-10" />
        </g>
      </svg>
    </div>,
    size,
  );
}
