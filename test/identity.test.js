import assert from "node:assert/strict"
import test from "node:test"

import { createIdentity, IDENTITY_HEADER, readHeader, secretMatches } from "../lib/identity.js"

/**
 * 造一个假的 connection 服务。
 * @returns {object} 假服务与观察点。
 */
function fakeConnection() {
	const peer = { id: "peer-1", dispose: async () => { peer.disposed = true } }
	const providers = []
	return {
		peer,
		providers,
		service: {
			createPeer(options) {
				peer.options = options
				return peer
			},
			authentication: {
				register(provider) {
					providers.push(provider)
					return async () => { provider.unregistered = true }
				},
			},
		},
	}
}

test("readHeader 兼容 Headers 与普通对象", () => {
	assert.equal(readHeader(new Headers({ "x-lan-gate-key": "abc" }), "x-lan-gate-key"), "abc")
	assert.equal(readHeader({ "x-lan-gate-key": "abc" }, "x-lan-gate-key"), "abc")
	assert.equal(readHeader({ "x-lan-gate-key": ["abc"] }, "x-lan-gate-key"), "abc")
	assert.equal(readHeader({}, "x-lan-gate-key"), undefined)
})

test("secretMatches 只接受完全相同的密钥", () => {
	assert.equal(secretMatches("abc", "abc"), true)
	assert.equal(secretMatches("abc", "abd"), false)
	assert.equal(secretMatches("abc", "abcd"), false)
	assert.equal(secretMatches("", "abc"), false)
})

test("createIdentity 创建 owner Peer 并只对正确密钥放行", async () => {
	const fake = fakeConnection()
	const identity = createIdentity({ connection: fake.service, secretFactory: () => "fixed-secret" })

	assert.equal(identity.secret, "fixed-secret")
	assert.equal(fake.providers.length, 1)
	assert.deepEqual(fake.peer.options, { principal: { kind: "owner" }, interactions: "answer" })

	const provider = fake.providers[0]
	assert.equal(provider.authenticate({ headers: { [IDENTITY_HEADER]: "fixed-secret" } }), fake.peer)
	assert.equal(provider.authenticate({ headers: { [IDENTITY_HEADER]: "wrong" } }), undefined)
	assert.equal(provider.authenticate({ headers: {} }), undefined)
	assert.equal(provider.authenticate({ headers: new Headers({ [IDENTITY_HEADER]: "fixed-secret" }) }), fake.peer)

	await identity.dispose()
	assert.equal(provider.unregistered, true)
	assert.equal(fake.peer.disposed, true)
})

test("缺少必要服务时给出明确错误", () => {
	assert.throws(() => createIdentity({ connection: {} }), /createPeer 不可用/u)
	assert.throws(
		() => createIdentity({ connection: { createPeer: () => ({}) } }),
		/authentication 不可用/u,
	)
})
