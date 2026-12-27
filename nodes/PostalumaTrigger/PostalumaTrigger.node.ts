import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { request } from '../Postaluma/api';

const MAX_AGE_SEC = 300;

/** Signed with our secret as standardwebhooks.com describes, and not an old one again. */
const isOurs = (headers: IDataObject, body: string, secret: string): boolean => {
	const id = String(headers['webhook-id'] ?? '');
	const time = String(headers['webhook-timestamp'] ?? '');
	if (!(Math.abs(Date.now() / 1000 - Number(time)) < MAX_AGE_SEC)) return false;
	const right = createHmac('sha256', Buffer.from(secret.replace('whsec_', ''), 'base64'))
		.update(`${id}.${time}.${body}`)
		.digest();
	return String(headers['webhook-signature'] ?? '')
		.split(' ')
		.map((signature) => Buffer.from(signature.replace(/^v1,/, ''), 'base64'))
		.some((given) => given.length === right.length && timingSafeEqual(given, right));
};

export class PostalumaTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Postaluma Trigger',
		name: 'postalumaTrigger',
		icon: {
			light: 'file:../../icons/postaluma.svg',
			dark: 'file:../../icons/postaluma.dark.svg',
		},
		group: ['trigger'],
		version: 1,
		subtitle:
			'={{$parameter["events"].length === 3 ? "any result" : $parameter["events"].join(", ")}}',
		description: 'Starts when a social media post is out, or didn’t go out',
		defaults: { name: 'Postaluma Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'postalumaApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['published', 'partial', 'failed'],
				options: [
					{
						name: 'Post Didn’t Go Out',
						value: 'failed',
						description: 'It’s out nowhere. Each channel says why.',
					},
					{
						name: 'Post Is Out',
						value: 'published',
						description: 'It’s out on all its channels',
					},
					{
						name: 'Post Is Out on Some Channels',
						value: 'partial',
						description: 'The others say why it isn’t out there',
					},
				],
			},
		],
		usableAsTool: undefined,
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const url = this.getNodeWebhookUrl('default');
				const { webhooks } = await request.call(this, 'GET', '/webhooks');
				const known = (webhooks as IDataObject[]).find((hook) => hook.url === url);
				if (!known) return false;
				if (known.id === data.webhookId && data.secret) return true;
				// Added by somebody else, so its secret is lost. We make our own.
				await request.call(this, 'DELETE', `/webhooks/${known.id}`);
				return false;
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const url = this.getNodeWebhookUrl('default');
				const { webhook, secret } = await request.call(this, 'POST', '/webhooks', {
					body: { url },
				});
				const data = this.getWorkflowStaticData('node');
				data.webhookId = (webhook as IDataObject).id;
				data.secret = secret;
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (data.webhookId) {
					try {
						await request.call(this, 'DELETE', `/webhooks/${data.webhookId}`);
					} catch (error) {
						// Deleted in Postaluma already: that’s what we wanted.
						if ((error as { httpCode?: string }).httpCode !== '404') return false;
					}
				}
				delete data.webhookId;
				delete data.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const { secret } = this.getWorkflowStaticData('node');
		const { rawBody } = this.getRequestObject() as { rawBody?: Buffer };
		const body = rawBody?.toString('utf8') ?? JSON.stringify(this.getBodyData());
		if (!secret || !isOurs(this.getHeaderData() as IDataObject, body, String(secret))) {
			this.getResponseObject().status(401).json({ error: 'The signature is wrong' });
			return { noWebhookResponse: true };
		}
		const { type, data } = this.getBodyData() as { type?: string; data?: IDataObject };
		const post = data?.post as IDataObject | undefined;
		const events = this.getNodeParameter('events') as string[];
		if (type !== 'post.finished' || !post || !events.includes(String(post.status))) return {};
		return { workflowData: [this.helpers.returnJsonArray(post)] };
	}
}
