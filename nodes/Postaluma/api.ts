import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

type Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

export interface Channel extends IDataObject {
	id: string;
	network: string;
	name: string;
}

/** What Postaluma said, wherever this version of n8n keeps it. */
const reasonOf = (error: unknown): string | undefined => {
	const { response, context, cause } = error as {
		response?: { data?: unknown; body?: unknown };
		context?: { data?: unknown };
		cause?: unknown;
	};
	for (const said of [response?.data, response?.body, context?.data]) {
		const reason = (said as { error?: unknown } | undefined)?.error;
		if (typeof reason === 'string') return reason;
	}
	return cause ? reasonOf(cause) : undefined;
};

export async function request(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	more: Partial<IHttpRequestOptions> = {},
	itemIndex = 0,
): Promise<IDataObject> {
	const { baseUrl } = await this.getCredentials('postalumaApi');
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(this, 'postalumaApi', {
			method,
			url: `${baseUrl}/v1${path}`,
			json: true,
			...more,
		})) as IDataObject;
	} catch (error) {
		// It says in plain words what to do, such as “Bluesky: 12 characters over the limit”.
		const message = reasonOf(error);
		throw new NodeApiError(this.getNode(), error as JsonObject, {
			itemIndex,
			...(message ? { message } : {}),
		});
	}
}

export async function channelsOf(this: Context): Promise<Channel[]> {
	const { channels } = await request.call(this, 'GET', '/channels');
	return channels as Channel[];
}
