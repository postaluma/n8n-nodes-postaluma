const assert = require('node:assert');
const { createHmac } = require('node:crypto');
const { beforeEach, test } = require('node:test');
const { Postaluma } = require('../dist/nodes/Postaluma/Postaluma.node.js');
const { PostalumaTrigger } = require('../dist/nodes/PostalumaTrigger/PostalumaTrigger.node.js');

const channels = [
	{ id: 'b', name: 'Oak', network: 'bluesky' },
	{ id: 'y', name: 'Oak', network: 'youtube' },
];
let asked;
let answers;
beforeEach(() => {
	asked = [];
	answers = {
		'GET /channels': { channels },
		'POST /posts': { post: { id: 'p' }, notes: ['A note'] },
		'POST /media': { media: { id: 'm' } },
		'GET /posts/p': { post: { id: 'p', channels: [{ id: 'y' }] } },
		'PATCH /posts/p': { post: { id: 'p' } },
		'DELETE /posts/p': { id: 'p' },
		'GET /posts': { posts: [{ id: 'p' }, { id: 'q' }] },
		'GET /webhooks': { webhooks: [] },
		'POST /webhooks': { webhook: { id: 'w' }, secret: 'whsec_c2VjcmV0' },
		'DELETE /webhooks/w': { id: 'w' },
		'DELETE /webhooks/old': { id: 'old' },
	};
});

/** As much of n8n as the node touches. */
const context = (parameters, more = {}) => ({
	getNodeParameter: (name, _, other) => parameters[name] ?? other,
	getInputData: () => [{ json: {} }],
	getNode: () => ({ id: 'node', name: 'Postaluma' }),
	getWorkflow: () => ({ id: 'flow' }),
	getExecutionId: () => '7',
	evaluateExpression: () => 0,
	continueOnFail: () => false,
	getCredentials: async () => ({ apiKey: 'k', baseUrl: 'https://api.test' }),
	helpers: {
		async httpRequestWithAuthentication(name, { method, url, ...options }) {
			const path = url.replace('https://api.test/v1', '');
			asked.push({ what: `${method} ${path}`, ...options });
			const answer = answers[`${method} ${path}`];
			if (answer?.status) {
				const { status, error } = answer;
				throw Object.assign(new Error('Request failed'), {
					response: { status, data: { error } },
					httpCode: String(status),
				});
			}
			return answer;
		},
		returnJsonArray: (given) => [given].flat().map((json) => ({ json })),
		constructExecutionMetaData: (items) => items,
		assertBinaryData: () => ({ fileName: 'cup.jpg', mimeType: 'image/jpeg' }),
		getBinaryDataBuffer: async () => Buffer.from('cup'),
	},
	...more,
});
const run = async (parameters, more) => {
	const [items] = await new Postaluma().execute.call(
		context({ resource: 'post', ...parameters }, more),
	);
	return items.map(({ json }) => json);
};

test('creates a post with everything filled in', async () => {
	const [post] = await run({
		...{ operation: 'create', channels: ['b', 'y'], text: 'Hi', when: 'next' },
		extra: {
			...{ binaryFields: 'data', fileUrls: 'https://a.test/2.jpg', altText: 'One\nTwo' },
			...{ firstComment: 'And', label: 'Shop', youtubeTitle: 'Film', requestKey: 'статья' },
			networkOptions: '{ "bluesky": { "x": 1 } }',
		},
	});
	assert.deepEqual(post, { id: 'p', notes: ['A note'] });
	const { body, headers } = asked.at(-1);
	assert.deepEqual(body, {
		text: 'Hi',
		channels: [
			{ id: 'b', options: { x: 1 } },
			{ id: 'y', options: { title: 'Film' } },
		],
		media: [
			{ id: 'm', alt: 'One' },
			{ url: 'https://a.test/2.jpg', alt: 'Two' },
		],
		...{ first_comment: { text: 'And' }, label: 'Shop', time: 'next' },
	});
	assert.equal(decodeURIComponent(headers['Idempotency-Key']), 'статья');
});

test('the same step of the same run asks with the same key', async () => {
	const create = { operation: 'create', channels: 'b, y', text: 'Hi', when: 'draft' };
	await run(create);
	await run(create);
	await run(create, { evaluateExpression: () => 1 });
	const [one, again, nextTurn] = asked.map(({ headers }) => headers['Idempotency-Key']);
	assert.equal(one, again);
	assert.notEqual(one, nextTurn);
	assert.deepEqual(asked[0].body, { text: 'Hi', channels: [{ id: 'b' }, { id: 'y' }] });
});

