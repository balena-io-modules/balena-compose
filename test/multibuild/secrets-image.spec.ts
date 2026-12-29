import { expect } from 'chai';
import type * as Dockerode from 'dockerode';
import { Readable } from 'node:stream';
import * as TarUtils from 'tar-utils';

import {
	populateSecrets,
	removeSecrets,
} from '../../lib/multibuild/build-secrets';

describe('Build secrets images', () => {
	it('should not share an image between concurrent builds', async () => {
		const built: string[] = [];
		const removed: string[] = [];
		const docker = {
			getImage: (name: string) => ({
				remove: () => {
					removed.push(name);
					return Promise.resolve();
				},
			}),
			buildImage: async (context: Readable, opts: { t: string }) => {
				await TarUtils.drainStream(context);
				built.push(opts.t);
				return Readable.from(['{"stream":" ---> 0123456789ab\\n"}\n']);
			},
		} as unknown as Dockerode;
		const secrets = { test: { tmpDirectory: '/tmp/a', files: { a: 'Yg==' } } };

		await Promise.all([
			populateSecrets(docker, secrets, 'amd64', '/tmp'),
			populateSecrets(docker, secrets, 'amd64', '/tmp'),
			removeSecrets(docker, secrets, 'amd64', '/tmp'),
			removeSecrets(docker, secrets, 'amd64', '/tmp'),
		]);

		expect(built).to.have.length(4);
		expect(new Set(built).size).to.equal(4);
		expect(removed).to.have.members(built);
	});
});
