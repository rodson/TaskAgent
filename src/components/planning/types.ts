/** /plan 四个视图共享的上下文，由页面在 <Suspense> 内解析后下发 */
export type PlanContext = {
  scope: "day" | "week";
  mode: "plan" | "review";
  /** 日视图为所选日；周视图为该周周一 */
  date: string;
  /** 当前所选日期所在周的周一（两种视图都需要，用于生成「待安排」选项） */
  monday: string;
  /** 用户时区的今天（YYYY-MM-DD） */
  today: string;
  timeZone: string;
};
