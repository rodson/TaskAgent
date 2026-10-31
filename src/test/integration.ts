// 集成测试共用的小工具

/** 构造 FormData；数组值按多值字段依次 append，undefined 跳过 */
export function fd(values: Record<string, string | string[] | undefined>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) data.append(key, v);
  }
  return data;
}
