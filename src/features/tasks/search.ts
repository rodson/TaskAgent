// 纯函数：关键词搜索（research R12）

/** 转义 LIKE 通配符，配合 `LIKE ? ESCAPE '\'` 使用，使 % 与 _ 按字面量匹配 */
export function escapeLike(keyword: string): string {
  return keyword.replace(/[\\%_]/g, (c) => `\\${c}`);
}
