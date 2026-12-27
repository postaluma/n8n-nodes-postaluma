import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { channelsOf, request } from './api';
import { channelOperations, postFields, postOperations } from './fields';
import { createPost, listPosts, updatePost } from './post';

const NAMES: Record<string, string> = {
	linkedin: 'LinkedIn',
	tiktok: 'TikTok',
	youtube: 'YouTube',
};
const nameOf = (network: string) =>
	NAMES[network] ?? network.charAt(0).toUpperCase() + network.slice(1);

export class Postaluma implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Postaluma',
		name: 'postaluma',
		icon: {
			light: 'file:../../icons/postaluma.svg',
			dark: 'file:../../icons/postaluma.dark.svg',
		},
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Plan and publish social media posts',
		defaults: { name: 'Postaluma' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'postalumaApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				default: 'post',
				options: [
					{ name: 'Channel', value: 'channel' },
					{ name: 'Post', value: 'post' },
				],
			},
			channelOperations,
			postOperations,
			...postFields,
		],
	};

	methods = {
		loadOptions: {
			async getChannels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const channels = await channelsOf.call(this);
				return channels.map(({ id, name, network }) => ({
					name: `${name} (${nameOf(network)})`,
					value: id,
				}));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const done: INodeExecutionData[] = [];
		const isPost = this.getNodeParameter('resource', 0) === 'post';
		const operation = this.getNodeParameter('operation', 0) as string;

		const run = async (index: number): Promise<IDataObject | IDataObject[]> => {
			if (!isPost) return channelsOf.call(this);
			if (operation === 'create') return createPost.call(this, index);
			if (operation === 'getAll') return listPosts.call(this, index);
			const id = encodeURIComponent(String(this.getNodeParameter('postId', index)).trim());
			if (operation === 'update') return updatePost.call(this, index, id);
			if (operation === 'delete') {
				await request.call(this, 'DELETE', `/posts/${id}`, {}, index);
				return { deleted: true };
			}
			const { post } = await request.call(this, 'GET', `/posts/${id}`, {}, index);
			return post as IDataObject;
		};

		for (let index = 0; index < this.getInputData().length; index++) {
			try {
				const found = await run(index);
				done.push(
					...this.helpers.constructExecutionMetaData(this.helpers.returnJsonArray(found), {
						itemData: { item: index },
					}),
				);
			} catch (error) {
				if (!this.continueOnFail()) {
					throw error instanceof NodeOperationError
						? error
						: new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: index });
				}
				done.push({
					json: { error: (error as Error).message },
					pairedItem: { item: index },
				});
			}
		}
		return [done];
	}
}
