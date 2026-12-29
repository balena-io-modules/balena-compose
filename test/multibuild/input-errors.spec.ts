import { expect } from 'chai';
import { PassThrough } from 'node:stream';
import type { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { setImmediate } from 'node:timers/promises';
import * as tar from 'tar-stream';
import * as TarUtils from 'tar-utils';

import type { BuildTask } from '../../lib/multibuild';
import {
	fromImageDescriptors,
	generateTasksFromImageDescriptors,
	populateStreamingTaskBuildStream,
	TarError,
} from '../../lib/multibuild';
import BuildMetadata from '../../lib/multibuild/build-metadata';

const images = [{ serviceName: 'test', image: { context: 'test' } }];

// Each returns a promise for the outcome of reading `input`
const readers: Record<string, (input: Readable) => Promise<unknown>> = {
	fromImageDescriptors: (input) => fromImageDescriptors(images, input),
	generateTasksFromImageDescriptors: (input) => {
		const { strippedStream } = generateTasksFromImageDescriptors(images, input);
		return finished(strippedStream.resume());
	},
	populateStreamingTaskBuildStream: (input) => {
		const task: BuildTask = {
			external: false,
			resolved: false,
			serviceName: 'test',
			context: 'test',
			buildMetadata: new BuildMetadata([]),
		};
		populateStreamingTaskBuildStream(task, input);
		return finished(task.buildStream!.resume());
	},
};

describe('Errors from the input tar stream', () => {
	const uncaught: unknown[] = [];
	const onUncaught = (err: unknown) => {
		uncaught.push(err);
	};
	// Replace mocha's own listeners, which would fail the run instead
	let mochaListeners: NodeJS.UncaughtExceptionListener[];

	beforeEach(() => {
		uncaught.length = 0;
		mochaListeners = process.listeners('uncaughtException');
		process.removeAllListeners('uncaughtException');
		process.on('uncaughtException', onUncaught);
	});
	afterEach(() => {
		process.removeAllListeners('uncaughtException');
		for (const listener of mochaListeners) {
			process.on('uncaughtException', listener);
		}
	});

	for (const [name, read] of Object.entries(readers)) {
		for (const [when, fileName] of [
			['before the first entry', undefined],
			['part way through a file in the context', 'test/file'],
			['part way through a file outside of the context', 'other/file'],
		] as const) {
			it(`should only fail the result of ${name} ${when}`, async () => {
				const input = new PassThrough();
				const result = read(input);
				if (fileName != null) {
					const pack = tar.pack();
					pack.entry({ name: fileName }, 'x'.repeat(10_000));
					pack.finalize();
					// the header and part of the content
					input.write((await TarUtils.streamToBuffer(pack)).subarray(0, 5_000));
					// let it reach the entry handler
					await setImmediate();
				}
				input.destroy(new Error('upload aborted'));

				let err: Error | undefined;
				try {
					await result;
				} catch (e) {
					err = e;
				}
				await setImmediate();

				expect(err).to.be.instanceOf(
					name === 'fromImageDescriptors' ? TarError : Error,
				);
				expect(err!.message).to.equal('upload aborted');
				expect(uncaught).to.deep.equal([]);
			});
		}
	}
});