test('changes only what was filled in', async () => {
	await run({ operation: 'update', postId: ' p ', extra: { text: 'New' } });
	assert.deepEqual(asked.at(-1).body, { text: 'New' });
	await run({ operation: 'update', postId: 'p', extra: { youtubeTitle: 'Film' } });
	assert.deepEqual(asked.at(-1).body, { channels: [{ id: 'y', options: { title: 'Film' } }] });
});

test('gets, lists and deletes', async () => {
	assert.equal((await run({ operation: 'get', postId: 'p' }))[0].id, 'p');
	assert.deepEqual(await run({ operation: 'delete', postId: 'p' }), [{ deleted: true }]);
	const list = await run({
		operation: 'getAll',
		limit: 2,
		filters: { status: ['failed', 'draft'] },
	});
	assert.equal(list.length, 2);
	assert.deepEqual(asked.at(-1).qs, { limit: 2, status: 'failed,draft' });
	assert.equal((await run({ resource: 'channel', operation: 'getAll' })).length, 2);
});

test('says why it was refused', async () => {
	answers['POST /posts'] = { status: 400, error: 'Bluesky: 3 over the limit' };
	const create = { operation: 'create', channels: ['b'], text: 'Hi', when: 'now' };
	await assert.rejects(run(create), /3 over the limit/);
	const [json] = await run(create, { continueOnFail: () => true });
	assert.match(json.error, /3 over the limit/);
	await assert.rejects(run({ ...create, extra: { networkOptions: '{' } }), /valid JSON/);
});

test('adds, finds and removes its webhook', async () => {
	const data = {};
	const hook = context(
		{},
		{
			getWorkflowStaticData: () => data,
			getNodeWebhookUrl: () => 'https://n8n.test/1',
		},
	);
	const { checkExists, create, delete: remove } = new PostalumaTrigger().webhookMethods.default;
	assert.equal(await checkExists.call(hook), false);
	await create.call(hook);
	assert.deepEqual(data, { webhookId: 'w', secret: 'whsec_c2VjcmV0' });
	answers['GET /webhooks'] = { webhooks: [{ id: 'w', url: 'https://n8n.test/1' }] };
	assert.equal(await checkExists.call(hook), true);
	// One whose secret we don't have can't be checked, so it's made again.
	answers['GET /webhooks'] = { webhooks: [{ id: 'old', url: 'https://n8n.test/1' }] };
	assert.equal(await checkExists.call(hook), false);
	assert.equal(asked.at(-1).what, 'DELETE /webhooks/old');
	answers['DELETE /webhooks/w'] = { status: 404, error: 'Gone' };
	assert.equal(await remove.call(hook), true);
	assert.deepEqual(data, {});
});

test('starts only for our messages, and only for the chosen results', async () => {
	const secret = 'whsec_c2VjcmV0';
	const hear = async ({
		status = 'published',
		type = 'post.finished',
		age = 0,
		key = 'secret',
	}) => {
		const message = { type, data: { post: { id: 'p', status } } };
		const body = JSON.stringify(message);
		const time = String(Math.floor(Date.now() / 1000) - age);
		const signature = createHmac('sha256', key).update(`id.${time}.${body}`).digest('base64');
		let code = 200;
		const response = { status: (given) => ((code = given), response), json: () => response };
		const { workflowData } = await new PostalumaTrigger().webhook.call(
			context(
				{ events: ['published'] },
				{
					getWorkflowStaticData: () => ({ secret }),
					getRequestObject: () => ({ rawBody: Buffer.from(body) }),
					getHeaderData: () => ({
						...{ 'webhook-id': 'id', 'webhook-timestamp': time },
						'webhook-signature': `v1,${signature}`,
					}),
					getBodyData: () => message,
					getResponseObject: () => response,
				},
			),
		);
		return workflowData ? workflowData[0][0].json.id : code;
	};
	assert.equal(await hear({}), 'p');
	assert.equal(await hear({ status: 'failed' }), 200);
	assert.equal(await hear({ type: 'test' }), 200);
	assert.equal(await hear({ key: 'another' }), 401);
	assert.equal(await hear({ age: 3600 }), 401);
});
