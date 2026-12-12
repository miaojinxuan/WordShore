/**
 * 天翼云函数计算根目录入口。
 * 当前控制台要求入口文件位于项目最外层，实际 HTTP 事件适配仍在 dist/index.js。
 */
export { handler } from './dist/index.js'
