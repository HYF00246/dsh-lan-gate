/**
 * 代理的身份：一个进程内的 owner Peer + 一个只认私密请求头的认证 Provider。
 *
 * DSH 0.3 起，WebServer 路由默认要求认证，并由 `ctx.connection.authentication`
 * 上注册的 Provider 判定。本插件不去伪造 Cookie，而是：
 *
 *   1. 启动时创建**一个** owner Peer（`connection.createPeer`）；
 *   2. 注册一个 Provider：只有带 `x-lan-gate-key: <随机密钥>` 头的请求才返回该 Peer；
 *   3. 代理转发时注入这个头、并剥掉客户端自带的同名头。
 *
 * 密钥只存在于进程内存里，局域网上的设备无法伪造；手机浏览器拿不到它，
 * 所有请求都经代理补上。
 *
 * @module dsh-lan-gate/identity
 */

import { randomBytes, timingSafeEqual } from "node:crypto"

/** 代理与 DSH 之间的私密请求头。 */
export const IDENTITY_HEADER = "x-lan-gate-key"

/**
 * 读取请求头（兼容 Headers 与 node 的原始 headers 对象）。
 * @param {Headers | Record<string, string | string[] | undefined>} headers - 请求头。
 * @param {string} name - 小写头名。
 * @returns {string | undefined}
 */
export function readHeader(headers, name) {
	if (headers === null || headers === undefined) return undefined
	if (typeof headers.get === "function") return headers.get(name) ?? undefined
	const value = headers[name]
	if (typeof value === "string") return value
	if (Array.isArray(value)) return value[0]
	return undefined
}

/**
 * 比较两个字符串是否相等（定长、常数时间）。
 * @param {string} actual - 实际值。
 * @param {string} expected - 期望值。
 * @returns {boolean}
 */
export function secretMatches(actual, expected) {
	const a = Buffer.from(actual, "utf8")
	const b = Buffer.from(expected, "utf8")
	if (a.length !== b.length) return false
	return timingSafeEqual(a, b)
}

/**
 * 创建 Peer 身份与认证 Provider。
 * @param {object} options - 依赖。
 * @param {object} options.connection - DSH connection 服务。
 * @param {() => string} [options.secretFactory] - 密钥生成器（测试可替换）。
 * @returns {{ secret: string, peer: object, dispose(): Promise<void> }}
 */
export function createIdentity({ connection, secretFactory }) {
	if (typeof connection?.createPeer !== "function") {
		throw new Error("lan-gate: connection.createPeer 不可用（DSH 版本不匹配？）")
	}
	if (connection.authentication === undefined || typeof connection.authentication.register !== "function") {
		throw new Error("lan-gate: connection.authentication 不可用（DSH 版本不匹配？）")
	}

	const secret = (secretFactory ?? (() => randomBytes(32).toString("base64url")))()
	const peer = connection.createPeer({ principal: { kind: "owner" }, interactions: "answer" })

	const unregister = connection.authentication.register({
		/**
		 * 只有携带正确密钥的请求才被认定为该 Peer。
		 * @param {{ headers: Headers | Record<string, string | readonly string[] | undefined> }} request - 请求。
		 * @returns {object | undefined}
		 */
		authenticate(request) {
			const value = readHeader(request.headers, IDENTITY_HEADER)
			if (typeof value !== "string") return undefined
			return secretMatches(value, secret) ? peer : undefined
		},
	})

	return {
		secret,
		peer,
		async dispose() {
			try {
				await unregister()
			} catch { /* 已经撤回 */ }
			try {
				await peer.dispose()
			} catch { /* 已经释放 */ }
		},
	}
}
