import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class PostalumaApi implements ICredentialType {
	name = 'postalumaApi';

	displayName = 'Postaluma API';

	icon: Icon = {
		light: 'file:../icons/postaluma.svg',
		dark: 'file:../icons/postaluma.dark.svg',
	};

	documentationUrl = 'https://postaluma.com/integrations/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'In Postaluma, open Settings, find “API” and press “New key”. A key opens one project.',
		},
		{
			displayName: 'Address',
			name: 'baseUrl',
			type: 'hidden',
			default: 'https://api.postaluma.com',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: { Authorization: '=Bearer {{$credentials.apiKey}}' },
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/v1/channels',
		},
	};
}
