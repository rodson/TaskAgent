import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";

import { ReminderFeed } from "@/components/reminders/reminder-feed";
import { OfflineBanner } from "@/components/shell/offline-banner";
import { Sidebar } from "@/components/shell/sidebar";
import { TimezoneSync } from "@/components/shell/timezone-sync";
import { ToastProvider } from "@/components/shell/toast-region";
import { TooltipLayer } from "@/components/ui/tooltip-layer";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "TaskAgent", template: "%s · TaskAgent" },
  description: "任务管理应用",
  applicationName: "TaskAgent",
  appleWebApp: { capable: true, title: "TaskAgent", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // 允许内容延伸到刘海/圆角区域，配合 env(safe-area-inset-*) 使用
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#212121" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-dvh">
        <ToastProvider>
          {/* 类 ChatGPT 外壳：左侧导航（移动端为抽屉）+ 居中内容列 */}
          <div className="flex min-h-dvh">
            <Sidebar />
            <div className="flex min-w-0 flex-1 flex-col">
              <OfflineBanner />
              {children}
            </div>
          </div>
          <TimezoneSync />
          <TooltipLayer />
          <Suspense fallback={null}>
            <ReminderFeed />
          </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
