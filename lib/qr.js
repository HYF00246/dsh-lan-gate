/**
 * 二维码生成：把访问地址渲染成 SVG。
 *
 * 使用 vendored 的 `qrcode-generator`（MIT，见 vendor/NOTICE.md）。
 * 只在 Host 侧调用，浏览器拿到的是普通 SVG 图片。
 *
 * @module dsh-lan-gate/qr
 */

import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const qrcode = require("../vendor/qrcode.cjs")

/**
 * 生成二维码 SVG。
 * @param {string} text - 要编码的内容（通常是 `http://host:port`）。
 * @param {{ cellSize?: number, margin?: number }} [options] - 渲染尺寸。
 * @returns {string} SVG 文本。
 */
export function qrSvg(text, options = {}) {
	const cellSize = options.cellSize ?? 6
	const margin = options.margin ?? 4
	// 0 = 自动选择版本，M = 中等纠错（手机扫描足够）
	const code = qrcode(0, "M")
	code.addData(text)
	code.make()
	return code.createSvgTag({ cellSize, margin })
}
