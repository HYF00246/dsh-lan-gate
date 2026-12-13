import assert from "node:assert/strict"
import net from "node:net"
import test from "node:test"

import {
	createProxyServer,
	filterResponseHeaders,
	isForwardablePath,
	pathOf,
	rewriteRequestHeaders,
} from "../lib/proxy.js"

const AUTHORITY = "127.0.0.1:54362"
const SECRET = "test-secret"

test("isForwardablePath 只放行代理需要的路径", () => {
	assert.equal(isForwardablePath("/"), true)
	assert.equal(isForwardablePath("/index.html"), true)
	assert.equal(isForwardablePath("/favicon.ico"), true)
	assert.equal(isForwardablePath("/assets/index-abc.js"), true)
	assert.equal(isForwardablePath("/plugins/foo/client.js"), true)
	assert.equal(isForwardablePath("/plugins/events"), true)
	assert.equal(isForwardablePath("/api/remote.mux"), true)
	assert.equal(isForwardablePath("/__lan_gate/state"), true)

	assert.equal(isForwardablePath("/connect"), false, "/connect 会签发 API 凭据，必须挡住")
	assert.equal(isForwardablePath("/unknown"), false)
	assert.equal(isForwardablePath(""), false)
	assert.equal(isForwardablePath(undefined), false)
})

test("pathOf 解析 pathname，非法输入返回空串", () => {
	assert.equal(pathOf("/api/remote.mux?x=1"), "/api/remote.mux")
	assert.equal(pathOf(undefined), "/")
})

test("rewriteRequestHeaders：改写 Host/Origin、删除 Sec-Fetch-Site、注入私密头", () => {
	const out = rewriteRequestHeaders({
		host: "192.168.137.1:18080",
		origin: "http://192.168.137.1:18080",
		"sec-fetch-site": "same-origin",
		referer: "http://192.168.137.1:18080/s/1",
		accept: "text/html",
	}, { authority: AUTHORITY, secret: SECRET })

	assert.equal(out.host, AUTHORITY)
	assert.equal(out.origin, `http://${AUTHORITY}`)
	assert.equal(out["sec-fetch-site"], undefined)
	assert.equal(out.referer, `http://${AUTHORITY}/s/1`)
	assert.equal(out.accept, "text/html")
	assert.equal(out["x-lan-gate-key"], SECRET)
})

test("rewriteRequestHeaders：丢弃客户端自带私密头（防伪造）", () => {
	const out = rewriteRequestHeaders({
		"x-lan-gate-key": "forged",
		accept: "text/html",
	}, { authority: AUTHORITY, secret: SECRET })
	assert.equal(out["x-lan-gate-key"], SECRET)
})

test("rewriteRequestHeaders：普通请求丢掉逐跳头", () => {
	const out = rewriteRequestHeaders({
		connection: "keep-alive",
		"keep-alive": "timeout=5",
		"proxy-connection": "keep-alive",
		"transfer-encoding": "chunked",
		te: "trailers",
		trailer: "x",
		"proxy-authorization": "x",
	}, { authority: AUTHORITY, secret: SECRET })

	for (const key of ["connection", "keep-alive", "proxy-connection", "transfer-encoding", "te", "trailer", "proxy-authorization"]) {
		assert.equal(out[key], undefined, `${key} 不应转发`)
	}
})

test("rewriteRequestHeaders：upgrade 请求保留 Connection/Upgrade/Sec-WebSocket-*", () => {
	const out = rewriteRequestHeaders({
		host: "192.168.137.1:18080",
		connection: "Upgrade",
		upgrade: "websocket",
		"sec-websocket-key": "abc",
		"sec-websocket-version": "13",
		"sec-websocket-protocol": "dsh.remote.v1",
		"sec-websocket-extensions": "permessage-deflate",
		"sec-fetch-site": "same-origin",
		"proxy-connection": "keep-alive",
	}, { authority: AUTHORITY, secret: SECRET, upgrade: true })

	assert.equal(out.connection, "Upgrade")
	assert.equal(out.upgrade, "websocket")
	assert.equal(out["sec-websocket-key"], "abc")
	assert.equal(out["sec-websocket-version"], "13")
	assert.equal(out["sec-websocket-protocol"], "dsh.remote.v1")
	assert.equal(out["sec-websocket-extensions"], "permessage-deflate")
	assert.equal(out["sec-fetch-site"], undefined)
	assert.equal(out["proxy-connection"], undefined)
	assert.equal(out.host, AUTHORITY)
	assert.equal(out["x-lan-gate-key"], SECRET)
})

test("filterResponseHeaders：丢掉逐跳头与 Set-Cookie", () => {
	const out = filterResponseHeaders({
		"content-type": "text/html",
		"set-cookie": ["dsh-auth-abc=xyz; HttpOnly"],
		connection: "keep-alive",
		"transfer-encoding": "chunked",
		"content-encoding": "gzip",
	})

	assert.equal(out["content-type"], "text/html")
	assert.equal(out["content-encoding"], "gzip")
	assert.equal(out["set-cookie"], undefined)
	assert.equal(out.connection, undefined)
	assert.equal(out["transfer-encoding"], undefined)
})

test("close() 在仍有活跃连接时也能及时返回（不会卡在 stopping）", async () => {
	const { server, close } = createProxyServer({
		webServer: { getOrigin: () => "http://127.0.0.1:1" },
		secret: SECRET,
	})

	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
	const { port } = server.address()
	const socket = net.connect(port, "127.0.0.1")
	await new Promise((resolve) => socket.once("connect", resolve))

	const startedAt = Date.now()
	await close()
	const elapsed = Date.now() - startedAt

	assert.ok(elapsed < 2500, `close() 用了 ${elapsed}ms，说明还在等连接自己结束`)
	socket.destroy()
})
