import { getDueReminders } from "@/features/tasks/queries";
import { ReminderCenter } from "./reminder-center";

/** 读取待显示的提醒交给客户端；不渲染可见内容，因此 Suspense 占位为 null */
export async function ReminderFeed() {
  return <ReminderCenter reminders={await getDueReminders()} />;
}
