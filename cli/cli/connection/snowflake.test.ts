import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SnowflakeCredentials } from '@evidence/core/connectors/snowflake/credentials';

type FakeConnection = {
	up: boolean;
	isUp: () => boolean;
	connect: (cb: (err: Error | null) => void) => void;
	destroy: ReturnType<typeof vi.fn>;
	execute: (opts: {
		complete: (err: Error | null, stmt: unknown, rows: unknown[]) => void;
	}) => void;
};

const connections: FakeConnection[] = [];

vi.mock('snowflake-sdk', () => {
	const sdk = {
		configure: vi.fn(),
		createConnection: vi.fn(() => {
			const conn: FakeConnection = {
				up: true,
				isUp: () => conn.up,
				connect: (cb) => setTimeout(() => cb(null), 0),
				destroy: vi.fn((cb?: () => void) => cb?.()),
				execute: ({ complete }) => complete(null, { getColumns: () => [] }, [])
			};
			connections.push(conn);
			return conn;
		})
	};
	return { default: sdk, ...sdk };
});

const config: SnowflakeCredentials = {
	authType: 'password',
	account: 'acme-test',
	username: 'u',
	password: 'p',
	warehouse: 'wh',
	database: 'db'
};

async function load() {
	vi.resetModules();
	return import('./snowflake');
}

describe('executeSnowflakeQuery connection reuse', () => {
	beforeEach(() => {
		connections.length = 0;
	});

	it('reuses the connection while it is up', async () => {
		const { executeSnowflakeQuery } = await load();
		await executeSnowflakeQuery('select 1', config);
		await executeSnowflakeQuery('select 2', config);
		expect(connections).toHaveLength(1);
	});

	it('reconnects once the session has ended', async () => {
		const { executeSnowflakeQuery } = await load();
		await executeSnowflakeQuery('select 1', config);
		connections[0].up = false;
		await executeSnowflakeQuery('select 2', config);
		expect(connections).toHaveLength(2);
		expect(connections[0].destroy).toHaveBeenCalled();
	});

	it('opens a single new connection for concurrent queries after the session ended', async () => {
		const { executeSnowflakeQuery } = await load();
		await executeSnowflakeQuery('select 1', config);
		connections[0].up = false;
		await Promise.all([1, 2, 3].map((n) => executeSnowflakeQuery(`select ${n}`, config)));
		expect(connections).toHaveLength(2);
	});
});
